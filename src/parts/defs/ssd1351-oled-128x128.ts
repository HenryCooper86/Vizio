import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's product page for the 1.5" 16-bit colour OLED breakout with microSD (product 1431).
const PRODUCT = "https://www.adafruit.com/product/1431";
// Adafruit's guide to it: the pinout page.
const PINOUTS = "https://learn.adafruit.com/adafruit-1-5-color-oled-breakout-board/pinouts";
// The breakout's Eagle files: header JP1, a MIC5225-3.3 regulator, a FAN5331 boost converter, a 74HC4050 shifter.
const BOARD = "https://github.com/adafruit/Adafruit-1.5inch-Color-OLED-PCB";
// Microchip's MIC5225 datasheet: "150mA µCap Low Dropout Regulator".
const MIC5225 = "https://ww1.microchip.com/downloads/en/DeviceDoc/mic5225.pdf";
// Solomon Systech's SSD1351 datasheet, the controller.
const DATASHEET = "https://cdn-shop.adafruit.com/datasheets/SSD1351-Revision+1.3.pdf";

// "Vin - this is the power pin, connect to 3-5VDC - it has reverse polarity
// protection" (pinout page); the product page: "3-5VDC power and logic".
const VIN_MIN: Figure = { value: 3, source: PINOUTS };
const VIN_MAX: Figure = { value: 5, source: PINOUTS };
// Estimate. The product page: "They tend to draw ~30mA or so in practice but
// for precise numbers you must measure the current": an OLED draws more with
// more pixels lit, so the "~30 mA" is neither a worst case nor a datasheet
// figure, and it stands for both.
const VIN_DRAW: Figure = { value: 30, source: PRODUCT, estimate: true };
// "3Vo - this is the 3V output from the onboard voltage regulator" (pinout
// page). Estimate: the regulator is a MIC5225-3.3 (board files), "150mA"
// (datasheet) in total, and the board's own share is not documented.
const OUT_3V: Figure = { value: 3.3, source: PINOUTS };
const OUT_3V_MAX: Figure = { value: 150, source: MIC5225, estimate: true };

// "3.3-5V logic and power", "built-in logic level shifting" (product page): the
// level follows what Vin is wired to.
function input(id: string, label: string, side: PinDef["side"], extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side,
    logic: { followsPin: "vin" },
    tolerant5V: true,
    ...extra,
  };
}

export const ssd1351Oled128x128: PartDef = {
  id: "ssd1351-oled-128x128",
  name: 'SSD1351 colour OLED 1.5" (128x128)',
  category: "Displays",
  description:
    "Adafruit's 1.5\" 128x128 16-bit colour OLED (SSD1351) with a microSD socket, over SPI with eleven pins: MOSI, SCK, DC, RESET, OLEDCS, SDCS, MISO, CD, 3Vo, Vin, GND. SCK and MOSI go to the board's SPI pins; OLEDCS, DC and RESET go to any pins that can send signals. Power Vin from 3-5 V: the board has a 3.3 V regulator (3Vo), a boost converter for the panel and a level shifter, so 3.3 V and 5 V boards drive it directly. An OLED has no backlight; it draws about 30 mA, more with more pixels lit. MISO, SDCS and CD are for the microSD card only; Vizio does not use them, leave them unwired.",
  keywords: ["ssd1351", "oled", "1.5 inch", "128x128", "colour display", "color display", "rgb oled", "screen", "spi", "adafruit 1431"],
  // $39.95 on Adafruit's product page, read 2026-12-15.
  priceUsd: 40,
  priceCny: estimatedCny(40, "1.5寸 OLED 彩屏 SSD1351 SPI 模块"),
  buy: searchBuy("1.5寸 OLED 彩屏 SSD1351 SPI 模块"),
  sources: [PRODUCT, PINOUTS, BOARD, MIC5225, DATASHEET],
  // "enabled for MCU communication only when CS# is pulled LOW" (SSD1351); an SD card is picked low too.
  spi: { clock: "sck", data: "mosi", selects: { cs: "low", ccs: "low" } },
  // Header order as the Eagle schematic's JP1 numbers it: 1 MOSI, 2 SCK, 3 DC,
  // 4 RESET, 5 OLEDCS, 6 SDCS, 7 MISO, 8 CD, 9 3Vo, 10 Vin, 11 GND. The
  // learn guide lists the pins in another order and names a "Lite" pin the
  // board file does not have (an OLED has no backlight), so Lite is left out
  // and the order is the board file's.
  pins: [
    input("mosi", "MOSI", "left", { needs: ["spi-mosi"], required: true }),
    input("sck", "SCK", "left", { needs: ["spi-sck"], required: true }),
    input("dc", "DC", "left", { required: true }),
    input("rst", "RESET", "left", { required: true }),
    input("cs", "OLEDCS", "left", { required: true }),
    input("ccs", "SDCS", "left"),
    // MISO and CD belong to the microSD socket; no level is given. Optional.
    { id: "miso", label: "MISO", kind: "output", group: "header", side: "right", needs: ["spi-miso"] },
    { id: "cd", label: "CD", kind: "output", group: "header", side: "right" },
    {
      id: "3v3",
      label: "3Vo",
      kind: "power-out",
      group: "header",
      side: "right",
      volts: OUT_3V,
      maxCurrentMa: OUT_3V_MAX,
      drawsFrom: { pins: ["vin"], converter: "linear" },
    },
    {
      id: "vin",
      label: "Vin",
      kind: "power-in",
      group: "header",
      side: "right",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: VIN_DRAW,
      typicalMa: VIN_DRAW,
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "right",
      required: true,
    },
  ],
};
