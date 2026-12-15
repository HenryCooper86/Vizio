import type { Figure, PartDef, PinDef, SettingValues } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Aerosemi's MT3608 datasheet (Rev1.0), the chip on the module (the copy
// posted on TI's E2E forum).
const MT3608 =
  "https://e2e.ti.com/cfs-file/__key/communityserver-discussions-components-files/196/4012002220_2D004753D358_IC_5B00_MT3608_2C00_SMD_2C00_SOT23_2D00_6L_2C00_AEROSEMI_5D00_.pdf";
// Components101's page on the common 2 A step-up module: its four pads.
const MODULE = "https://components101.com/modules/mt3608-2a-dc-dc-step-up-power-module";
// MANTECH's sheet for the same module, with its trimmer warning.
const SHEET = "https://mantech.co.za/datasheets/products/mt3608-180219a.pdf";

// "Operating Input Voltage 2 … 24 V" (MT3608). A boost converter cannot give
// less than its input, so a setting below 24 V also limits the input to it.
const IN_MIN: Figure = { value: 2, source: MT3608 };
function inMax(outVolts: number): Figure {
  if (outVolts >= 24) return { value: 24, source: MT3608 };
  // Estimate: no document says how far below the output the input must stay;
  // a step-up stage cannot lower a voltage, so the input must be under the
  // output, and 0.5 V under is the figure taken here.
  return { value: Math.round((outVolts - 0.5) * 100) / 100, source: MT3608, estimate: true };
}

// "Quiescent Current (PWM) … 1.6 typ, 2.2 mA max" (MT3608): the chip's own
// draw while switching; the load is counted through the output.
const IN_DRAW: Figure = { value: 2.2, source: MT3608 };
const IN_TYPICAL: Figure = { value: 1.6, source: MT3608 };

// Estimate. The datasheet gives "up to 93% Efficiency", and its efficiency
// plots (VOUT = 5 V from 3 V, 3.7 V and 4.2 V; 18 V from 5 V, 12 V and 16 V)
// run from about 93% down to about 70% at their heaviest load. A module's load
// is not known, so we take 0.75, near the low end, which makes the input
// current read high rather than low (rulings R53).
const EFFICIENCY: Figure = { value: 0.75, source: MT3608, estimate: true };

// Estimate. The module is sold as "maximum output current: 2A … The peak output
// current is max of 2A" (MANTECH); the chip's switch limit is 4 A, which at
// a 3.7 V input gives about 2 A out at 5 V and much less at 12 V or more. The
// chip's own efficiency plots stop at 1000 mA for a 5 V output and 500 mA for
// 18 V, so we budget what the plots show: 1 A up to 12 V, and 0.5 A above.
function outBudget(outVolts: number): Figure {
  return { value: outVolts <= 12 ? 1000 : 500, source: SHEET, estimate: true };
}

function mt3608Pins(s: SettingValues): PinDef[] {
  const outVolts = Number(s.outVolts);
  return [
    {
      id: "in_plus",
      label: "VIN+",
      kind: "power-in",
      group: "input",
      side: "left",
      minInVolts: IN_MIN,
      maxInVolts: inMax(outVolts),
      drawMa: IN_DRAW,
      typicalMa: IN_TYPICAL,
      required: true,
    },
    { id: "in_minus", label: "VIN−", kind: "ground", group: "input", side: "left", required: true },
    // The output is whatever the trimmer is set to: "5-28 V" (Components101;
    // "Up to 28V Output Voltage", MT3608).
    {
      id: "out_plus",
      label: "VOUT+",
      kind: "power-out",
      group: "output",
      side: "right",
      volts: { value: outVolts, source: MODULE },
      maxCurrentMa: outBudget(outVolts),
      drawsFrom: { pins: ["in_plus"], converter: "switching", efficiency: EFFICIENCY },
      required: true,
    },
    { id: "out_minus", label: "VOUT−", kind: "ground", group: "output", side: "right", required: true },
  ];
}

export const mt3608: PartDef = {
  id: "mt3608",
  name: "MT3608 boost converter",
  category: "Power",
  description:
    "The common 2 A step-up module on the MT3608 chip, with a trimmer and VIN+/VIN−/VOUT+/VOUT− pads: it raises 2 V to 24 V up to 5 V to 28 V (a 3.7 V cell to 5 V, for one). The output is always above the input and has no short-circuit protection on most modules. Set the trimmer with a meter before connecting anything: with the input at 5 V and nothing on the output, turn it until the meter reads what you want; a trimmer left too high can destroy the chip or what it feeds.",
  keywords: ["mt3608", "boost", "step-up", "step up", "dc-dc", "converter", "voltage regulator", "regulator", "5v from lipo", "booster"],
  priceUsd: 1.5,
  priceCny: estimatedCny(1.5, "MT3608 升压模块 DC-DC 可调"),
  buy: searchBuy("MT3608 升压模块 DC-DC 可调"),
  sources: [MT3608, MODULE, SHEET],
  settings: [
    {
      id: "outVolts",
      label: "Output voltage",
      type: "number",
      default: 5.0,
      min: 5,
      max: 28,
      step: 0.1,
      unit: "V",
      help: "The voltage you've set with the trimmer. Measure it before wiring the output.",
    },
  ],
  // A step-up converter has one ground: the datasheet's basic application
  // circuit (Figure 1) returns the input capacitor, the chip and the output
  // capacitor to the same GND, so the two grounds are in common.
  ties: [["in_minus", "out_minus"]],
  pins: mt3608Pins,
};
