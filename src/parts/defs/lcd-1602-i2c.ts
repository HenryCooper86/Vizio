import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";
import { addressSetting, jumperOptions } from "../i2c";

// Handson Technology's user guide "I2C Serial Interface 1602 LCD Module"
// (SKU DSP-1182): the module, its backpack's reference circuit and wiring.
const HANDSONTEC = "https://www.handsontec.com/dataspecs/module/I2C_1602_LCD.pdf";
// TI's PCF8574 datasheet: the I²C port expander on the backpack.
const PCF8574 = "https://www.ti.com/lit/ds/symlink/pcf8574.pdf";
// Xiamen Ocular's GDM1602K, a 16x2 character LCD with an LED backlight, as
// SparkFun publishes it: the only current figures found for such a display.
const GDM1602K = "https://www.sparkfun.com/datasheets/LCD/GDM1602K.pdf";

// "Supply voltage: 5V" (Handsontec), printed without a tolerance. Estimate:
// 5 V plus and minus 10 %, as on the HC-SR04.
const VCC_MIN: Figure = { value: 4.5, source: HANDSONTEC, estimate: true };
const VCC_MAX: Figure = { value: 5.5, source: HANDSONTEC, estimate: true };

// Estimate. Handsontec prints no current. The GDM1602K sheet gives "Supply
// current IDD VDD=5V … 1.5 … 4 mA" and "LED forward current IF … 120 … 160
// mA" (typical, maximum) for its own backlight; another maker's display may
// draw much less. Worst case 4 + 160 = 164 mA, typical 1.5 + 120 = 121.5 mA.
const VCC_DRAW: Figure = { value: 164, source: GDM1602K, estimate: true };
const VCC_TYPICAL: Figure = { value: 121.5, source: GDM1602K, estimate: true };

// The PCF8574 runs from the module's VCC (the reference circuit: VDD to VCC),
// so SDA and SCL follow it. "VIH High-level input voltage 0.7 × VCC" (TI): on
// 5 V that is 3.5 V, above a 3.3 V board's high. The reference circuit draws
// no pull-ups on SDA or SCL, so none are claimed.
const MIN_HIGH: Figure = { value: 0.7, source: PCF8574 };

function i2c(id: string, label: string, need: "i2c-sda" | "i2c-scl"): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    minHigh: { ofLevel: MIN_HIGH },
    needs: [need],
    required: true,
  };
}

export const lcd1602I2c: PartDef = {
  id: "lcd-1602-i2c",
  name: "LCD 1602 display (I²C)",
  category: "Displays",
  description:
    "A 16x2 character LCD (HD44780 type) with an I²C backpack soldered on, so it takes four wires: GND, VCC, SDA, SCL. A 5 V part. The backpack is a PCF8574 port expander at address 0x27 (a PCF8574AT board answers at 0x3F; solder pads A0–A2 change it). Turn the blue trimmer on the back until the characters show. Its inputs read 3.5 V as high on a 5 V supply, so a 3.3 V board needs a level shifter.",
  keywords: ["lcd", "1602", "16x2", "display", "screen", "character lcd", "hd44780", "pcf8574", "i2c", "liquidcrystal"],
  priceUsd: 4,
  priceCny: estimatedCny(4, "LCD1602 液晶屏 IIC I2C 转接板"),
  buy: searchBuy("LCD1602 液晶屏 IIC I2C 转接板"),
  sources: [HANDSONTEC, PCF8574, GDM1602K],
  settings: [
    addressSetting(
      0x27,
      [...jumperOptions(0x27, -1), ...jumperOptions(0x3f, -1, "PCF8574AT, ")],
      "The address of the backpack: 0x27, or 0x3F when its chip says PCF8574AT. Bridging the pads A0, A1 and A2 with solder takes 1, 2 and 4 away. Two on one bus need different ones.",
    ),
  ],
  // "modules are centered around PCF8574T … with a default slave address of 0x27. If your piggy-back board holds a
  // PCF8574AT chip, then the default slave address will change to 0x3F"; "When the pad A0~A2 is open, the pin is pull up
  // to VDD. When the pin is solder shorted, it is pull down" (Handsontec), so a bridged pad takes its value away.
  i2c: { address: 0x27, source: HANDSONTEC, chosen: "jumpers" },
  // The backpack's 4-pin header as Handsontec's photo labels it: GND, VCC,
  // SDA, SCL ("LCD display to Arduino wiring": GND, 5V, ADC4, ADC5).
  pins: [
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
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
    i2c("sda", "SDA", "i2c-sda"),
    i2c("scl", "SCL", "i2c-scl"),
  ],
};
