import type { Figure, PartDef, PinDef, SettingValues } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// TI's LM2596 datasheet (the chip on the module).
const LM2596 = "https://www.ti.com/lit/ds/symlink/lm2596.pdf";
// ProtoSupplies' page for the common blue adjustable LM2596S module.
const MODULE =
  "https://protosupplies.com/product/lm2596s-adjustable-dc-dc-step-down-module/";

// "Supply voltage … 4.5 … 40 V" (TI, Operating Conditions).
const IN_MIN: Figure = { value: 4.5, source: LM2596 };
const IN_MAX: Figure = { value: 40, source: LM2596 };

// The input must stay above the output. The switch drops up to "VSAT
// Saturation voltage … IOUT = 3 A … 1.5 V" (TI) before the inductor's
// resistance, and the module's output is "typically about 1.5V less than the
// input voltage" (ProtoSupplies). TI specifies the fixed 5 V version only for
// "7 V ≤ VIN ≤ 40 V", which is 2 V of headroom, so we use 2 V:
//   minimum input = output + 2 V, and never below 4.5 V.
function inMin(outVolts: number): Figure {
  const v = Math.round(Math.max(IN_MIN.value, outVolts + 2) * 100) / 100;
  return { value: v, source: LM2596 };
}

// "Operating quiescent current … max 10 mA" (TI). The module's own draw;
// the regulated load is counted on its output.
const IN_DRAW: Figure = { value: 10, source: LM2596 };

// "Operating quiescent current … typ 5 mA" (TI, same row as the maximum).
const IN_TYPICAL: Figure = { value: 5, source: LM2596 };

// Estimate. TI prints efficiency only at test points: "η Efficiency … VIN = 12 V,
// VOUT = 3 V, ILOAD = 3 A … 73%" for the adjustable version, "80%" for the 5 V
// version at 12 V and 3 A, and "90%" at VIN = 25 V for a higher-output fixed
// version. A module's output is whatever the trimmer is set to and its load is
// not known, so we take the lowest figure printed, 0.73, which makes the input
// current read high rather than low (rulings R53).
const EFFICIENCY: Figure = { value: 0.73, source: LM2596, estimate: true };

// "continuous current of up to 1.5A … For long-term reliable use, I would not
// recommend running more than about 1.5A on this module" (ProtoSupplies).
// The chip is rated 3 A, but the module's small board can't shed that heat.
const OUT_BUDGET: Figure = { value: 1500, source: MODULE };

function lm2596Pins(s: SettingValues): PinDef[] {
  const outVolts = Number(s.outVolts);
  return [
    {
      id: "in_plus",
      label: "IN+",
      kind: "power-in",
      group: "input",
      side: "left",
      minInVolts: inMin(outVolts),
      maxInVolts: IN_MAX,
      drawMa: IN_DRAW,
      typicalMa: IN_TYPICAL,
      required: true,
    },
    {
      id: "in_minus",
      label: "IN−",
      kind: "ground",
      group: "input",
      side: "left",
      required: true,
    },
    // The output is whatever the maker has set the trimmer to: "1.25 – 35V
    // output" (ProtoSupplies).
    {
      id: "out_plus",
      label: "OUT+",
      kind: "power-out",
      group: "output",
      side: "right",
      volts: { value: outVolts, source: MODULE },
      maxCurrentMa: OUT_BUDGET,
      drawsFrom: {
        pins: ["in_plus"],
        converter: "switching",
        efficiency: EFFICIENCY,
      },
      required: true,
    },
    {
      id: "out_minus",
      label: "OUT−",
      kind: "ground",
      group: "output",
      side: "right",
      required: true,
    },
  ];
}

export const lm2596: PartDef = {
  id: "lm2596",
  name: "LM2596 buck converter",
  category: "Power",
  description:
    "The common blue adjustable LM2596S step-down module with a trimmer and IN+/IN−/OUT+/OUT− pads. Set its output with a meter before connecting anything; the input must be at least 2 V above the output.",
  keywords: [
    "lm2596",
    "lm2596s",
    "buck",
    "step-down",
    "step down",
    "dc-dc",
    "regulator",
    "voltage regulator",
    "converter",
  ],
  priceUsd: 2,
  priceCny: estimatedCny(2, "LM2596 降压模块 DC-DC 可调"),
  buy: { url: searchUrl("LM2596 降压模块 DC-DC 可调"), shop: SEARCH_SHOP },
  sources: [LM2596, MODULE],
  settings: [
    {
      id: "outVolts",
      label: "Output voltage",
      type: "number",
      default: 5.0,
      min: 1.25,
      max: 35,
      step: 0.1,
      unit: "V",
      help: "The voltage you've set with the trimmer. Measure it before wiring the output.",
    },
  ],
  // "The grounds on input and output side are in common" (ProtoSupplies).
  ties: [["in_minus", "out_minus"]],
  pins: lm2596Pins,
};
