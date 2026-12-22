import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Waveshare's wiki for the 2.13inch e-Paper HAT: the 8-pin interface table, the
// parameters (voltage, refresh time, power) and the V4 note.
const WAVESHARE = "https://www.waveshare.com/wiki/2.13inch_e-Paper_HAT_Manual";
// Solomon Systech's SSD1680 data sheet (Rev 0.14), the controller: pin
// functions and the BUSY signal.
const SSD1680 = "https://www.elecrow.com/download/product/DIE01154S/SSD1680_Datasheet.pdf";

// "Operating voltage: 3.3V / 5V" (Waveshare, the Parameters table): the V2.1
// and later driver board "has been added a level processing circuit, which can
// support both 3.3V and 5V".
const VCC_MIN: Figure = { value: 3.3, source: WAVESHARE };
const VCC_MAX: Figure = { value: 5, source: WAVESHARE };
// Estimate. Waveshare gives "Refresh power: 26.4 mW (typ.)" and no current:
// 26.4 mW at 3.3 V is 8 mA, taken as the draw during a refresh.
const VCC_DRAW: Figure = { value: 8, source: WAVESHARE, estimate: true };
// Estimate. "Standby current: < 0.01 uA" (Waveshare) is the panel's bound
// asleep; the HAT's regulator and level shifter draw a little more, which no
// document gives. Between refreshes it draws next to nothing, which is what
// the panel does nearly all of the time.
const VCC_TYPICAL: Figure = { value: 0.00001, source: WAVESHARE, estimate: true };

// "CS: Slave chip select signal, active at low level", "DC: write command
// when the level is low; write data when the level is high", "DIN: Serial data
// signal", "SCL: Serial clock signal", "SPI mode 0" (Waveshare). RES# is the
// chip's "reset signal input. Active Low" (SSD1680). DIN and CLK take the
// board's SPI lines; CS, DC and RST are any three pins that can send signals.
function input(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    required: true,
    ...extra,
  };
}

export const epaper2in13V4: PartDef = {
  id: "epaper-2in13-v4",
  name: "Waveshare 2.13in e-Paper (V4)",
  category: "Displays",
  description:
    "Waveshare's 2.13inch e-Paper display, version 4 (250 x 122 pixels, black and white, an SSD1680 controller), on its 8-pin interface: VCC, GND, DIN, CLK, CS, DC, RST, BUSY. DIN and CLK go to the board's SPI pins (SPI mode 0); CS, DC and RST to any pins that can send signals; BUSY is read by the board and is high while the chip works. A refresh takes about 2 seconds, and the picture stays with the power off. Power VCC at 3.3 V or 5 V.",
  keywords: ["e-paper", "epaper", "e-ink", "eink", "2.13", "waveshare", "ssd1680", "display", "spi", "250x122", "v4", "epd"],
  priceUsd: 15,
  priceCny: estimatedCny(15, "微雪 2.13寸 墨水屏 e-Paper V4"),
  buy: searchBuy("微雪 2.13寸 墨水屏 e-Paper V4"),
  sources: [WAVESHARE, SSD1680],
  // "CS: Slave chip select signal, active at low level".
  spi: { clock: "clk", data: "din", selects: { cs: "low" } },
  // The wiki's table: VCC, GND, DIN, CLK, CS, DC, RST, BUSY.
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left", required: true },
    input("din", "DIN", { needs: ["spi-mosi"] }),
    input("clk", "CLK", { needs: ["spi-sck"] }),
    input("cs", "CS"),
    input("dc", "DC"),
    input("rst", "RST"),
    // "This pin is Busy state output pin. When Busy is High, the operation of
    // the chip should not be interrupted, and command should not be sent"
    // (SSD1680). The code reads it to know when to go on, so it is wired.
    {
      id: "busy",
      label: "BUSY",
      kind: "output",
      group: "header",
      side: "right",
      logic: { followsPin: "vcc" },
      required: true,
    },
  ],
};
