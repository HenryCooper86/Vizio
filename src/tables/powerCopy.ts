// The power budget's sentences, shared by the Power tab and the summary so
// they cannot drift apart. ESTIMATE_FOOT is also the parts list footnote.
// The words live in src/i18n/tables.ts; the English constants keep their
// old names for existing importers.

import type { Lang } from "../i18n/lang";
import { tablesMessages } from "../i18n/tables";
import type { SupplyBlock } from "./powerBudget";

const t = (lang: Lang) => tablesMessages[lang];

export const powerEmptyDesign = (lang: Lang = "en") => t(lang).emptyDesign;
export const powerEmptyBlock = (lang: Lang = "en") => t(lang).emptyBlock;
export const powerShared = (lang: Lang = "en") => t(lang).shared;
export const powerLoop = (lang: Lang = "en") => t(lang).loop;
export const estimateFoot = (lang: Lang = "en") => t(lang).estimateFoot;

export const POWER_EMPTY_DESIGN = powerEmptyDesign();
export const POWER_EMPTY_BLOCK = powerEmptyBlock();
export const POWER_SHARED = powerShared();
export const POWER_LOOP = powerLoop();
export const ESTIMATE_FOOT = estimateFoot();

export const star = (estimate: boolean) => (estimate ? "*" : "");

/** True when a "*" is shown anywhere in the block's table. */
export const hasStars = (b: SupplyBlock) => b.loads.some((l) => l.estimate);

export const canGiveLine = (b: SupplyBlock, lang: Lang = "en") => t(lang).canGive(b.canGiveMa!, b.canGiveEstimate);

export const typicalOverLine = (b: SupplyBlock, lang: Lang = "en") => t(lang).typicalOver(b.capacityMah !== undefined);

export const typicalOver = (b: SupplyBlock) => b.canGiveMa !== undefined && b.typicalMa > b.canGiveMa;

export const runtimeLine = (b: SupplyBlock, lang: Lang = "en") =>
  t(lang).runtimeLine(t(lang).runtime(b.runtimeMin!), b.capacityMah!, b.usablePct!);

export const overPeakLine = (b: SupplyBlock, lang: Lang = "en") => t(lang).overPeak(b.capacityMah !== undefined);

export const shortRuntimeMark = (minutes: number, lang: Lang = "en") => t(lang).shortRuntimeMark(minutes);
