import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";
import { addressSetting } from "../i2c";

// DisplayModule's DM-OLED13-637 data sheet: "1.3" 128 x 64 monochrome graphic
// OLED display module - I2C", controller SH1106, module pins GND, VCC_IN, SCL,
// SDA (section 3.2), electrical characteristics (section 5), module drawing
// (4.2) and schematic (9).
const DS = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-OLED13-637_Datasheet.pdf";
// Robert Hammelrath's MicroPython driver, whose show() writes the controller's
// pages starting at column 2: the SH1106's RAM is 132 columns wide.
const DRIVER = "https://github.com/robert-hh/SH1106";

// "VCC_IN Power Supply (2.8~5.5V)" (module pin description, section 3.2).
const VCC_MIN: Figure = { value: 2.8, source: DS };
const VCC_MAX: Figure = { value: 5.5, source: DS };

// Estimate. "Operating Current Ibat 45 typ, 50 max mA" is the panel's boost
// supply (VBAT) with 100 % of the display on (VDD = 2.8 V, VCC = 8 V); the
// module's input current is not given, so this is the nearest figure, not
// the module's own. It is the worst case; the typical is the data sheet's.
const VCC_DRAW: Figure = { value: 50, source: DS, estimate: true };
const VCC_TYPICAL: Figure = { value: 45, source: DS, estimate: true };

// Estimate. The schematic has a regulator (U2) from VCC_IN to a VCC net, which
// feeds the controller's VDD (1.65 to 3.3 V, "it should be equal to MPU I/O
// voltage") and two 4.7 kΩ pull-ups on SCL and SDA; the regulator's output
// is not printed, so the lines are taken as 3.3 V, as on the 0.96 inch module.
const LOGIC: Figure = { value: 3.3, source: DS, estimate: true };

// SDA and SCL are open drain with the module's own pull-ups, so a 5 V board
// only pulls the lines low and reads the module's idle level as high; the
// same reasoning as the 0.96 inch module (rulings R22).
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

export const sh1106OledI2c: PartDef = {
  id: "sh1106-oled-i2c",
  name: "SH1106 OLED display (1.3 inch)",
  category: "Displays",
  description:
    "DisplayModule's DM-OLED13-637: a 1.3 inch 128x64 monochrome OLED with an SH1106 controller and four pins, over I²C at address 0x3C (0x3D if the controller's D/C# pin is tied high, which the data sheet allows). Power it from 2.8 V to 5.5 V; the module has a regulator and I²C pull-ups. The SH1106 is not an SSD1306: its memory is 132 columns wide, so the 128 shown start at column 2, and it only has page addressing. Use an SH1106 driver (U8g2's SH1106, Adafruit's SH110X, luma.oled's sh1106), or an SSD1306 driver draws the picture two pixels off. Wire by the printed labels.",
  keywords: ["oled", "sh1106", "display", "screen", "i2c", "1.3", "128x64", "hud", "heads-up", "helmet", "visor"],
  priceUsd: 6,
  priceCny: estimatedCny(6, "1.3寸 OLED显示屏模块 IIC SH1106 4针"),
  buy: searchBuy("1.3寸 OLED显示屏模块 IIC SH1106 4针"),
  sources: [DS, DRIVER],
  settings: [
    addressSetting(
      0x3c,
      [
        { value: "0x3C", label: "0x3C (as shipped)" },
        { value: "0x3D", label: "0x3D (D/C# tied high)" },
      ],
      "The address the display answers at: 0x3C as shipped, 0x3D when the panel's D/C# line is tied high. Two on one bus need different ones.",
    ),
  ],
  // "The I2C slave address is 0111100b. If the customer ties D/C# (pin 15) to VDD, the I2C slave address will be
  // 0111101b" (DisplayModule)
  i2c: { address: 0x3c, source: DS, chosen: "unit" },
  // GND, VCC, SCL, SDA: the module's pins 1 to 4 (data sheet section 3.2).
  pins: [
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
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
  ],
};
