import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's product page for the 1.8" colour TFT with microSD (product 358).
const PRODUCT = "https://www.adafruit.com/product/358";
// Adafruit's guide to it: the pinout page.
const PINOUTS = "https://learn.adafruit.com/1-8-tft-display/pinouts";
// The breakout's Eagle schematic (header 1X10, the level shifter on the signal lines).
const SCHEMATIC = "https://github.com/adafruit/Adafruit_1.8_Inch_TFT_Breakout_PCB";
// Sitronix's ST7735R datasheet, the display's controller, as Adafruit hosts it.
const DATASHEET = "https://cdn-shop.adafruit.com/datasheets/ST7735R_V0.2.pdf";

// "Vcc - this is the power pin, connect to 3-5VDC - it has reverse polarity
// protection" (Adafruit's pinout page); the board carries "Onboard 3.3V @
// 150mA LDO regulator" (product page). So Vcc takes 3 V to 5 V.
const VCC_MIN: Figure = { value: 3, source: PINOUTS };
const VCC_MAX: Figure = { value: 5, source: PINOUTS };
// Estimate. The product page says "with full backlight draw is ~50mA": the
// "~" makes it approximate, and it is the only current the maker gives, so it
// stands for both the worst case (full backlight) and the typical.
const VCC_DRAW: Figure = { value: 50, source: PRODUCT, estimate: true };

// "5V compatible! Use with 3.3V or 5V logic" (product page): a CD74HC4050
// shifter (schematic) sits on SCK, MOSI, TFT_CS, Card CS and D/C. The logic
// level follows what Vcc is wired to.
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

export const st7735rTft128x160: PartDef = {
  id: "st7735r-tft-128x160",
  name: 'ST7735R colour TFT 1.8" (128x160)',
  category: "Displays",
  description:
    "Adafruit's 1.8\" colour TFT (ST7735R, 128x160 pixels) with a microSD socket, over SPI with ten pins: Lite, MISO, SCLK, MOSI, TFT_CS, Card CS, D/C, RST, Vcc, GND. SCLK and MOSI go to the board's SPI pins; TFT_CS, D/C and RST go to any pins that can send signals. Power Vcc from 3-5 V: a level shifter on the board lets 3.3 V and 5 V boards drive it directly. Lite is the backlight: set a board pin HIGH to light it, or drive it with PWM to dim it (about 50 mA with the backlight full on). MISO and Card CS are for the microSD card only; Vizio does not use them, leave them unwired.",
  keywords: ["st7735", "st7735r", "tft", "1.8 inch", "colour display", "color display", "lcd", "screen", "128x160", "spi", "adafruit 358"],
  // $19.95 on Adafruit's product page, read 2026-12-15.
  priceUsd: 20,
  priceCny: estimatedCny(20, "1.8寸 TFT 彩屏 ST7735 SPI 模块"),
  buy: searchBuy("1.8寸 TFT 彩屏 ST7735 SPI 模块"),
  sources: [PRODUCT, PINOUTS, SCHEMATIC, DATASHEET],
  // "The chip-select CSX (active low)" (ST7735R); an SD card is picked low too.
  spi: { clock: "sck", data: "mosi", selects: { cs: "low", ccs: "low" } },
  // Header order as the pinout page lists it and the Eagle schematic's 1X10
  // header numbers it: 1 Lite, 2 MISO, 3 SCLK, 4 MOSI, 5 TFT_CS, 6 Card CS,
  // 7 D/C, 8 RST, 9 Vcc, 10 GND.
  pins: [
    // "Lite - this is the PWM input for the backlight control. Connect to
    // 3-5V to turn on the backlight" (guide, as read); the schematic drives a
    // transistor base from it through a resistor, with no pull-up. So the
    // screen stays dark until something drives it: required.
    input("lite", "Lite", "left", {
      required: true,
      todoFix: "Wire Lite to a board pin you set HIGH in code to light the backlight, or to a PWM pin to dim it.",
    }),
    // MISO "is used for the SD card" (guide); the document gives no level for
    // it here, so none is claimed. Optional.
    { id: "miso", label: "MISO", kind: "output", group: "header", side: "left", needs: ["spi-miso"] },
    input("sck", "SCLK", "left", { needs: ["spi-sck"], required: true }),
    input("mosi", "MOSI", "left", { needs: ["spi-mosi"], required: true }),
    // Chip selects are ordinary pins. TFT_CS selects the screen; Card CS the SD card (optional).
    input("cs", "TFT_CS", "left", { required: true }),
    input("ccs", "Card CS", "left"),
    input("dc", "D/C", "right", { required: true }),
    // "RST - this is the TFT reset pin. Connect to ground to reset" (guide).
    // No auto-reset circuit is documented on this board, so it is wired.
    input("rst", "RST", "right", { required: true }),
    {
      id: "vcc",
      label: "Vcc",
      kind: "power-in",
      group: "header",
      side: "right",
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
      side: "right",
      required: true,
    },
  ],
};
