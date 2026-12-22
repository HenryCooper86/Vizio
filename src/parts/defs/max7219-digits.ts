import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Maxim's MAX7219/MAX7221 datasheet (19-4452), as SparkFun publishes it.
const DATASHEET = "https://cdn.sparkfun.com/assets/0/1/7/c/a/MAX7219.pdf";
// AZ-Delivery's data sheet for its 8-digit 7-segment module: the module's
// supply and logic range, and its five pins.
const AZ =
  "https://cdn.shopify.com/s/files/1/1509/1638/files/8-Bit_7-Segment_LED_Display_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf";

// The chip's own "Operating Supply Voltage V+ 4.0 ... 5.5 V" (datasheet), as
// the 8x8 matrix module on the same chip has it. AZ-Delivery's "From 3.3V to
// 5V DC" is below the chip's range, so the chip's figure is used (R202).
const VCC_MIN: Figure = { value: 4, source: DATASHEET };
const VCC_MAX: Figure = { value: 5.5, source: DATASHEET };
// "Operating Supply Current I+ All segments and decimal point on, ISEG_ =
// -40mA ... 330 mA" (datasheet, the maximum): every segment lit at full current.
const VCC_DRAW: Figure = { value: 330, source: DATASHEET };
// Estimate. The datasheet gives no typical for a lit display; the current
// follows the segments on and the intensity the code sets. Taken as a quarter
// of the maximum, 330 / 4 rounded down.
const VCC_TYPICAL: Figure = { value: 80, source: DATASHEET, estimate: true };
// "Logic High Input Voltage VIH 3.5 V" over "V+ = 5V ±10%" (datasheet): a
// fixed figure across the supply range, as the matrix module has it (R202).
const MIN_HIGH: Figure = { value: 3.5, source: DATASHEET };

// The five pins AZ-Delivery's connection tables give: VCC, GND, DIN, CS, CLK;
// "the same 4 wires can be used to control multiple" modules, which the
// output side (DOUT) of the chain does not need here. Any three digital pins
// drive it, as the datasheet's 16-bit packets are shifted out in code.
function input(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    minHigh: MIN_HIGH,
    required: true,
  };
}

export const max7219Digits: PartDef = {
  id: "max7219-digits",
  name: "MAX7219 8-digit 7-segment module",
  category: "Displays",
  description:
    "An 8-digit red 7-segment LED module on a MAX7219 driver, with five pins: VCC, GND, DIN, CS, CLK. Any three digital pins drive it. Run it on 5 V: the chip needs 4.0 V to 5.5 V and reads a high from 3.5 V, so a 3.3 V board's signals need a level shifter (the module's maker lists 3.3 V, below the chip's own range). With every segment on at full brightness it can draw 330 mA, more than a board's 5V pin should give with other parts, so set a lower intensity or give it its own supply. The chip can decode digits itself (Code B: 0 to 9, a dash, E, H, L, P) or take raw segments. The second header passes the signal on to the next module in a chain.",
  keywords: ["max7219", "8 digit", "eight digit", "7 segment", "seven segment", "display", "led display", "numeric", "digits", "counter display"],
  priceUsd: 3.5,
  priceCny: estimatedCny(3.5, "MAX7219 8位数码管模块"),
  buy: searchBuy("MAX7219 8位数码管模块"),
  sources: [DATASHEET, AZ],
  // "Serial data is loaded into the shift register while CS is low" (MAX7219 datasheet).
  spi: { clock: "clk", data: "din", selects: { cs: "low" } },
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
    input("din", "DIN"),
    input("cs", "CS"),
    input("clk", "CLK"),
  ],
};
