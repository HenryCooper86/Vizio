// The power budget's sentences, shared by the Power tab and the summary so
// they cannot drift apart.

import { ma } from "../checks/rules/shared";
import { runtimeText, type SupplyBlock } from "./powerBudget";

export const POWER_EMPTY_DESIGN = "Add a battery or power supply to see the power budget.";
export const POWER_EMPTY_BLOCK = "Nothing is drawing from this supply yet.";
export const POWER_SHARED = "Shared, can't tell how they split.";
export const POWER_LOOP = "Part of this supply's load couldn't be followed (a loop in the wiring).";
export const POWER_ESTIMATE_FOOT = "* estimate";

export const canGiveLine = (b: SupplyBlock) => `Can give ${ma(b.canGiveMa!)} mA.`;

export const runtimeLine = (b: SupplyBlock) =>
  `Runs ${runtimeText(b.runtimeMin!)} at typical draw (${ma(b.capacityMah!)} mAh, ${b.usablePct}% usable).`;

export const overPeakLine = (b: SupplyBlock) =>
  `If everything starts or stalls at once, this can need more than the ${b.capacityMah !== undefined ? "pack" : "supply"} gives, which can reset the board.`;
