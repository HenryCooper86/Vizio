import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Waveshare's page and wiki for the "0.91inch OLED Module" (SKU 14657):
// 128x32, SSD1306, I²C only, a PH2.0 4-pin connector, pins VCC, GND, SDA, SCL,
// "3.3V/5V" power; and its schematic.
const PAGE = "https://www.waveshare.com/0.91inch-oled-module.htm";
const WIKI = "https://www.waveshare.com/wiki/0.91inch_OLED_Module";
const SCHEMATIC = "https://files.waveshare.com/upload/2/2a/0.91inch_OLED_Module_Schematic.pdf";
const SSD1306_DS = "https://files.waveshare.com/upload/a/af/SSD1306-Revision_1.1.pdf";

// "VCC 3.3V/5V power input" (wiki pin table).
const VCC_MIN: Figure = { value: 3.3, source: WIKI };
// Estimate. The page says "5V" without a tolerance; 5.5 V is 5 V plus 10 %,
// as on the 0.96 inch module.
const VCC_MAX: Figure = { value: 5.5, source: WIKI, estimate: true };

// Estimate. The schematic's regulator (U2, XC6206P332: 3.3 V) feeds the
// panel and the 3V3 net where the pull-ups sit; the resistor values are not
// legible in the text of the drawing, so the lines are taken as 3.3 V.
const LOGIC: Figure = { value: 3.3, source: SCHEMATIC, estimate: true };

function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "bottom",
    logic: LOGIC,
    tolerant5V: true,
    needs: [need],
    required: true,
    pullUp: true,
  };
}

// No current figure: neither the page nor the wiki gives one for this module
// (the wiki's FAQ lists other sizes), so none is entered.
export const ssd1306Oled128x32I2c: PartDef = {
  id: "ssd1306-oled-128x32-i2c",
  name: "SSD1306 OLED display (0.91 inch 128x32)",
  category: "Displays",
  description:
    "Waveshare's 0.91 inch OLED module: 128x32 pixels, an SSD1306 controller and four pins, over I²C only, powered from 3.3 V or 5 V (it has its own 3.3 V regulator). The address is the SSD1306's 0x3C (0x3D when SA0 is high); Waveshare's pages do not print it. Its screen is half the height of the 0.96 inch module's, so a program must set the height to 32 (only half of the controller's 64 rows are used). Pins as Waveshare's wiki lists them: VCC, GND, SDA, SCL (the connector itself runs VCC, SDA, SCL, GND); wire by the printed labels.",
  keywords: ["oled", "ssd1306", "display", "screen", "i2c", "0.91", "128x32", "waveshare", "hud", "heads-up", "glasses"],
  priceUsd: 4,
  priceCny: estimatedCny(4, "0.91寸 OLED显示屏模块 IIC 128x32 4针"),
  buy: searchBuy("0.91寸 OLED显示屏模块 IIC 128x32 4针"),
  sources: [PAGE, WIKI, SCHEMATIC, SSD1306_DS],
  // Fixed on this module: its four pins leave SA0 out, and Waveshare gives no jumper for it.
  i2c: { address: 0x3c, source: SSD1306_DS },
  // VCC, GND, SDA, SCL: the wiki's pin table (the schematic's two header symbols number the pins in opposite directions).
  pins: [
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "bottom",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      required: true,
    },
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "bottom", required: true },
    i2c("sda", "SDA", "i2c-sda"),
    i2c("scl", "SCL", "i2c-scl"),
  ],
};
