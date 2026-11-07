// Rule 2's words (a signal level too high for a pin), per language. English
// is moved verbatim from src/checks/rules/voltageMismatch.ts. Which shifter
// fix is used (pins named, or "one channel per pin") is decided by the rule
// from the English length, so both languages name the same pins.

import type { Lang } from "../lang";
import { cn, joinList, sharedMessages, volts, type Amount } from "./shared";

const zhs = sharedMessages.zh;

/** One shifter's victims, all at one level (undefined: the level isn't known). */
export type LevelGroup = { level: number | undefined; pins: string[] };

export interface VoltageMismatchMessages {
  /** One victim pin: the shifter's first channel, with its rails. */
  shifterOne(shifter: string, from: string, to: string, hv: number, lv: number | undefined): string;
  /** Several victims at one level, each on its own channel. */
  shifterNamed(shifter: string, from: string, to: string[], hv: number, lv: number | undefined): string;
  /** Several victims at one level, too many to name. */
  shifterPerPin(shifter: string, from: string, hv: number, lv: number | undefined): string;
  /** Victims at more than one level, highest first: one shifter each, pins named. */
  perLevelNamed(shifter: string, from: string, hv: number, groups: LevelGroup[]): string;
  /** The same, too many to name: only the levels. */
  perLevel(shifter: string, from: string, hv: number, levels: (number | undefined)[]): string;
  /** Three or more victim pins: the boards they're on, at most three by name. */
  pinsOnBoards(boards: string[]): string;
  /** A board's io pin wired to other boards' lower-level pins (no known direction). */
  boardWhat(source: string, to: string, level: Amount, boards: string[]): string;
  /** Firm boards can't take the level; estimated ones may not. */
  boardWhy(manyPins: boolean, firm: string[], estimated: string[], level: Amount): string;
  /** An output's level into firm and estimated victims: two clauses. */
  sendsMixed(source: string, level: Amount, firm: string[], estimated: string[]): string;
  /** An output's level into victims that can't (or may not) take it. */
  sends(source: string, level: Amount, pins: string[], may: boolean): string;
  /** `pin` is the one victim; undefined for several ("these pins"). */
  why(may: boolean, pin: string | undefined, parts: string[]): string;
}

const levelText = (lv: number | undefined) =>
  lv === undefined ? "the lower supply" : `${volts(lv)} V`;

/** "Arduino Uno R3's", "Test parts'". */
const owner = (name: string) => `${name}${name.endsWith("s") ? "'" : "'s"}`;

/**
 * "ESP32 DevKitC's pins can't take 5 V, and RDK X3 Module's may not": the
 * boards whose limit is firm, then those whose limit is an estimate (B43).
 */
function boardsCant(firm: string[], est: string[], v: string): string {
  // Three or more boards are named in `what`; here they are "these boards".
  if (firm.length + est.length > 2) {
    if (!est.length) return `these boards' pins can't take ${v}`;
    if (!firm.length) return `these boards' pins may not take ${v}`;
    return `some of these boards' pins can't take ${v}, and the rest may not`;
  }
  const list = (names: string[]) => joinList(names.map(owner));
  if (!est.length) return `${list(firm)} pins can't take ${v}`;
  if (!firm.length) return `${list(est)} pins may not take ${v}`;
  return `${list(firm)} pins can't take ${v}, and ${list(est)} may not`;
}

const rails = (hv: number, lv: number | undefined) =>
  `with HV on ${volts(hv)} V and LV on ${levelText(lv)}`;
const shifterHead = (shifter: string) => `Put the ${shifter} between them`;
const levelHead = (shifter: string, hv: number) =>
  `Put one ${shifter} per level, each with HV on ${volts(hv)} V`;

const en: VoltageMismatchMessages = {
  shifterOne: (shifter, from, to, hv, lv) =>
    `${shifterHead(shifter)}: ${from} → HV1 and LV1 → ${to}, ${rails(hv, lv)}.`,
  shifterNamed(shifter, from, to, hv, lv) {
    const n = to.length;
    const hvs = n === 2 ? "HV1 and HV2" : `HV1–HV${n}`;
    const lvs = joinList(to.map((p, i) => `LV${i + 1} → ${p}`));
    return `${shifterHead(shifter)}: ${from} → ${hvs}, ${lvs}, ${rails(hv, lv)}.`;
  },
  shifterPerPin: (shifter, from, hv, lv) =>
    `${shifterHead(shifter)}, one channel per pin: ${from} → HV and the pin → LV, ${rails(hv, lv)}.`,
  perLevelNamed: (shifter, from, hv, groups) =>
    `${levelHead(shifter, hv)}: ${groups
      .map((g) => `LV on ${levelText(g.level)} for ${joinList(g.pins)}`)
      .join(", ")}; ${from} → HV, each pin → LV.`,
  perLevel: (shifter, from, hv, levels) =>
    `${levelHead(shifter, hv)} and LV on that level (${joinList(levels.map(levelText), "or")}), one channel per pin: ${from} → HV and the pin → LV.`,
  pinsOnBoards: (all) =>
    `pins on ${
      all.length <= 3
        ? joinList(all)
        : `${all.slice(0, 2).join(", ")} and ${all.length - 2} other boards`
    }`,
  boardWhat: (source, to, level, all) =>
    // The boards are named already: more than one is "both boards".
    `If ${source} sends signals to ${to}, its ${level.estimate ? "about " : ""}${volts(level.value)} V level may damage ${all.length === 1 ? all[0] : all.length === 2 ? "both boards" : "these boards"}.`,
  boardWhy: (manyPins, firm, est, level) =>
    `${manyPins ? "Any of these pins" : "Either pin"} may be set as an output in code, and ${boardsCant(firm, est, `${level.estimate ? "about " : ""}${volts(level.value)} V`)}.`,
  sendsMixed(source, level, firm, est) {
    const v = `${level.estimate ? "about " : ""}${volts(level.value)} V`;
    return `${source} sends ${v} into ${joinList(firm)}, which can't take ${v}, and ${joinList(est)}, which may not.`;
  },
  sends(source, level, pins, may) {
    const v = `${level.estimate ? "about " : ""}${volts(level.value)} V`;
    return `${source} sends ${v} into ${joinList(pins)}, which ${may ? "may not" : "can't"} take ${v}.`;
  },
  why: (may, pin, parts) =>
    `Too much voltage ${may ? "may" : "can"} permanently damage ${pin ?? "these pins"}, or the whole ${joinList(parts)}.`,
};

const zhLevel = (lv: number | undefined) => (lv === undefined ? "较低的电源" : `${volts(lv)} V`);
const zhRails = (hv: number, lv: number | undefined) => cn`HV 接 ${volts(hv)} V，LV 接${zhLevel(lv)}`;
const zhLevelHead = (shifter: string, hv: number) =>
  cn`每种电平各用一个${shifter}，HV 都接 ${volts(hv)} V`;

/** The Chinese for boardsCant: "X 的引脚承受不了 5 V，Y 的引脚可能也承受不了". */
function zhBoardsCant(firm: string[], est: string[], v: string): string {
  if (firm.length + est.length > 2) {
    if (!est.length) return cn`这些主板的引脚承受不了${v}`;
    if (!firm.length) return cn`这些主板的引脚可能承受不了${v}`;
    return cn`其中一些主板的引脚承受不了${v}，其余主板的引脚可能也承受不了`;
  }
  if (!est.length) return cn`${zhs.list(firm)}的引脚承受不了${v}`;
  if (!firm.length) return cn`${zhs.list(est)}的引脚可能承受不了${v}`;
  return cn`${zhs.list(firm)}的引脚承受不了${v}，${zhs.list(est)}的引脚可能也承受不了`;
}

const zh: VoltageMismatchMessages = {
  shifterOne: (shifter, from, to, hv, lv) =>
    cn`在它们之间加上${shifter}：${from} → HV1，LV1 → ${to}，${zhRails(hv, lv)}。`,
  shifterNamed(shifter, from, to, hv, lv) {
    const n = to.length;
    const hvs = n === 2 ? "HV1 和 HV2" : `HV1–HV${n}`;
    const lvs = zhs.list(to.map((p, i) => `LV${i + 1} → ${p}`));
    return cn`在它们之间加上${shifter}：${from} → ${hvs}，${lvs}，${zhRails(hv, lv)}。`;
  },
  shifterPerPin: (shifter, from, hv, lv) =>
    cn`在它们之间加上${shifter}，每个引脚用一个通道：${from} → HV，该引脚 → LV，${zhRails(hv, lv)}。`,
  perLevelNamed: (shifter, from, hv, groups) =>
    cn`${zhLevelHead(shifter, hv)}：${groups
      .map((g) => cn`LV 接${zhLevel(g.level)}的那个用于${zhs.list(g.pins)}`)
      .join("；")}；${from} → HV，每个引脚 → LV。`,
  perLevel: (shifter, from, hv, levels) =>
    cn`${zhLevelHead(shifter, hv)}，LV 接各自的电平（${zhs.list(levels.map(zhLevel), "or")}），每个引脚用一个通道：${from} → HV，该引脚 → LV。`,
  pinsOnBoards: (all) =>
    all.length <= 3
      ? cn`${zhs.list(all)}上的引脚`
      : cn`${all.slice(0, 2).join("、")}和另外 ${all.length - 2} 块主板上的引脚`,
  boardWhat: (source, to, level, all) =>
    cn`如果${source}向${to}发送信号，它的${zhs.v(level)}电平可能会损坏${all.length === 1 ? all[0] : all.length === 2 ? "这两块主板" : "这些主板"}。`,
  boardWhy: (manyPins, firm, est, level) =>
    cn`${manyPins ? "这些引脚中的任何一个" : "两个引脚中的任何一个"}都可能在代码中被设为输出，而${zhBoardsCant(firm, est, zhs.v(level))}。`,
  // Each group next to its own verdict, so the pins that will be damaged
  // never run together with the ones that may be.
  sendsMixed: (source, level, firm, est) =>
    cn`${source}把${zhs.v(level)}送进了${zhs.list(firm)}（承受不了${zhs.v(level)}），以及${zhs.list(est)}（可能也承受不了）。`,
  sends: (source, level, pins, may) =>
    cn`${source}把${zhs.v(level)}送进了${zhs.list(pins)}，${pins.length > 1 ? "这些引脚" : "它"}${may ? "可能" : ""}承受不了${zhs.v(level)}。`,
  why: (may, pin, parts) =>
    cn`过高的电压${may ? "可能会" : "会"}永久损坏${pin ?? "这些引脚"}，甚至整个${zhs.list(parts)}。`,
};

export const voltageMismatchMessages: Record<Lang, VoltageMismatchMessages> = { en, zh };
