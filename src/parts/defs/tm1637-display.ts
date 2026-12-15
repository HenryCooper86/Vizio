import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Seeed's wiki page for the Grove 4-Digit Display: the module's own pins,
// supply and current figures.
const SEEED = "https://wiki.seeedstudio.com/Grove-4-Digit_Display/";
// Titan Micro's TM1637 data sheet (V2.4): the chip's protocol and input levels.
const TM = "https://akizukidenshi.com/goodsaffix/TM1637_V2.4_EN.PDF";
// Seeed's Eagle files for the Grove 4-Digit Display v1.0: its schematic has
// R1 and R2 (10 kΩ) from CLK and DIO to VCC.
const SCHEMATIC = "https://files.seeedstudio.com/wiki/Grove_4_Digit_Display/resource/Grove%20-%204-Digit%20Display%20V1.0%20eagle%20files.zip";

// "Supply voltage: 3.3 V min, 5.0 V typical, 5.5 V max (VDC)" and "Grove
// compatible interface (3.3V/5V)" (Seeed).
const VCC_MIN: Figure = { value: 3.3, source: SEEED };
const VCC_MAX: Figure = { value: 5.5, source: SEEED };
// "Current consumption: 0.2 mA min, 27 mA typical, 80 mA max" (Seeed).
const VCC_DRAW: Figure = { value: 80, source: SEEED };
const VCC_TYPICAL: Figure = { value: 27, source: SEEED };
// "High-level input voltage VIH 0.7 VDD" (TM1637 data sheet): CLK and DIO read
// a high from 0.7 of the supply up, and the chip runs from VCC.
const MIN_HIGH: Figure = { value: 0.7, source: TM };

// "We can connect DIO and CLK to any digital pin. It is not I2C protocol."
// (Seeed). DIO is also an output for the chip's ACK ("an answering signal ACK
// is generated inside the chip to lower the DIO pin", data sheet), but it
// only ever pulls low, so it is an input like CLK. Both lines have a 10 kΩ
// pull-up to VCC on the module (SCHEMATIC), so they sit at VCC's level and a
// board's pin on them sees it (`pullUp`, R202): a 5 V module on a 3.3 V board
// holds the board's pins at 5 V.
function input(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side: "left",
    logic: { followsPin: "vcc" },
    minHigh: { ofLevel: MIN_HIGH },
    required: true,
    pullUp: true,
  };
}

export const tm1637Display: PartDef = {
  id: "tm1637-display",
  name: "TM1637 4-digit display",
  category: "Displays",
  description:
    "Seeed's Grove 4-Digit Display: four 7-segment digits (with a colon) on a TM1637 driver, with four pins: GND, VCC, DIO, CLK. It is not I²C: any two digital pins carry the clock and the data. It runs on 3.3 V to 5.5 V and draws 27 mA typically and up to 80 mA with every segment on. 8 brightness levels.",
  keywords: ["tm1637", "4 digit", "four digit", "7 segment", "seven segment", "display", "led display", "grove", "clock display", "numeric"],
  priceUsd: 4.5,
  priceCny: estimatedCny(4.5, "TM1637 四位数码管模块"),
  buy: searchBuy("TM1637 四位数码管模块"),
  sources: [SEEED, TM, SCHEMATIC],
  // The order the wiki lists them: GND, VCC, DIO, CLK.
  pins: [
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left", required: true },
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
    input("dio", "DIO"),
    input("clk", "CLK"),
  ],
};
