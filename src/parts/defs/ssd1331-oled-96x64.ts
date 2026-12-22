import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's product page for the 0.96" 16-bit colour OLED breakout with microSD (product 684).
const PRODUCT = "https://www.adafruit.com/product/684";
// Adafruit's guide to it: the wiring page (the newer, one-row-header version) and the power page.
const WIRING = "https://learn.adafruit.com/096-mini-color-oled/wiring-the-display";
const POWER = "https://learn.adafruit.com/096-mini-color-oled/power";
// The breakout's Eagle files (v2.0, the version with the level shifter): header JP2, a MIC5225-3.3 regulator, a FAN5331 boost converter, a 74HC4050 shifter.
const BOARD = "https://github.com/adafruit/Adafruit-96x64-RGB-OLED-Breakout-PCB";
// Solomon Systech's SSD1331 datasheet, the controller, and the UG-9664HDDAG01 panel's.
const DATASHEET = "https://cdn-shop.adafruit.com/datasheets/SSD1331_1.2.pdf";
const PANEL = "https://cdn-shop.adafruit.com/datasheets/UG-9664HDDAG01.pdf";

// Product page, technical details: "Voltage: 3.3-5V for logic and power" ("built-in logic level shifting").
// The guide's README says "3-5VDC"; the product page's tighter figure is used.
const VCC_MIN: Figure = { value: 3.3, source: PRODUCT };
const VCC_MAX: Figure = { value: 5, source: PRODUCT };
// Estimate. Power page: "the maximum is around 25mA" (product page: "typically around 25mA"), without the microSD card.
// The "around" makes it approximate, and it is the only current the maker gives: it stands for both.
const VCC_DRAW: Figure = { value: 25, source: POWER, estimate: true };
// The v2.0 schematic's 74HC4050 is powered from the board's 3.3 V regulator (net 3.3V), so its outputs, and what the
// pins read as high, are 3.3 V whatever Vcc is; its inputs take 5 V ("use it with 3-5VDC power and logic levels", README).
const LEVEL: Figure = { value: 3.3, source: BOARD };

function input(id: string, label: string, side: PinDef["side"], extra: Partial<PinDef> = {}): PinDef {
  return { id, label, kind: "input", group: "header", side, logic: LEVEL, tolerant5V: true, ...extra };
}

export const ssd1331Oled96x64: PartDef = {
  id: "ssd1331-oled-96x64",
  name: 'SSD1331 colour OLED 0.96" (96x64)',
  category: "Displays",
  description:
    "Adafruit's 0.96\" 96x64 16-bit colour OLED (SSD1331) with a microSD socket, over SPI with ten pins: CD, MISO, MOSI, SCK, D/C, RST, OCS, SDCS, VCC, GND. SCK and MOSI go to the board's SPI pins; OCS, D/C and RST go to any pins that can send signals. Power VCC from 3.3-5 V: a 3.3 V regulator, a boost converter for the panel and a level shifter on the board let 3.3 V and 5 V boards drive it directly. RST has no pull-up on the board, so wire it. An OLED has no backlight; it draws up to about 25 mA, more with more pixels lit. MISO, SDCS and CD are for the microSD card only; Vizio does not use them, leave them unwired.",
  keywords: ["ssd1331", "oled", "0.96 inch", "96x64", "colour display", "color display", "rgb oled", "screen", "spi", "adafruit 684"],
  // $29.95 for one on Adafruit's product page, read 2026-12-15.
  priceUsd: 30,
  priceCny: estimatedCny(30, "0.96寸 OLED 彩屏 SSD1331 SPI 模块"),
  buy: searchBuy("0.96寸 OLED 彩屏 SSD1331 SPI 模块"),
  sources: [PRODUCT, WIRING, POWER, BOARD, DATASHEET, PANEL],
  // CS# "is kept low" while the chip is written (SSD1331); an SD card is picked low too.
  spi: { clock: "sck", data: "mosi", selects: { cs: "low", ccs: "low" } },
  // Header JP2 as the v2.0 board file numbers it: 1 CD, 2 MISO, 3 MOSI, 4 SCK, 5 D/C, 6 RST, 7 OCS, 8 SDCS, 9 VCC, 10 GND
  // (the guide's chart lists the same ten from the other end).
  pins: [
    // Card detect: "shorted to ground when a card is in the holder" (wiring page); straight from the socket, no level given.
    { id: "cd", label: "CD", kind: "output", group: "header", side: "left" },
    { id: "miso", label: "MISO", kind: "output", group: "header", side: "left", needs: ["spi-miso"] },
    input("mosi", "MOSI", "left", { needs: ["spi-mosi"], required: true }),
    input("sck", "SCK", "left", { needs: ["spi-sck"], required: true }),
    input("dc", "D/C", "left", { required: true }),
    // RES# goes through the shifter alone: no pull-up or reset circuit in the schematic.
    input("rst", "RST", "right", { required: true }),
    input("cs", "OCS", "right", { required: true }),
    input("ccs", "SDCS", "right"),
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "right",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_DRAW,
      required: true,
    },
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "right", required: true },
  ],
};
