import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";
import { addressSetting } from "../i2c";

// Circuit.rocks' SSD1306 module page.
const CIRCUIT_ROCKS = "https://docs.circuit.rocks/displays/oled-ssd1306/";
// ShillehTek's manual for the 0.96" 4-pin I²C module.
const SHILLEHTEK =
  "https://shillehtek.com/blogs/shillehtek-product-manuals/0-96-i2c-white-oled-display-module-4-pin-ssd1306-manual";

// "VCC (3.3V - 5V)" and "The onboard regulator accepts 3.3V or 5V" (ShillehTek).
const VCC_MIN: Figure = { value: 3.3, source: SHILLEHTEK };
// Estimate. Both pages say "5V" without a tolerance; we allow 5.5 V (5 V plus
// 10 %), as on the HC-SR04.
const VCC_MAX: Figure = { value: 5.5, source: SHILLEHTEK, estimate: true };

// Estimate. "Operating Current ~20 mA (all pixels on)" (ShillehTek) is a
// vendor figure for one module, not a datasheet maximum. It is the only
// figure printed, so it is both the worst case and the typical (rulings R49).
const VCC_DRAW: Figure = { value: 20, source: SHILLEHTEK, estimate: true };

// Estimate. "Modules add a 3.3 V LDO, a level shifter, I²C pull-ups"
// (Circuit.rocks) and "already includes pull-up resistors on both I2C lines"
// (ShillehTek), but neither says which rail the pull-ups go to; we take the
// regulator's 3.3 V, as on the GY-521.
const LOGIC: Figure = { value: 3.3, source: CIRCUIT_ROCKS, estimate: true };

// SDA and SCL are open-drain with the module's pull-ups to its 3.3 V, so a 5 V
// board only pulls the lines low and reads the 3.3 V idle level as high; the
// same reasoning as the GY-521 (rulings R22). Safe only with no pull-ups to
// 5 V elsewhere on the bus, and the pull-ups put 3.3 V on the bus (`pullUp`).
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

export const ssd1306OledI2c: PartDef = {
  id: "ssd1306-oled-i2c",
  name: "SSD1306 OLED display (0.96 inch)",
  category: "Displays",
  description:
    "The common 0.96 inch 128x64 SSD1306 OLED module with 4 pins, over I²C at address 0x3C (some units 0x3D). Most have a 3.3 V regulator and I²C pull-ups, so power it from 3.3 V or 5 V; check yours, because some boards are 3.3 V only. SDA and SCL go to the board's I²C pins (A4 and A5 on an Uno). Some boards swap VCC and GND, so wire by the printed labels.",
  keywords: ["oled", "ssd1306", "display", "screen", "i2c", "0.96", "128x64"],
  priceUsd: 4,
  priceCny: estimatedCny(4, "0.96寸 OLED显示屏模块 IIC 4针"),
  buy: searchBuy("0.96寸 OLED显示屏模块 IIC 4针"),
  sources: [CIRCUIT_ROCKS, SHILLEHTEK],
  settings: [
    addressSetting(
      0x3c,
      [
        { value: "0x3C", label: "0x3C (most units)" },
        { value: "0x3D", label: "0x3D (some units)" },
      ],
      "The address your display answers at: 0x3C on most, 0x3D on some. An I²C scan tells. Two on one bus need different ones.",
    ),
  ],
  // "The default address is 0x3C. A small number of units are configured for 0x3D instead." (ShillehTek)
  i2c: { address: 0x3c, source: SHILLEHTEK, chosen: "unit" },
  // GND, VCC, SCL, SDA: a common print order (ShillehTek lists VCC first).
  pins: [
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "bottom",
      required: true,
    },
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
    i2c("scl", "SCL", "i2c-scl"),
    i2c("sda", "SDA", "i2c-sda"),
  ],
};
