import type { Figure, PartDef } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// Tower Pro's MG996R datasheet, as hosted by Cornell ECE.
const DATASHEET =
  "https://people.ece.cornell.edu/land/courses/ece4760/FinalProjects/f2017/kmv48_rp625/kmv48_rp625/kmv48_rp625/MG996RTowerPro.pdf";

// "Operating voltage: 4.8 V a 7.2 V" (datasheet).
const MIN_IN: Figure = { value: 4.8, source: DATASHEET };
const MAX_IN: Figure = { value: 7.2, source: DATASHEET };

// "Stall Current 2.5 A (6V)" (datasheet). Even its "Running Current 500 mA –
// 900 mA (6V)" is more than an Uno's or ESP32's 5V pin can give.
const STALL: Figure = { value: 2500, source: DATASHEET };

// Estimate. "Running Current 500 mA – 900 mA (6V)" (datasheet) is the range
// while the servo runs; no single typical figure is printed. We take the middle:
//   (500 + 900) / 2 = 700 mA (rulings R45).
const TYPICAL: Figure = { value: 700, source: DATASHEET, estimate: true };

export const mg996r: PartDef = {
  id: "mg996r",
  name: "MG996R servo",
  category: "Motors",
  description:
    "The Tower Pro MG996R high-torque metal-gear standard servo, for 4.8–7.2 V. It can draw up to 2.5 A when stalled, so it needs its own supply.",
  keywords: [
    "mg996r",
    "mg996",
    "servo",
    "metal gear",
    "high torque",
    "tower pro",
    "towerpro",
  ],
  priceUsd: 10,
  priceCny: estimatedCny(10, "MG996R 舵机 金属齿轮 180度"),
  buy: { url: searchUrl("MG996R 舵机 金属齿轮 180度"), shop: SEARCH_SHOP },
  sources: [DATASHEET],
  pins: [
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "servo",
      side: "left",
      required: true,
    },
    {
      id: "vplus",
      label: "V+",
      kind: "power-in",
      group: "servo",
      side: "left",
      minInVolts: MIN_IN,
      maxInVolts: MAX_IN,
      drawMa: STALL,
      typicalMa: TYPICAL,
      required: true,
    },
    // A hobby-servo pulse input (1–2 ms every 20 ms). No maker figure gives
    // its threshold; in practice 3.3 V and 5 V boards both drive it, and 5 V
    // pulses don't harm it.
    {
      id: "signal",
      label: "Signal",
      kind: "input",
      group: "servo",
      side: "left",
      tolerant5V: true,
      needs: ["pwm"],
      required: true,
    },
  ],
};
