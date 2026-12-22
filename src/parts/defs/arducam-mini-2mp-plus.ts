import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Arducam's own documents for the Mini 2MP Plus (SKU B0067; the user guide's
// title is "Arducam Shield Mini 2MP Plus", the same board): the hardware page
// holds the pin table, the key specifications and the I²C and SPI sections;
// its mechanical drawing is the image the page links.
const GUIDE = "https://docs.arducam.com/Arduino-SPI-camera/Legacy-SPI-camera/Hardware/Arducam-Shield-Mini-2MP-Plus/";
const PRODUCT = "https://www.arducam.com/product/arducam-2mp-spi-camera-b0067-arduino/";
const DRAWING = "https://www.arducam.com/wp-content/uploads/2019/03/arducam-2mp-drawingjpg.jpg";
// The maker's own library: the ArduChip's register map (ARDUCHIP_TEST1 0x00,
// ARDUCHIP_FIFO 0x04, ARDUCHIP_TRIG 0x41, FIFO_SIZE1-3 0x42-0x44,
// BURST_FIFO_READ 0x3C) and the OV2640's chip-ID registers (ov2640_regs.h).
const LIBRARY = "https://github.com/ArduCAM/Arduino/blob/master/ArduCAM/ArduCAM.h";

// "VCC  POWER  3.3V ~ 5V Power supply" (pin table).
const VCC_MIN: Figure = { value: 3.3, source: GUIDE };
const VCC_MAX: Figure = { value: 5, source: GUIDE };
// "Power Consumption  Normal: 5V/70mA  Low power mode: 5V/20mA" (Key
// Specifications). It is given at 5 V; no document gives a figure at 3.3 V, so
// the same 70 mA stands for either supply.
const VCC_DRAW: Figure = { value: 70, source: GUIDE };

// "All IO ports are 5V/3.3V tolerant" (Features), so every signal pin takes 5
// V. The pages give no input threshold and no output level, and no schematic
// is published, so the level of each pin is taken to follow VCC (the cautious
// reading, as for the other 3.3-5 V modules). The page gives no pull-ups on
// SDA or SCL, so none are claimed (`pullUp` is left unset).
function signal(id: string, label: string, kind: "input" | "output", side: PinDef["side"], extra: Partial<PinDef> = {}): PinDef {
  return { id, label, kind, group: "header", side, logic: { followsPin: "vcc" }, tolerant5V: true, required: true, ...extra };
}

export const arducamMini2mpPlus: PartDef = {
  id: "arducam-mini-2mp-plus",
  name: "Arducam Mini 2MP Plus (OV2640)",
  category: "Sensors",
  description:
    "Arducam's Mini 2MP Plus (B0067): an OV2640 2-megapixel camera with an 8 MB frame buffer behind an SPI chip (the ArduChip), for boards that have no camera connector. Its 8-pin header is CS, MOSI, MISO, SCLK, GND, VCC, SDA, SCL. SPI (mode 0, up to 8 MHz) carries the camera's commands and the picture; I²C (the sensor's address is 0x30, written as 0x60) sets the sensor up, and the sensor must be set up before it sends anything. CS goes to any pin that can send signals; MOSI, MISO and SCLK to the board's SPI pins; SDA and SCL to its I²C pins. Power VCC from 3.3 V to 5 V (about 70 mA). All its pins take 5 V logic. Vizio's simulator gives it a small synthetic picture of the scene, not a photograph.",
  keywords: ["arducam", "camera", "ov2640", "2mp", "spi camera", "mini 2mp plus", "b0067", "arduchip", "jpeg", "esp32", "uno", "rear view", "helmet"],
  // Estimate: Arducam's product page could not be read when this was written, so the price is a typical one.
  priceUsd: 25,
  priceCny: estimatedCny(25, "Arducam Mini 2MP Plus OV2640 SPI 摄像头模块"),
  buy: searchBuy("Arducam Mini 2MP Plus OV2640 SPI 摄像头模块"),
  // The sensor's picture, as the console's camera model gives it: "Active pixel
  // size: 1600×1200" (Key Specifications). The frame rate is not in the
  // documents; the capture takes one frame time. 15 fps is the OV2640's usual
  // full-size rate, written from memory of its data sheet and not re-read, so an
  // estimate.
  camera: {
    width: { value: 1600, source: GUIDE },
    height: { value: 1200, source: GUIDE },
    fps: { value: 15, source: GUIDE, estimate: true },
    depth: false,
  },
  sources: [PRODUCT, GUIDE, DRAWING, LIBRARY],
  // The OV2640 sensor's, fixed: 0x60 to write and 0x61 to read, which is 0x30 in 7 bits.
  i2c: { address: 0x30, source: LIBRARY },
  // The maker's library picks it by driving CS low (`CS_LOW`, ArduCAM.cpp).
  spi: { clock: "sck", data: "mosi", selects: { cs: "low" } },
  // Header order, "Pin Definition": 1 CS, 2 MOSI, 3 MISO, 4 SCLK, 5 GND, 6 VCC, 7 SDA, 8 SCL.
  pins: [
    // "CS  Input  SPI slave chip select input": any pin that can send signals.
    signal("cs", "CS", "input", "left"),
    signal("mosi", "MOSI", "input", "left", { needs: ["spi-mosi"] }),
    // "MISO  Output  SPI master input slave output".
    signal("miso", "MISO", "output", "left", { needs: ["spi-miso"] }),
    signal("sck", "SCLK", "input", "left", { needs: ["spi-sck"] }),
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "bottom", required: true },
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "bottom",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    // "SDA  Bi-directional  Two-Wire Serial Interface Data I/O", "SCL  Input  Two-Wire Serial Interface Clock".
    signal("sda", "SDA", "input", "right", { needs: ["i2c-sda"] }),
    signal("scl", "SCL", "input", "right", { needs: ["i2c-scl"] }),
  ],
};
