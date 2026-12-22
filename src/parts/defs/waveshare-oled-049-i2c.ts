import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Waveshare's page for the "0.49inch OLED Display Module" (SKU 26783: 64x32,
// SSD1315, I²C, 3.3V/5V, a 4-pin MX1.25 connector, module 15.50 x 13.00 mm),
// its wiki (pins VCC, GND, SDA, SCL; "used in a 3.3V system by default" and
// "it worked fine in a 5V system"), its schematic (V2: RT9193-33 regulator,
// an NDC7002N level switch with 10 kΩ pull-ups to VCC on the connector side,
// GH1.25 4-pin connector CN1: VCC, GND, SDA, SCL) and the SSD1315 data sheet.
const PAGE = "https://www.waveshare.com/0.49inch-OLED-Module.htm";
const WIKI = "https://www.waveshare.com/wiki/0.49inch_OLED_Module";
const SCHEMATIC = "https://files.waveshare.com/wiki/0.49inch-OLED-Module/0.49inch_OLED_Module_Schematic.pdf";
const SSD1315_DS = "https://files.waveshare.com/upload/f/f0/SSD1315_1.1.pdf";

// "VCC 3.3V/5V power input" (wiki pin table).
const VCC_MIN: Figure = { value: 3.3, source: WIKI };
// Estimate. The page and wiki say "5V" without a tolerance; 5.5 V is 5 V plus
// 10 %, as on the 0.96 inch module.
const VCC_MAX: Figure = { value: 5.5, source: WIKI, estimate: true };

// The schematic's level switch has a 10 kΩ pull-up to VCC on the connector
// side of SDA and SCL, so the lines idle at the module's own supply
// (`pullUp`, and the levels follow VCC); the chip itself runs from the
// regulator's 3.3 V behind the switch.
function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "bottom",
    logic: { followsPin: "vcc" },
    tolerant5V: true,
    needs: [need],
    required: true,
    pullUp: true,
  };
}

// No current figure: the page and the wiki give none for this module (the
// wiki's FAQ lists the 0.95, 0.96, 1.3, 1.51 and 2.42 inch ones only).
export const waveshareOled049I2c: PartDef = {
  id: "waveshare-oled-049-i2c",
  name: "Waveshare 0.49 inch OLED (SSD1315 64x32)",
  category: "Displays",
  description:
    "Waveshare's 0.49 inch OLED module: 64x32 pixels on an SSD1315 (an SSD1306 with the same commands), a 15.5 x 13 mm board with a four-pin MX1.25 connector, over I²C only. It runs from 3.3 V (Waveshare's default) or 5 V; it has a regulator and a level switch whose 10 kΩ pull-ups go to VCC, so SDA and SCL idle at the voltage you power it from: on a 3.3 V board, power it from 3.3 V. Its 64 columns sit in the middle of the controller's 128, so a driver must add a column offset of 32 (MicroPython's ssd1306 does for a 64 wide screen, and so does luma.oled's ssd1315). Pins in Waveshare's order: VCC, GND, SDA, SCL. The address is the SSD1315's 0x3C by default (0x3D when SA0 is high).",
  keywords: ["oled", "ssd1315", "ssd1306", "display", "screen", "i2c", "0.49", "64x32", "waveshare", "hud", "glasses", "tiny"],
  priceUsd: 5,
  priceCny: estimatedCny(5, "0.49寸 OLED显示屏模块 IIC 64x32"),
  buy: searchBuy("0.49寸 OLED显示屏模块 IIC 64x32"),
  sources: [PAGE, WIKI, SCHEMATIC, SSD1315_DS],
  // Fixed on this module: its four pins leave SA0 out, and Waveshare gives no jumper for it.
  i2c: { address: 0x3c, source: SSD1315_DS },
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
