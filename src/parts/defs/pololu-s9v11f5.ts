import type { Figure, PartDef, PinDef, SettingValues } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Pololu's page for the S9V11F5 (item #2836): the features, "Using the
// Regulator" text, the "S9V11F5 pinout" picture (VIN, GND, VOUT) and the graphs
// of maximum continuous output current, efficiency and quiescent current.
const PAGE = "https://www.pololu.com/product/2836";

// "The input voltage, VIN, should be between 3 V and 16 V when the regulator is
// first powered. After the regulator is running, it can continue operating
// down to 2 V." The checks use the startup figure, since a power-up is the case
// that must work; a cell that sags to 2 V while running is the page's own
// "lower inputs can shut down the voltage regulator".
const IN_MIN: Figure = { value: 3, source: PAGE };
const IN_MAX: Figure = { value: 16, source: PAGE };

// "Low quiescent current: < 0.2 mA for most of the operating range"; its graph
// shows about 0.12 to 0.16 mA at 5 V out over 3 V to 16 V in.
const IN_DRAW: Figure = { value: 0.2, source: PAGE };
// Estimate: read off the quiescent-current graph's 5 V curve (about 0.15 mA).
const IN_TYPICAL: Figure = { value: 0.15, source: PAGE, estimate: true };

// "typical efficiencies of 85% to 95%" (Pololu): the low end, so the input
// current reads high rather than low. Its efficiency graph at 3.6 V in runs
// from about 88% at light load to 80% at 1.15 A.
const EFFICIENCY: Figure = { value: 0.85, source: PAGE };
// On the cell range (3 to 4.2 V in) Pololu's efficiency graphs at a 3.6 V
// input read about 80% near the cell budgets, down to 72 to 74% at the top of
// the range, so the low end of the family's 85 to 95% is too kind there: an
// estimate read off the graph, which keeps the input current from reading low.
const EFFICIENCY_CELL: Figure = { value: 0.8, source: PAGE, estimate: true };

// The output current depends on the input voltage (the "Maximum continuous
// output current" graph), so the budget follows a setting. "Max continuous
// output current when input voltage ≥ output voltage: 1.5 A", and the graph
// reaches 1.5 A at 4.8 V in and stays there to 12 V. Values read off the graph
// are estimates: about 0.8 A at 3 V in (the lowest a cell may be, and the
// regulator's startup minimum), 1.05 A at 3.6 V, 1.3 A at 4.2 V; and 1.25 A at
// 16 V in.
function budget(input: string): Figure {
  if (input === "mid") return { value: 1500, source: PAGE };
  return { value: input === "high" ? 1250 : 800, source: PAGE, estimate: true };
}

function pins(s: SettingValues): PinDef[] {
  return [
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
    // One ground hole between VIN and VOUT (the pinout picture).
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "bottom", required: true },
    // "Fixed 5 V output with +5/-3% accuracy"; the nominal figure is what the
    // checks use, as for the other regulators.
    {
      id: "vout",
      label: "VOUT",
      kind: "power-out",
      group: "header",
      side: "right",
      volts: { value: 5, source: PAGE },
      maxCurrentMa: budget(String(s.input)),
      drawsFrom: { pins: ["vin"], converter: "switching", efficiency: s.input === "cell" ? EFFICIENCY_CELL : EFFICIENCY },
      required: true,
    },
  ];
}

export const pololuS9v11f5: PartDef = {
  id: "pololu-s9v11f5",
  name: "Pololu S9V11F5 5 V step-up/step-down regulator",
  category: "Power",
  description:
    "Pololu's S9V11F5 (item 2836): a fixed 5 V regulator (+5/−3%) that takes 3 V to 16 V in, above or below 5 V, so one 1S LiPo (3.0 V to 4.2 V) gives a steady 5 V for the whole discharge. Three connections: VIN, GND and VOUT; the board has no reverse-voltage protection and no PG pin (the S9V11F3S5 has one). It starts at 3 V and runs down to 2 V once running, limits its start-up current to about 700 mA, and has short-circuit and over-temperature protection. The output current depends on the input voltage: about 0.8 A at 3 V in, 1.05 A at 3.6 V, 1.3 A at 4.2 V and 1.5 A from 4.8 V to 12 V, then falling to 1.25 A at 16 V (Pololu's graph). A purely resistive load can stop it starting (5 Ω holds the output near 3.5 V), and it can get hot enough to burn you. Pololu also names an EN input (below 0.7 V sleeps it, with a 100 kΩ pull-up to VIN) but its pinout shows only the three, so EN is not modelled here.",
  keywords: ["pololu", "s9v11f5", "s9v11", "buck-boost", "buck boost", "step-up/step-down", "5v regulator", "voltage regulator", "regulator", "5v from lipo", "lipo to 5v", "dc-dc", "converter", "helmet", "wearable"],
  priceUsd: 6.95,
  priceCny: estimatedCny(6.95, "Pololu S9V11F5 5V 升降压稳压器"),
  buy: searchBuy("Pololu S9V11F5 5V 升降压稳压器"),
  sources: [PAGE],
  settings: [
    {
      id: "input",
      label: "Input voltage",
      type: "choice",
      default: "cell",
      options: [
        { value: "cell", label: "A 1S cell, 3 to 4.2 V" },
        { value: "mid", label: "4.8 to 12 V" },
        { value: "high", label: "12 to 16 V" },
      ],
      help: "The output current it can give depends on its input voltage. Pick the range your supply stays in; a cell is the default because a helmet runs from one.",
    },
  ],
  pins,
};
