// Rule 2's words (a signal level too high for a pin, or a high too low for
// an input to read), per language. English is moved verbatim from
// src/checks/rules/voltageMismatch.ts. Which shifter fix is used (pins named,
// or "one channel per pin") is decided by the rule from the English length,
// so both languages name the same pins.

import type { Lang } from "../lang";
import { pullMessages, type PullAdvice } from "./pull";
import { about, cn, joinList, range, sharedMessages, volts, type Amount } from "./shared";

const zhs = sharedMessages.zh;

/** One shifter's victims, all at one level (undefined: the level isn't known). */
export type LevelGroup = { level: number | undefined; pins: string[] };

export interface VoltageMismatchMessages {
  /** One victim pin: a free channel of the shifter, with its rails. */
  shifterOne(shifter: string, from: string, to: string, hv: number, lv: number | undefined, channel: number): string;
  /** Several victims at one level, each on its own channel. */
  shifterNamed(shifter: string, from: string, to: string[], hv: number, lv: number | undefined, channels: number[]): string;
  /** Several victims at one level, too many to name. */
  shifterPerPin(shifter: string, from: string, hv: number, lv: number | undefined): string;
  /** The sender is a shifter channel itself, so no pin is named: one channel per signal. */
  downPerSignal(shifter: string, hv: number, lv: number | undefined): string;
  /** The sending shifter channel's other side is free: move the receiving pins onto it. */
  downMove(moves: { pins: string[]; from: string; to: string }[], lv: number): string;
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
  /**
   * A driver's high below the level `part`'s inputs need to read as high:
   * its pins named, or counted when a list would be too long.
   */
  lowWhat(source: string, level: Amount, part: string, pins: string[] | number, need: Amount, may: boolean): string;
  /** Why a high below that level is a problem. */
  lowWhy(may: boolean, parts: string[]): string;
  /** Move the victims' logic supply pins (`pins`) to a board pin the driver's level suits. */
  lowPowerFix(pins: string[], to: string, min?: Amount, max?: Amount): string;
  /** The shifter the other way round, for one victim: the driver on LV, the input on HV. */
  upOne(shifter: string, from: string, to: string, lv: number, hv: number, channel: number): string;
  /** The same for several victims at one level, each on its own channel (`channels`, in order). */
  upNamed(shifter: string, from: string, to: string[], lv: number, hv: number, channels: number[]): string;
  /** The same, too many to name, or victims at more than one level (`hv` undefined). */
  upPerPin(shifter: string, from: string, lv: number, hv: number | undefined): string;
  /** Several signals, one channel each: each sending pin on LV, its input on HV. */
  upPairs(shifter: string, pairs: { from: string; to: string; channel: number }[], lv: number, hv: number): string;
  /** The same, too many to name. */
  upPerSignal(shifter: string, lv: number, hv: number | undefined): string;
  /** Inputs already on the shifter's LV channels, their HV pins free: move each to its HV pin. */
  upMove(part: string, moves: { pins: string[]; from: string; to: string }[], hv: number): string;
  /**
   * A switch puts a supply's level on a board pin that can't take it: `part`
   * the button, limit switch or relay, `when` how its contacts `a` and `b`
   * join (a button: pressed; a limit switch: pressed or released), `supply` and `pin` as named in the text, `may` when the limit or
   * the level is an estimate.
   */
  switchOver(part: string, when: "pressed" | "released" | "on" | "off", a: string, b: string, supply: string, pin: string, level: Amount, may: boolean): string;
  /** Move the switch to GND and use the board's pull-up (`label`: the board pin's label). `hand`: a limit switch, not a relay. */
  switchOverFix(supply: string, label: string, pull: PullAdvice, button: boolean, hand?: boolean): string;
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
// The shifter lifting a low high: the driver on LV, the input on HV.
const upRails = (lv: number, hv: number | undefined) =>
  `with LV on ${volts(lv)} V and HV on ${hv === undefined ? "that pin's own logic level" : `${volts(hv)} V`}`;
/** Channels in order: "LV1 and LV2", "LV1–LV3" when they run on, otherwise a list. */
const channelRun = (side: string, chans: number[], list: (items: string[]) => string, and: string) => {
  const names = chans.map((c) => `${side}${c}`);
  if (names.length === 2) return `${names[0]} ${and} ${names[1]}`;
  const run = chans.every((c, i) => i === 0 || c === chans[i - 1] + 1);
  return run ? `${names[0]}–${names[names.length - 1]}` : list(names);
};

/** "a 3.3 V high", "a high of about 3.3 V". */
const aHigh = (level: Amount) =>
  level.estimate ? `a high of about ${volts(level.value)} V` : `a ${volts(level.value)} V high`;

const en: VoltageMismatchMessages = {
  shifterOne: (shifter, from, to, hv, lv, c) =>
    `${shifterHead(shifter)}: ${from} → HV${c} and LV${c} → ${to}, ${rails(hv, lv)}.`,
  shifterNamed(shifter, from, to, hv, lv, channels) {
    const hvs = channelRun("HV", channels, (x) => joinList(x), "and");
    const lvs = joinList(to.map((p, i) => `LV${channels[i]} → ${p}`));
    return `${shifterHead(shifter)}: ${from} → ${hvs}, ${lvs}, ${rails(hv, lv)}.`;
  },
  shifterPerPin: (shifter, from, hv, lv) =>
    `${shifterHead(shifter)}, one channel per pin: ${from} → HV and the pin → LV, ${rails(hv, lv)}.`,
  downPerSignal: (shifter, hv, lv) =>
    `${shifterHead(shifter)}, one channel per signal: the sending pin → HV and the receiving pin → LV, ${rails(hv, lv)}.`,
  downMove: (moves, lv) =>
    `Move ${joinList(moves.map((m) => `${joinList(m.pins)} from ${m.from} to ${m.to}`))}, with LV on ${volts(lv)} V.`,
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
  lowWhat(source, level, part, pins, need, may) {
    const one = Array.isArray(pins) && pins.length === 1;
    const to = Array.isArray(pins) ? `${owner(part)} ${joinList(pins)}` : `${pins} of ${owner(part)} inputs`;
    return `${source} sends ${aHigh(level)} into ${to}, which ${may ? "may need" : one ? "needs" : "need"} at least ${about(Boolean(need.estimate))}${volts(need.value)} V to read it as high.`;
  },
  lowWhy: (may, parts) =>
    `Below that, a high ${may ? "may" : "can"} read either way, so ${joinList(parts)} ${may ? "may" : "can"} miss signals or act on them at random.`,
  lowPowerFix: (pins, to, min, max) =>
    `Wire ${joinList(pins)} to ${to} instead (${pins.length > 1 ? "they take" : "it takes"} ${range(min, max)}).`,
  upOne: (shifter, from, to, lv, hv, c) =>
    `${shifterHead(shifter)}: ${from} → LV${c} and HV${c} → ${to}, ${upRails(lv, hv)}.`,
  upNamed(shifter, from, to, lv, hv, channels) {
    const lvs = channelRun("LV", channels, (x) => joinList(x), "and");
    const hvs = joinList(to.map((p, i) => `HV${channels[i]} → ${p}`));
    return `${shifterHead(shifter)}: ${from} → ${lvs}, ${hvs}, ${upRails(lv, hv)}.`;
  },
  upPerPin: (shifter, from, lv, hv) =>
    `${shifterHead(shifter)}, one channel per pin: ${from} → LV and HV → the pin, ${upRails(lv, hv)}.`,
  upPairs: (shifter, pairs, lv, hv) =>
    `${shifterHead(shifter)}: ${pairs.map((p) => `${p.from} → LV${p.channel}, HV${p.channel} → ${p.to}`).join("; ")}, ${upRails(lv, hv)}.`,
  upPerSignal: (shifter, lv, hv) =>
    `${shifterHead(shifter)}, one channel per signal: the sending pin → LV and HV → its input, ${upRails(lv, hv)}.`,
  upMove: (part, moves, hv) =>
    `Move ${owner(part)} ${joinList(moves.map((m) => `${joinList(m.pins)} from ${m.from} to ${m.to}`))}, with HV on ${volts(hv)} V.`,
  switchOver(part, when, a, b, supply, pin, level, may) {
    const v = `${level.estimate ? "about " : ""}${volts(level.value)} V`;
    const cant = `which ${may ? "may not" : "can't"} take ${v}`;
    if (when === "pressed") return `Pressing ${part} puts ${v} from ${supply} onto ${pin}, ${cant}.`;
    if (when === "released") return `While ${part} isn't pressed, its ${a} joins ${b} and keeps ${v} from ${supply} on ${pin}, ${cant}.`;
    return when === "on"
      ? `When ${part} switches on, its ${a} joins ${b} and puts ${v} from ${supply} onto ${pin}, ${cant}.`
      : `While ${part} is off, its ${a} joins ${b} and keeps ${v} from ${supply} on ${pin}, ${cant}.`;
  },
  switchOverFix: (supply, label, pull, button, hand) =>
    `Wire the ${button ? "button" : hand ? "switch" : "relay's contact"} to GND instead of ${supply} and ${pullMessages.en.setUp(label, pull)}.`,
};

const zhLevel = (lv: number | undefined) => (lv === undefined ? "较低的电源" : `${volts(lv)} V`);
const zhRails = (hv: number, lv: number | undefined) => cn`HV 接 ${volts(hv)} V，LV 接${zhLevel(lv)}`;
const zhLevelHead = (shifter: string, hv: number) =>
  cn`每种电平各用一个${shifter}，HV 都接 ${volts(hv)} V`;
const zhUpRails = (lv: number, hv: number | undefined) =>
  cn`LV 接 ${volts(lv)} V，HV 接${hv === undefined ? "该引脚自己的逻辑电平" : `${volts(hv)} V`}`;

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
  shifterOne: (shifter, from, to, hv, lv, c) =>
    cn`在它们之间加上${shifter}：${from} → HV${c}，LV${c} → ${to}，${zhRails(hv, lv)}。`,
  shifterNamed(shifter, from, to, hv, lv, channels) {
    const hvs = channelRun("HV", channels, (x) => zhs.list(x), "和");
    const lvs = zhs.list(to.map((p, i) => `LV${channels[i]} → ${p}`));
    return cn`在它们之间加上${shifter}：${from} → ${hvs}，${lvs}，${zhRails(hv, lv)}。`;
  },
  shifterPerPin: (shifter, from, hv, lv) =>
    cn`在它们之间加上${shifter}，每个引脚用一个通道：${from} → HV，该引脚 → LV，${zhRails(hv, lv)}。`,
  downPerSignal: (shifter, hv, lv) =>
    cn`在它们之间加上${shifter}，每路信号用一个通道：发出信号的引脚 → HV，接收信号的引脚 → LV，${zhRails(hv, lv)}。`,
  downMove: (moves, lv) =>
    cn`把${moves.map((m) => cn`${zhs.list(m.pins)}从${m.from}改接到${m.to}`).join("、")}，LV 接 ${volts(lv)} V。`,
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
  lowWhat: (source, level, part, pins, need, may) =>
    cn`${source}输出的高电平只有${zhs.v(level)}，而${part}的${Array.isArray(pins) ? zhs.list(pins) : cn`${pins} 个输入引脚`}${may ? "可能" : ""}需要至少${zhs.v(need)}才能读成高电平。`,
  lowWhy: (may, parts) =>
    cn`低于这个值的高电平${may ? "可能" : ""}读数不定，${zhs.list(parts)}${may ? "可能会" : "会"}漏掉信号或随机动作。`,
  lowPowerFix: (pins, to, min, max) =>
    cn`改为把${zhs.list(pins)}连接到${to}（${pins.length > 1 ? "它们" : "它"}可接受${zhs.range(min, max)}）。`,
  upOne: (shifter, from, to, lv, hv, c) =>
    cn`在它们之间加上${shifter}：${from} → LV${c}，HV${c} → ${to}，${zhUpRails(lv, hv)}。`,
  upNamed(shifter, from, to, lv, hv, channels) {
    const lvs = channelRun("LV", channels, (x) => zhs.list(x), "和");
    const hvs = zhs.list(to.map((p, i) => `HV${channels[i]} → ${p}`));
    return cn`在它们之间加上${shifter}：${from} → ${lvs}，${hvs}，${zhUpRails(lv, hv)}。`;
  },
  upPerPin: (shifter, from, lv, hv) =>
    cn`在它们之间加上${shifter}，每个引脚用一个通道：${from} → LV，HV → 该引脚，${zhUpRails(lv, hv)}。`,
  upPairs: (shifter, pairs, lv, hv) =>
    cn`在它们之间加上${shifter}：${pairs.map((p) => `${p.from} → LV${p.channel}，HV${p.channel} → ${p.to}`).join("；")}，${zhUpRails(lv, hv)}。`,
  upPerSignal: (shifter, lv, hv) =>
    cn`在它们之间加上${shifter}，每路信号用一个通道：发出信号的引脚 → LV，HV → 它所接的输入引脚，${zhUpRails(lv, hv)}。`,
  upMove: (part, moves, hv) =>
    cn`把${part}的${moves.map((m) => cn`${zhs.list(m.pins)}从${m.from}改接到${m.to}`).join("、")}，HV 接 ${volts(hv)} V。`,
  switchOver(part, when, a, b, supply, pin, level, may) {
    const v = zhs.v(level);
    const cant = cn`它${may ? "可能" : ""}承受不了${v}`;
    if (when === "pressed") return cn`按下${part}会把来自${supply}的${v}送到${pin}上，${cant}。`;
    if (when === "released") return cn`${part}没被压下时，公共端${a}与常闭端${b}相通，来自${supply}的${v}会一直留在${pin}上，${cant}。`;
    return when === "on"
      ? cn`${part}吸合时，公共端${a}会与常开端${b}接通，把来自${supply}的${v}送到${pin}上，${cant}。`
      : cn`${part}未吸合时，公共端${a}与常闭端${b}相通，来自${supply}的${v}会一直留在${pin}上，${cant}。`;
  },
  switchOverFix: (supply, label, pull, button, hand) =>
    cn`把${button ? "按钮" : hand ? "开关" : "继电器的触点"}改接到 GND（地），不要接${supply}，并${pullMessages.zh.setUp(label, pull)}。`,
};

export const voltageMismatchMessages: Record<Lang, VoltageMismatchMessages> = { en, zh };
