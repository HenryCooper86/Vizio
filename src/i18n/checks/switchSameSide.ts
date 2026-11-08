// Rule 11's words (a switch whose wired legs are all on one side), per
// language.

import type { Lang } from "../lang";
import { cn, joinList, sharedMessages } from "./shared";

const zhs = sharedMessages.zh;

export interface SwitchSameSideMessages {
  /** `legs`: the wired legs' labels, all in one joined group. */
  what(part: string, legs: string[]): string;
  why: string;
  /** `others`: the labels of the legs on the other side, when it has any. */
  fix(others: string[]): string;
}

const en: SwitchSameSideMessages = {
  what: (part, legs) =>
    `${legs.length === 2 ? "Both" : "All"} wires on ${part} go to legs that are always joined (${joinList(legs)}), so pressing it changes nothing.`,
  why: "The legs on one side are joined inside the switch, so the wires are already connected whether it is pressed or not.",
  fix: (others) =>
    others.length
      ? `Move one wire to a leg on the other side (${joinList(others, "or")}).`
      : "Move one wire to a leg on the other side.",
};

const zh: SwitchSameSideMessages = {
  what: (part, legs) =>
    cn`${part}上的${legs.length === 2 ? "两根" : "所有"}导线都接在始终相通的引脚上（${zhs.list(legs)}），所以按下它不会有任何变化。`,
  why: "同一侧的引脚在开关内部本来就是连通的，所以不管有没有按下，这些导线都已经接通了。",
  fix: (others) =>
    others.length
      ? cn`把其中一根导线改接到另一侧的引脚（${zhs.list(others, "or")}）。`
      : "把其中一根导线改接到另一侧的引脚。",
};

export const switchSameSideMessages: Record<Lang, SwitchSameSideMessages> = { en, zh };
