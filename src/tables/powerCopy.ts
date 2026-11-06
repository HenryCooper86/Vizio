// The power budget's sentences, shared by the Power tab and the summary so
// they cannot drift apart. ESTIMATE_FOOT is also the parts list footnote.

import { about, ma } from "../checks/rules/shared";
import { runtimeText, type SupplyBlock } from "./powerBudget";

export const POWER_EMPTY_DESIGN = "Add a battery or power supply to see the power budget.";
export const POWER_EMPTY_BLOCK = "Nothing is drawing from this supply yet.";
export const POWER_SHARED = "Shared, can't tell how they split.";
export const POWER_LOOP = "Part of this supply's load couldn't be followed (a loop in the wiring).";
export const ESTIMATE_FOOT = "* estimate";

export const star = (estimate: boolean) => (estimate ? "*" : "");

/** True when a "*" is shown anywhere in the block's table. */
export const hasStars = (b: SupplyBlock) => b.loads.some((l) => l.estimate);

export const canGiveLine = (b: SupplyBlock) =>
  `Can give ${about(b.canGiveEstimate)}${ma(b.canGiveMa!)} mA.`;

export const typicalOverLine = (b: SupplyBlock) =>
  `Even at typical draw this needs more than the ${b.capacityMah !== undefined ? "pack" : "supply"} gives.`;

export const typicalOver = (b: SupplyBlock) =>
  b.canGiveMa !== undefined && b.typicalMa > b.canGiveMa;

export const runtimeLine = (b: SupplyBlock) =>
  `Runs ${runtimeText(b.runtimeMin!)} at typical draw (${ma(b.capacityMah!)} mAh, ${b.usablePct}% usable).`;

export const overPeakLine = (b: SupplyBlock) =>
  `If everything starts or stalls at once, this can need more than the ${b.capacityMah !== undefined ? "pack" : "supply"} gives, which can reset the board.`;
