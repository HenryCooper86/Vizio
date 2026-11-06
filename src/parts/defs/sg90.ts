import type { Figure, PartDef } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// Tower Pro doesn't publish a full datasheet for the SG90, so these come from
// widely used vendor sheets.
// Kjell & Company's SG90 datasheet.
const KJELL =
  "https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf";
// A clone maker's SG90 spec sheet (Chinese/English), with a stall current.
const SPEC_SHEET =
  "https://www.baud-dance.com/assets/files/%E8%88%B5%E6%9C%BASG90%E8%A7%84%E6%A0%BC%E4%B9%A6-a814e35ca5db3b0d4da2ff7ae3dc3d01.pdf";
// ProtoSupplies' measured figures.
const PROTOSUPPLIES =
  "https://protosupplies.com/product/servo-motor-micro-sg90/";

// "Operating voltage: 4,8-6 V" (Kjell).
const MIN_IN: Figure = { value: 4.8, source: KJELL };
const MAX_IN: Figure = { value: 6, source: KJELL };

// Estimate. Published stall currents disagree: ProtoSupplies measured
// "360mA", Kjell says "Current max: < 600 mA", and the clone spec sheet gives
// "Stall current 750mA±10%" at 4.8 V. Current warnings use the worst case, so
// we take the top of that tolerance:
//   750 mA × 1.10 = 825 mA.
const STALL: Figure = { value: 825, source: SPEC_SHEET, estimate: true };

// Estimate. ProtoSupplies prints "10mA (typical)" at idle and "100-250mA" while
// the servo is commanded to move. A robot's servo spends its time moving under
// light load, so we take the middle of the moving range:
//   (100 + 250) / 2 = 175 mA.
// It is not measured under this robot's load (rulings R45).
const TYPICAL: Figure = { value: 175, source: PROTOSUPPLIES, estimate: true };

export const sg90: PartDef = {
  id: "sg90",
  name: "SG90 micro servo",
  category: "Motors",
  description:
    "The Tower Pro SG90 9 g micro servo (and its common clones) with a brown-red-orange lead, 180° travel, for 4.8–6 V.",
  keywords: ["sg90", "servo", "micro servo", "9g", "tower pro", "towerpro"],
  priceUsd: 3,
  priceCny: estimatedCny(3, "SG90 舵机 9g"),
  buy: { url: searchUrl("SG90 舵机 9g"), shop: SEARCH_SHOP },
  sources: [KJELL, SPEC_SHEET, PROTOSUPPLIES],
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
