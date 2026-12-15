import type { Figure, PartDef, PinDef, SettingValues } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Pololu's page for the S9V11F3S5 (item #2872): its features, the "labeled
// pinout" picture (VOUT, GND, VIN, EN, PG along one edge, and SEL apart), the
// "Using the Regulator" text for EN, PG and SEL, and the S9V11x graphs of
// maximum continuous output current and quiescent current.
const PAGE = "https://www.pololu.com/product/2872";

// "The input voltage, VIN, should be between 3 V and 16 V when the regulator is
// first powered. After it is running, it can continue operating down to 2 V."
const IN_MIN: Figure = { value: 3, source: PAGE };
const IN_MAX: Figure = { value: 16, source: PAGE };

// "Low quiescent current: < 0.2 mA for most of the operating range"; the
// S9V11x graph's 3.3 V and 5 V curves run from about 0.08 to 0.16 mA.
const IN_DRAW: Figure = { value: 0.2, source: PAGE };
// Estimate: read off that graph (about 0.12 mA for 3.3 V out, 0.15 mA for 5 V).
const IN_TYPICAL: Figure = { value: 0.13, source: PAGE, estimate: true };

// "typical efficiencies of 85% to 95%" (the S9V11x family's page text): the
// low end, so the input current reads high rather than low.
const EFFICIENCY: Figure = { value: 0.85, source: PAGE };
// On the cell range (3 to 4.2 V in) Pololu's efficiency graphs at a 3.6 V
// input read about 80% near the cell budgets, down to 72 to 74% at the top of
// the range, so the low end of the family's 85 to 95% is too kind there: an
// estimate read off the graph, which keeps the input current from reading low.
const EFFICIENCY_CELL: Figure = { value: 0.8, source: PAGE, estimate: true };

// "EN … reducing the voltage on the EN below 0.7 V" sleeps it and "increasing
// the voltage on EN past 0.8 V" wakes it; "a 100 kΩ pull-up resistor from
// ENABLE to VIN".
const EN_HIGH: Figure = { value: 0.8, source: PAGE };

// The output budget follows the output voltage and the input range. "Max
// continuous output current when input voltage ≥ output voltage: 1.5 A" is the
// page's figure for the input at 4.8 V and up (its graph is above it there).
// For a cell the graph is the source, read off at 3 V in, the regulator's
// startup minimum: about 1.15 A for 3.3 V out and 0.9 A for 5 V out (estimates).
function budget(input: string, out: number): Figure {
  if (input === "mid") return { value: 1500, source: PAGE };
  return { value: out === 5 ? 900 : 1150, source: PAGE, estimate: true };
}

function pins(s: SettingValues): PinDef[] {
  const out = s.output === "5" ? 5 : 3.3;
  return [
    // The pinout picture's order: VOUT, GND, VIN, EN, PG along one edge.
    {
      id: "vout",
      label: "VOUT",
      kind: "power-out",
      group: "header",
      side: "right",
      volts: { value: out, source: PAGE },
      maxCurrentMa: budget(String(s.input), out),
      drawsFrom: { pins: ["vin"], converter: "switching", efficiency: s.input === "cell" ? EFFICIENCY_CELL : EFFICIENCY },
      required: true,
    },
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "bottom", required: true },
    {
      id: "vin",
      label: "VIN",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: IN_MIN,
      maxInVolts: IN_MAX,
      drawMa: IN_DRAW,
      typicalMa: IN_TYPICAL,
      required: true,
    },
    // EN: "enabled by default" through the 100 kΩ pull-up to VIN, so it sits at
    // VIN's level and a board pin that drives it fights that pull-up.
    {
      id: "en",
      label: "EN",
      kind: "input",
      group: "header",
      side: "left",
      logic: { followsPin: "vin" },
      // "a 100 kΩ pull-up resistor from ENABLE to VIN" and VIN may be up to
      // 16 V, so EN takes whatever VIN is: a 5 V board's pin may drive it while
      // VIN is a cell, and its limit is VIN's own maximum.
      tolerant5V: true,
      maxSignalVolts: IN_MAX,
      minHigh: EN_HIGH,
      pullUp: true,
    },
    // PG: "an open-drain output that goes low when the regulator's output falls
    // below around 90% of the nominal voltage … an external pull-up resistor
    // is required". It has no level of its own.
    { id: "pg", label: "PG", kind: "output", group: "header", side: "right" },
  ];
}

export const pololuS9v11f3s5: PartDef = {
  id: "pololu-s9v11f3s5",
  name: "Pololu S9V11F3S5 3.3 V/5 V step-up/step-down regulator",
  category: "Power",
  description:
    "Pololu's S9V11F3S5 (item 2872): a 3.3 V regulator that Pololu's SEL input switches to 5 V, taking 3 V to 16 V in, above or below the output, so one 1S LiPo gives a steady 3.3 V or 5 V for the whole discharge. Five connections along one edge: VOUT, GND, VIN, EN and PG, and SEL apart. EN is high by default (a 100 kΩ pull-up to VIN); below 0.7 V it sleeps the regulator, above 0.8 V it wakes it. PG is open drain and goes low when the output is under about 90% of nominal; it needs an external pull-up. SEL is not a pin here: the Output setting is 3.3 V with SEL open or low, or 5 V with SEL tied high, which Pololu does permanently by soldering a wire from SEL to the pad beside it. Start-up current is limited to about 700 mA, and there is no reverse-voltage protection. The output current depends on the input voltage: 1.5 A from 4.8 V in, and on a cell about 1.15 A at 3 V in for 3.3 V out and 0.9 A for 5 V out (Pololu's graph).",
  keywords: ["pololu", "s9v11f3s5", "s9v11", "buck-boost", "buck boost", "step-up/step-down", "3.3v regulator", "5v regulator", "voltage regulator", "regulator", "power good", "enable", "dc-dc", "converter", "helmet", "wearable"],
  priceUsd: 5.95,
  priceCny: estimatedCny(5.95, "Pololu S9V11F3S5 3.3V 升降压稳压器"),
  buy: searchBuy("Pololu S9V11F3S5 3.3V 升降压稳压器"),
  sources: [PAGE],
  settings: [
    {
      id: "output",
      label: "Output voltage",
      type: "choice",
      default: "3.3",
      options: [
        { value: "3.3", label: "3.3 V (SEL open or low)" },
        { value: "5", label: "5 V (SEL tied high)" },
      ],
      help: "SEL open or low gives 3.3 V; SEL above 1.1 V (Pololu solders a wire to the pad beside it) gives 5 V.",
    },
    {
      id: "input",
      label: "Input voltage",
      type: "choice",
      default: "cell",
      options: [
        { value: "cell", label: "A 1S cell, 3 to 4.2 V" },
        { value: "mid", label: "4.8 to 16 V" },
      ],
      help: "The output current it can give depends on its input voltage. A cell is the default because a helmet runs from one.",
    },
  ],
  pins,
};
