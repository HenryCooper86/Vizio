// The words of rule 4's whole-design side (a supply that can't give what its
// design takes in normal running, R220), per language.

import type { Lang } from "../lang";
import { about, cn, joinList, ma, sharedMessages, type Amount } from "./shared";

const zhs = sharedMessages.zh;

export interface RunningDrawMessages {
  what(supply: string, total: Amount, gives: Amount): string;
  /** `heaviest`: the one or two parts that take the most. */
  why(heaviest: string[], battery: boolean): string;
  packFix(supply: string, pack: string): string;
  fix(total: Amount, battery: boolean): string;
}

const mA = (a: Amount) => `${about(Boolean(a.estimate))}${ma(a.value)} mA`;

const en: RunningDrawMessages = {
  what: (supply, total, gives) => `Everything ${supply} feeds takes ${mA(total)} in normal running, more than it can give (${mA(gives)}).`,
  why: (heaviest, battery) =>
    `${joinList(heaviest)} ${heaviest.length > 1 ? "take" : "takes"} the most. Past its limit a ${battery ? "battery" : "supply"}'s voltage sags, which may reset the board at odd moments.`,
  packFix: (supply, pack) => `Swap ${supply} for a ${pack}, or give the heaviest parts a battery of their own and join the grounds.`,
  fix: (total, battery) =>
    `Use a ${battery ? "battery" : "supply"} of the same voltage that can give at least ${mA(total)}, or give the heaviest parts their own and join the grounds.`,
};

const zh: RunningDrawMessages = {
  what: (supply, total, gives) => cn`${supply}供电的所有元件正常运行时共需${zhs.mA(total)}，超过了它能提供的${zhs.mA(gives)}。`,
  why: (heaviest, battery) => cn`其中${zhs.list(heaviest)}用电最多。超过上限后，${battery ? "电池" : "电源"}的电压会下降，可能让主板不时复位。`,
  packFix: (supply, pack) => cn`把${supply}换成${pack}，或者给用电最多的元件单独配一个电池，并把地线连在一起。`,
  fix: (total, battery) =>
    cn`换一个电压相同、至少能提供${zhs.mA(total)}的${battery ? "电池" : "电源"}，或者给用电最多的元件单独供电，并把地线连在一起。`,
};

export const runningDrawMessages: Record<Lang, RunningDrawMessages> = { en, zh };
