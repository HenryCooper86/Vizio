import type { PartDef, SettingValues } from "../types";
import {
  CAPACITY_SETTING,
  CELL_SETTING,
  E91,
  ENELOOP,
  packBudget,
  packUsable,
  packVolts,
} from "./aa-cells";

export const aaPack4: PartDef = {
  id: "aa-pack-4",
  name: "4×AA battery pack",
  category: "Power",
  description:
    "A plastic holder for four AA cells in series with red (+) and black (−) leads: 6 V with alkaline cells or 4.8 V with NiMH.",
  keywords: [
    "aa",
    "battery",
    "batteries",
    "battery pack",
    "battery holder",
    "4xaa",
    "4 aa",
    "alkaline",
    "nimh",
  ],
  priceUsd: 5,
  sources: [E91, ENELOOP],
  settings: [CELL_SETTING, CAPACITY_SETTING],
  pins: (s: SettingValues) => [
    {
      id: "plus",
      label: "+",
      kind: "power-out",
      group: "leads",
      side: "right",
      volts: packVolts(4, s.cells),
      maxCurrentMa: packBudget(s.cells),
      usableFraction: packUsable(s.cells),
    },
    { id: "minus", label: "−", kind: "ground", group: "leads", side: "right" },
  ],
  alwaysPowered: true,
};
