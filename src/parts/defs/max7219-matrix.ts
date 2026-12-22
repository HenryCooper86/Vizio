import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Maxim's MAX7219/MAX7221 datasheet (19-4452), as SparkFun publishes it.
const DATASHEET = "https://cdn.sparkfun.com/assets/0/1/7/c/a/MAX7219.pdf";
// Handson Technology's user guide for the 8x8 dot matrix module (SKU DSP1172).
const HANDSONTEC = "https://www.handsontec.com/dataspecs/display/MAX7219-8x8.pdf";

// "Operating Supply Voltage V+ 4.0 … 5.5 V" (datasheet); the module's guide
// says "Operating voltage: 4.5 ~ 5V", inside that range.
const VCC_MIN: Figure = { value: 4, source: DATASHEET };
const VCC_MAX: Figure = { value: 5.5, source: DATASHEET };
// "Operating Supply Current I+ All segments and decimal point on, ISEG_ =
// -40mA … 330 mA" (datasheet, the maximum): every LED lit at full current.
const VCC_DRAW: Figure = { value: 330, source: DATASHEET };
// Estimate. The datasheet gives no typical for a lit display: the current
// follows how many LEDs are on and the intensity the code sets. Taken as a
// quarter of the LEDs at full current: 330 / 4, rounded down.
const VCC_TYPICAL: Figure = { value: 80, source: DATASHEET, estimate: true };

// "Logic High Input Voltage VIH 3.5 V" minimum (datasheet, at V+ = 5 V):
// above a 3.3 V board's high. The inputs run from the chip's supply.
const MIN_HIGH: Figure = { value: 3.5, source: DATASHEET };

// "A convenient 3-wire serial interface" (Handsontec): any three digital pins,
// since the usual libraries shift the 16 bits out in code. "serial data at
// DIN, sent in 16-bit packets, is shifted into the internal 16-bit shift
// register with each rising edge of CLK … latched into either the digit or
// control registers on the rising edge of LOAD/CS" (datasheet).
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

export const max7219Matrix: PartDef = {
  id: "max7219-matrix",
  name: "MAX7219 LED matrix (8x8)",
  category: "Displays",
  description:
    "An 8x8 red LED dot matrix on a MAX7219 driver module, with five pins: VCC, GND, DIN, CS, CLK. Any three digital pins drive it. A 5 V part: it reads 3.5 V as high, so a 3.3 V board needs a level shifter. With every LED on at full brightness it can draw 330 mA, more than a board's 5V pin should give with other parts, so set a lower intensity or give it its own 5 V supply. The second header on the far side passes the signal on to the next module in a chain.",
  keywords: ["max7219", "led matrix", "dot matrix", "8x8", "matrix", "display", "1088as", "scrolling"],
  priceUsd: 3,
  priceCny: estimatedCny(3, "MAX7219 点阵模块 8x8"),
  buy: searchBuy("MAX7219 点阵模块 8x8"),
  sources: [DATASHEET, HANDSONTEC],
  // "Serial data is loaded into the shift register while CS is low" (MAX7219 datasheet).
  spi: { clock: "clk", data: "din", selects: { cs: "low" } },
  // The input header, as Handsontec's connecting table lists it: VCC, GND,
  // DIN, CS, CLK.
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
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    input("din", "DIN"),
    input("cs", "CS"),
    input("clk", "CLK"),
  ],
};
