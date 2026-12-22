// Rule 3's words (power into the wrong place: a short, a supply on a signal
// pin, too high, tied together, fed back, a setting its maker says to turn
// off, too low, a level shifter's rails swapped), per language. English is
// moved verbatim from src/checks/rules/powerWrongPlace.ts. Where the English
// keeps to 160 characters by naming fewer things, the rule decides from the
// English, so both languages name the same pins.

import type { Lang } from "../lang";
import { about, cn, joinList, range, sharedMessages, volts, type Amount } from "./shared";

const zhs = sharedMessages.zh;

/** What the signal pins a supply is on are. */
export type SignalKind =
  | { reserved: true }
  /** `switched`: the setting that leaves this one pin unconnected. */
  | { reserved: false; switched?: string };

/** A setting in the maker's language, and whether it is a jumper ("U112 jumper fitted"). */
export type SettingName = { label: string; jumper: boolean };

/** What a part runs from: its own supply (that setting's name), or a supply wired to an input. */
export type RunsFrom = { own: string } | { pin: string; pinName: string };

/** A source to take off the net: by its wire, or by the cable into the named socket. */
export type Unhook = { cable: boolean; name: string };

export interface PowerWrongPlaceMessages {
  /** Fixes. */
  movePin(from: string, to: string, min?: Amount, max?: Amount): string;
  buck(buck: string, target: number, source: string, input: string, output: string, victim: string): string;
  moveTo(supply: string, level: Amount): string;
  /** Catalog batteries that suit, by name. */
  useBatteries(names: string[]): string;
  useSupply(min?: Amount, max?: Amount): string;
  /** A supply straight on ground. */
  shortWhat(source: string, ground: string): string;
  shortWhy: string;
  shortFix: string;
  /** A supply on signal pins, or pins the board uses itself. */
  signalWhat(source: string, signals: string[], kind: SignalKind): string;
  signalWhy(reserved: boolean, plural: boolean, parts: string[]): string;
  signalFix(pin: string): string;
  /** A supply above what power pins take; `limit` for one victim only. */
  highWhat(source: string, upTo: boolean, high: Amount, victims: string[], limit?: Amount): string;
  highWhy(may: boolean, parts: string[]): string;
  highFix(victim: string, min?: Amount, max?: Amount): string;
  /** Sources of different voltage tied together. */
  tiedItem(pin: string, level: Amount): string;
  tiedOthers(count: number): string;
  tiedWhat(several: boolean, items: string[]): string;
  /** `parts` undefined when naming them would be too long: "these parts". */
  tiedWhy(may: boolean, parts?: string[]): string;
  tiedFix(unhook: Unhook[]): string;
  /** Too long to name the sources: take all but one off. */
  tiedFixAll(cables: boolean): string;
  /** A board's own rail with a second supply on it. */
  backWhat(rail: string, other: string, board: string, input: string): string;
  /** With the setting that makes the rail an input, and its maker's reason. */
  backWhySetting(board: string, rail: string, input: string, setting: SettingName): string;
  backWhy(board: string, rail: string, input: string, need: number): string;
  backFix(board: string, input: string, other: string): string;
  /** A setting its maker says must be off while the part runs from its own supply. */
  ownWhat(part: string, setting: SettingName, from: RunsFrom): string;
  ownWhy(setting: SettingName, from: RunsFrom): string;
  ownFix(setting: SettingName, from: RunsFrom): string;
  /** A board to be powered one way at a time, with two in use. `sources` are the supplies on its pins. */
  waysWhat(board: string, usb: boolean, sources: string[]): string;
  waysWhy(damage: boolean, pins: string[]): string;
  waysFixUsb(setting: string): string;
  waysFix(source: string, pin: string): string;
  /** A supply below what power pins need. */
  lowWhat(source: string, level: Amount, victims: string[], need: Amount): string;
  lowWhy(parts: string[]): string;
  /** Under-fed loads whose voltage ranges don't overlap: no one supply suits them all. */
  lowSplit: string;
  /** A level shifter's LV rail above its HV rail. */
  swapWhat(shifter: string, lv: Amount, hv: Amount): string;
  swapWhy(shifter: string, hv: Amount): string;
  swapFix(higher: string, lower: string): string;
}

/**
 * A jumper setting's wording: "U112 jumper fitted" is "the U112 jumper", to
 * take off; any other label is a setting to turn off.
 */
function jumperOf(label: string): { has: string; offStep: string } {
  const m = /^(.+) fitted$/.exec(label);
  return m
    ? { has: `has its ${label}`, offStep: `to take the ${m[1]} off` }
    : { has: `has “${label}” on`, offStep: `to turn off “${label}”` };
}

const at = (f: Amount) => `${about(Boolean(f.estimate))}${volts(f.value)} V`;

/** What the part runs from, what's "in use", and how to undo it. */
const runs = (from: RunsFrom) =>
  "own" in from
    ? {
        runs: "its own supply",
        inUse: `“${from.own}”`,
        undo: `turn off “${from.own}”`,
      }
    : {
        runs: from.pin,
        inUse: from.pin,
        undo: `take the wire off ${from.pinName}`,
      };

const verb = (cable: boolean) => (cable ? "the cable out of" : "the wire off");

const en: PowerWrongPlaceMessages = {
  movePin: (from, to, min, max) =>
    `Move this wire from ${from} to ${to}, which takes ${range(min, max)}.`,
  buck: (buck, target, source, input, output, victim) =>
    `Put the ${buck} between them, set to ${volts(target)} V: ${source} → ${input} and ${output} → ${victim}.`,
  moveTo: (supply, v) =>
    `Move this wire to ${supply}, which gives ${about(Boolean(v.estimate))}${volts(v.value)} V.`,
  useBatteries: (names) =>
    `Use ${joinList(
      names.map((n) => `the ${n}`),
      "or",
    )} instead.`,
  useSupply: (min, max) => `Use a supply of ${range(min, max)} instead.`,
  shortWhat: (source, ground) =>
    `${source} is wired straight to ground (${ground}).`,
  shortWhy:
    "This is a short circuit: the battery or regulator can overheat, and LiPo packs can catch fire.",
  shortFix:
    "Remove this wire: power should reach ground only through a part's VCC → GND.",
  signalWhat(source, signals, kind) {
    const plural = signals.length > 1;
    const kindText = kind.reserved
      ? plural
        ? "which are pins the board uses itself"
        : "a pin the board uses itself"
      : plural
        ? "which are signal pins"
        : kind.switched
          ? `a signal pin that “${kind.switched}” leaves unconnected`
          : "a signal pin";
    return `${source} is a power supply wired to ${joinList(signals)}, ${kindText}.`;
  },
  signalWhy: (reserved, plural, parts) =>
    `${reserved ? (plural ? "These pins aren't" : "This pin isn't") : "Signal pins aren't"} made to carry power, and a supply here can damage ${joinList(parts)}.`,
  signalFix: (pin) =>
    `Take this wire off ${pin}, since a supply only goes to power pins, never to signal pins.`,
  highWhat(source, upTo, high, victims, limit) {
    const limitText =
      victims.length > 1 || !limit
        ? "which can't take that much"
        : `which takes at most ${about(Boolean(limit.estimate))}${volts(limit.value)} V`;
    return `${source} (${upTo ? "up to " : ""}${about(Boolean(high.estimate))}${volts(high.value)} V) is wired to ${joinList(victims)}, ${limitText}.`;
  },
  highWhy: (may, parts) =>
    `Too much voltage ${may ? "may" : "can"} permanently damage ${joinList(parts)}.`,
  highFix: (victim, min, max) =>
    `Power ${victim} from a supply of ${range(min, max)} instead.`,
  tiedItem: (pin, v) =>
    `${pin} at ${about(Boolean(v.estimate))}${volts(v.value)} V`,
  tiedOthers: (n) => `${n} others`,
  tiedWhat: (several, items) =>
    `${several ? "Several" : "Two"} power sources are tied together: ${joinList(items)}.`,
  tiedWhy: (may, parts) =>
    `The higher one pushes current back into the lower one, which ${may ? "may" : "can"} damage ${parts ? joinList(parts) : "these parts"}.`,
  tiedFix(items) {
    const how = items.every((x) => x.cable === items[0].cable)
      ? `take ${verb(items[0].cable)} ${joinList(
          items.map((x) => x.name),
          "or",
        )}`
      : `take ${joinList(
          items.map((x) => `${verb(x.cable)} ${x.name}`),
          "or",
        )}`;
    return `Power these parts from one source only: ${how}.`;
  },
  tiedFixAll: (cables) =>
    `Power these parts from one source only: take the ${cables ? "wires or cables" : "wires"} off all of these sources but one.`,
  backWhat: (rail, other, board, input) =>
    `${rail} gets power from ${other}, while ${board} also runs from ${input}.`,
  backWhySetting: (board, rail, input, setting) =>
    `${board} already makes ${rail} from ${input}, and its maker says ${jumperOf(setting.label).offStep} while ${input} is in use.`,
  backWhy: (board, rail, input, need) =>
    `${board} already makes ${rail} from ${input}; if ${input} drops below ${volts(need)} V, the second supply pushes current back into its regulator and can damage it.`,
  backFix: (board, input, other) =>
    `Power ${board} one way only: take the wire off ${input} or ${other}.`,
  ownWhat: (part, setting, from) =>
    `${part} ${jumperOf(setting.label).has} while it runs from ${runs(from).runs}.`,
  ownWhy: (setting, from) =>
    `Its maker says ${jumperOf(setting.label).offStep} while ${runs(from).inUse} is in use.`,
  ownFix(setting, from) {
    const j = jumperOf(setting.label);
    const take = /^to take /.test(j.offStep)
      ? `Take ${j.offStep.slice("to take ".length)} and turn off “${setting.label}” in its settings`
      : `Turn off “${setting.label}” in its settings`;
    return `${take}, or ${runs(from).undo}.`;
  },
  waysWhat: (board, usb, sources) => `${board} gets power from ${joinList([...(usb ? ["USB"] : []), ...sources])} at the same time.`,
  waysWhy: (damage, pins) =>
    damage
      ? `Its maker says to use only one of USB, ${joinList(pins)}: two at once can damage the board or the supply.`
      : `Its maker says USB, ${joinList(pins)} are ways to power it that exclude one another: use only one.`,
  waysFixUsb: (setting) => `Turn off “${setting}” in its settings, and unplug the other supply before you plug in USB to upload code.`,
  waysFix: (source, pin) => `Keep one of them: take the wire from ${source} off ${pin}.`,
  lowWhat: (source, v, victims, need) =>
    `${source} gives ${about(Boolean(v.estimate))}${volts(v.value)} V, which may be too low for ${joinList(victims)}: ${victims.length > 1 ? "they need" : "it needs"} at least ${about(Boolean(need.estimate))}${volts(need.value)} V.`,
  lowWhy: (parts) =>
    `With too little voltage, ${joinList(parts)} may not start, or may reset at random.`,
  lowSplit:
    "No one supply suits all of these parts: give each one a supply in its own range.",
  swapWhat: (shifter, lv, hv) =>
    `${sharedMessages.en.possessive(shifter, "LV")} side is at ${at(lv)} and its HV side at ${at(hv)} — they're swapped.`,
  swapWhy: (shifter, hv) =>
    `${shifter} only works with the higher voltage on HV, so parts on its ${at(hv)} side may get too much voltage on their signals.`,
  swapFix: (higher, lower) =>
    `Connect the higher voltage (${higher}) to HV and the lower (${lower}) to LV.`,
};

/** What the part runs from, what's in use, and how to undo it, in Chinese. */
const zhRuns = (from: RunsFrom) =>
  "own" in from
    ? { runs: "自己的电源", inUse: `“${from.own}”`, undo: `关闭“${from.own}”` }
    : { runs: from.pin, inUse: from.pin, undo: cn`取下${from.pinName}上的导线` };

/** The step its maker asks for: take the jumper off, or turn the setting off. */
const zhOffStep = (s: SettingName) => (s.jumper ? cn`拔掉跳线帽（关闭“${s.label}”）` : `关闭“${s.label}”`);

/** "取下 A 或 B 上的导线": one verb for all when they are joined the same way, as in English. */
function zhUnhook(items: Unhook[]): string {
  const how = (cable: boolean, names: string[]) =>
    cable ? cn`拔掉插在${zhs.list(names, "or")}上的线缆` : cn`取下${zhs.list(names, "or")}上的导线`;
  return items.every((x) => x.cable === items[0].cable)
    ? how(
        items[0].cable,
        items.map((x) => x.name),
      )
    : zhs.list(
        items.map((x) => how(x.cable, [x.name])),
        "or",
      );
}

const zh: PowerWrongPlaceMessages = {
  movePin: (from, to, min, max) =>
    cn`把这条导线从${from}改接到${to}，它可接受${zhs.range(min, max)}。`,
  buck: (buck, target, source, input, output, victim) =>
    cn`在它们之间加上${buck}，并设为 ${volts(target)} V：${source} → ${input}，${output} → ${victim}。`,
  moveTo: (supply, v) => cn`把这条导线改接到${supply}，它提供${zhs.v(v)}。`,
  useBatteries: (names) => cn`改用${zhs.list(names, "or")}。`,
  useSupply: (min, max) => cn`改用${zhs.range(min, max)}的电源。`,
  shortWhat: (source, ground) => cn`${source}直接连接到了${ground}，也就是 GND（地）。`,
  shortWhy: "这会造成短路：电池或稳压器可能过热，LiPo 电池甚至可能起火。",
  shortFix: "删除这条导线：电源只能经过元件的 VCC → GND 才能到达 GND（地）。",
  signalWhat(source, signals, kind) {
    const plural = signals.length > 1;
    const kindText = kind.reserved
      ? plural
        ? "这些是主板自己使用的引脚"
        : "这是主板自己使用的引脚"
      : plural
        ? "这些是信号引脚"
        : kind.switched
          ? `这是一个信号引脚，而“${kind.switched}”让它处于未连接状态`
          : "这是一个信号引脚";
    return cn`${source}是电源，却连接到了${zhs.list(signals)}，${kindText}。`;
  },
  signalWhy: (reserved, plural, parts) =>
    cn`${reserved ? (plural ? "这些引脚" : "这个引脚") : "信号引脚"}不是用来传输电源的，在这里接电源可能会损坏${zhs.list(parts)}。`,
  signalFix: (pin) => cn`把这条导线从${pin}上取下：电源只能接电源引脚，绝不能接信号引脚。`,
  highWhat(source, upTo, high, victims, limit) {
    const limitText =
      victims.length > 1
        ? "它们承受不了这么高的电压"
        : limit
          ? cn`它最多只能承受${zhs.v(limit)}`
          : "它承受不了这么高的电压";
    return cn`${source}（${upTo ? "最高" : ""}${zhs.v(high)}）连接到了${zhs.list(victims)}，${limitText}。`;
  },
  highWhy: (may, parts) => cn`过高的电压${may ? "可能会" : "会"}永久损坏${zhs.list(parts)}。`,
  highFix: (victim, min, max) => cn`改用${zhs.range(min, max)}的电源给${victim}供电。`,
  tiedItem: (pin, v) => cn`${pin}（${zhs.v(v)}）`,
  tiedOthers: (n) => cn`另外 ${n} 个`,
  tiedWhat: (several, items) =>
    cn`${several ? "多个" : "两个"}电源连在了一起：${zhs.list(items)}。`,
  tiedWhy: (may, parts) =>
    cn`电压较高的电源会把电流倒灌进电压较低的电源，${may ? "可能会" : "会"}损坏${parts ? zhs.list(parts) : "这些元件"}。`,
  tiedFix: (items) => cn`只用一个电源给这些元件供电：${zhUnhook(items)}。`,
  tiedFixAll: (cables) =>
    cn`只用一个电源给这些元件供电：除了其中一个电源，取下其余电源上的${cables ? "导线或线缆" : "导线"}。`,
  backWhat: (rail, other, board, input) =>
    cn`${rail}由${other}供电，而${board}同时还由${input}供电。`,
  backWhySetting: (board, rail, input, setting) =>
    cn`${board}已经用${input}产生${rail}，而它的厂家说明，使用${input}时要${zhOffStep(setting)}。`,
  backWhy: (board, rail, input, need) =>
    cn`${board}已经用${input}产生${rail}；如果${input}降到 ${volts(need)} V 以下，第二个电源就会把电流倒灌进它的稳压器，可能会损坏稳压器。`,
  backFix: (board, input, other) =>
    cn`只用一种方式给${board}供电：取下${input}或${other}上的导线。`,
  ownWhat: (part, setting, from) =>
    setting.jumper
      ? cn`${part}插着跳线帽（“${setting.label}”已打开），同时它又由${zhRuns(from).runs}供电。`
      : cn`${part}打开了“${setting.label}”，同时它又由${zhRuns(from).runs}供电。`,
  ownWhy: (setting, from) =>
    cn`它的厂家说明，使用${zhRuns(from).inUse}时要${zhOffStep(setting)}。`,
  ownFix: (setting, from) =>
    cn`${setting.jumper ? "拔掉跳线帽，并" : ""}在设置中关闭“${setting.label}”，或者${zhRuns(from).undo}。`,
  waysWhat: (board, usb, sources) => cn`${board}同时由${zhs.list([...(usb ? ["USB"] : []), ...sources])}供电。`,
  waysWhy: (damage, pins) =>
    damage
      ? cn`它的厂家说明，USB、${pins.join("、")}只能选一种供电：同时使用两种可能损坏主板或电源。`
      : cn`它的厂家说明，USB、${pins.join("、")}这几种供电方式互斥：只能使用其中一种。`,
  waysFixUsb: (setting) => cn`在设置中关闭“${setting}”，并且在插上 USB 上传代码之前先断开另一个电源。`,
  waysFix: (source, pin) => cn`只保留一种：把来自${source}的导线从${pin}上拆下。`,
  lowWhat: (source, v, victims, need) =>
    cn`${source}提供${zhs.v(v)}，对${zhs.list(victims)}来说可能太低：${victims.length > 1 ? "它们" : "它"}至少需要${zhs.v(need)}。`,
  lowWhy: (parts) => cn`电压太低时，${zhs.list(parts)}可能无法启动，或随机复位。`,
  lowSplit: "没有一个电源能同时适合这些元件：请给每个元件接一个电压在它自己范围内的电源。",
  swapWhat: (shifter, lv, hv) =>
    cn`${shifter}的 LV 一侧是${zhs.v(lv)}，HV 一侧却是${zhs.v(hv)}——两侧接反了。`,
  swapWhy: (shifter, hv) =>
    cn`${shifter}只有在 HV 接较高电压时才能正常工作，所以接在它${zhs.v(hv)}一侧的元件，信号上可能会承受过高的电压。`,
  swapFix: (higher, lower) =>
    cn`把较高的电压（${higher}）接到 HV，把较低的电压（${lower}）接到 LV。`,
};

export const powerWrongPlaceMessages: Record<Lang, PowerWrongPlaceMessages> = { en, zh };
