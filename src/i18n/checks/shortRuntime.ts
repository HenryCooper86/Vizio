// Rule 10's words (a battery that lasts under half an hour at typical draw),
// per language. The minutes are the Power tab's rounded figure; 0 means the
// tab's "under 5 minutes".

import type { Lang } from "../lang";
import { about, cn, ma } from "./shared";

export interface ShortRuntimeMessages {
  what(battery: string, minutes: number): string;
  why(capacityMah: number, usablePct: number, typicalMa: number, estimate: boolean): string;
  fix(hasCapacitySetting: boolean): string;
}

const en: ShortRuntimeMessages = {
  what: (battery, minutes) =>
    minutes < 5
      ? `${battery} lasts under 5 minutes at typical draw.`
      : `${battery} lasts about ${minutes} minutes at typical draw.`,
  why: (capacityMah, usablePct, typicalMa, estimate) =>
    `Its ${ma(capacityMah)} mAh (${usablePct}% usable) is spread across ${about(estimate)}${ma(typicalMa)} mA of typical draw. This assumes everything draws its typical current all the time, so the real runtime is often longer.`,
  fix: (hasCapacitySetting) =>
    `Use a pack with more capacity (more mAh) at the same voltage, or run fewer loads from this pack.${hasCapacitySetting ? " If your pack is bigger, set its capacity in its settings." : ""}`,
};

const zh: ShortRuntimeMessages = {
  what: (battery, minutes) =>
    minutes < 5
      ? cn`${battery}按典型电流使用，撑不到 5 分钟。`
      : cn`${battery}按典型电流使用，大约能用 ${minutes} 分钟。`,
  why: (capacityMah, usablePct, typicalMa, estimate) =>
    cn`它的 ${ma(capacityMah)} mAh（可用 ${usablePct}%）要供给${estimate ? "约 " : ""}${ma(typicalMa)} mA 的典型电流。这里假设所有元件始终按典型电流工作，所以实际运行时间往往更长。`,
  fix: (hasCapacitySetting) =>
    `换一个相同电压、容量更大（mAh 更多）的电池组，或者少接几个元件。${hasCapacitySetting ? "如果你的电池实际容量更大，请在它的设置里改一下容量。" : ""}`,
};

export const shortRuntimeMessages: Record<Lang, ShortRuntimeMessages> = { en, zh };
