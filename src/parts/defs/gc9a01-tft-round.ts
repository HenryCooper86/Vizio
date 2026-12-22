import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Waveshare's wiki page for the 1.28inch LCD Module (round, GC9A01).
const WIKI = "https://www.waveshare.com/wiki/1.28inch_LCD_Module";
// Waveshare's product page for it.
const PRODUCT = "https://www.waveshare.com/1.28inch-lcd-module.htm";
// The module's schematic: connector J1 pins 1-8, an RT9193-33 regulator, a TXB0108 level shifter.
const SCHEMATIC = "https://files.waveshare.com/upload/b/b4/1.28inch_LCD_Module_SchDoc.pdf";
// Galaxycore's GC9A01A datasheet, the controller, as Waveshare hosts it.
const DATASHEET = "https://files.waveshare.com/upload/5/5e/GC9A01A.pdf";

// "Operating voltage: 3.3V/5V" (wiki). The RT9193-33 regulator makes the 3.3 V
// the chip runs on, and the TXB0108's B side runs from VCC (schematic), so
// the signal pins take the level VCC is wired to.
const VCC_MIN: Figure = { value: 3.3, source: WIKI };
const VCC_MAX: Figure = { value: 5, source: WIKI };
// Estimate. The wiki's FAQ gives "3.3V 31.2mA" as the module's current; it
// is the only figure, and it is for a 3.3 V supply, so it stands for both the
// worst case and the typical and is marked approximate.
const VCC_DRAW: Figure = { value: 31.2, source: WIKI, estimate: true };

// SPI mode 0, write only: "DIN" is MOSI and "CLK" is SCK, "CS" and "DC" are
// ordinary pins (wiki). There is no MISO on this module.
function input(id: string, label: string, side: PinDef["side"], extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side,
    logic: { followsPin: "vcc" },
    tolerant5V: true,
    ...extra,
  };
}

export const gc9a01TftRound: PartDef = {
  id: "gc9a01-tft-round",
  name: 'GC9A01 round colour TFT 1.28" (240x240)',
  category: "Displays",
  description:
    "Waveshare's 1.28\" round colour LCD module (GC9A01, 240x240 pixels, 32.4 mm across), over SPI with eight pins on a PH2.0 connector: VCC, GND, DIN, CLK, CS, DC, RST, BL. DIN (MOSI) and CLK (SCK) go to the board's SPI pins; CS, DC and RST go to any pins that can send signals. Power VCC from 3.3-5 V: the board has a 3.3 V regulator and a level shifter, so 3.3 V and 5 V boards drive it directly. BL is the backlight and is on when BL is left open: drive it from a PWM pin to dim it. The module has no MISO and no touch.",
  keywords: ["gc9a01", "round", "circular", "tft", "1.28 inch", "240x240", "colour display", "color display", "lcd", "screen", "spi", "waveshare"],
  // $14.99 on Waveshare's product page, read 2026-12-15.
  priceUsd: 15,
  priceCny: estimatedCny(15, "1.28寸 圆形 LCD GC9A01 SPI 模块"),
  buy: searchBuy("1.28寸 圆形 LCD GC9A01 SPI 模块"),
  sources: [WIKI, PRODUCT, SCHEMATIC, DATASHEET],
  // "Chip select input pin ('Low' enable)" (GC9A01A).
  spi: { clock: "sck", data: "mosi", selects: { cs: "low" } },
  // Pin numbers as the schematic's J1 gives them (1 BL … 8 VCC); the pins are
  // listed here in the wiki's connection-table order: VCC, GND, DIN, CLK, CS,
  // DC, RST, BL.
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
      typicalMa: VCC_DRAW,
      required: true,
    },
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    input("mosi", "DIN", "left", { needs: ["spi-mosi"], required: true }),
    input("sck", "CLK", "left", { needs: ["spi-sck"], required: true }),
    input("cs", "CS", "right", { required: true }),
    input("dc", "DC", "right", { required: true }),
    input("rst", "RST", "right", { required: true }),
    // Schematic: R3 (10 k) from the backlight transistor's base to 3V3, so
    // the backlight is on while BL is left open. Optional.
    input("bl", "BL", "right"),
  ],
};
