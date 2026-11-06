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
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

export const aaPack6: PartDef = {
  id: "aa-pack-6",
  name: "6×AA battery pack",
  category: "Power",
  description:
    "A plastic holder for six AA cells in series with red (+) and black (−) leads: 9 V with alkaline cells or 7.2 V with NiMH.",
  keywords: [
    "aa",
    "battery",
    "batteries",
    "battery pack",
    "battery holder",
    "6xaa",
    "6 aa",
    "alkaline",
    "nimh",
  ],
  priceUsd: 7,
  priceCny: estimatedCny(7, "6节5号电池盒 带开关"),
  buy: { url: searchUrl("6节5号电池盒 带开关"), shop: SEARCH_SHOP },
  sources: [E91, ENELOOP],
  settings: [CELL_SETTING, CAPACITY_SETTING],
  pins: (s: SettingValues) => [
    {
      id: "plus",
      label: "+",
      kind: "power-out",
      group: "leads",
      side: "right",
      volts: packVolts(6, s.cells),
      maxCurrentMa: packBudget(s.cells),
      usableFraction: packUsable(s.cells),
    },
    { id: "minus", label: "−", kind: "ground", group: "leads", side: "right" },
  ],
  alwaysPowered: true,
};
