// Rule 4's words (more current drawn than a supply or a socket can give),
// per language. English is moved verbatim from
// src/checks/rules/tooMuchCurrent.ts.

import type { Lang } from "../lang";
import { about, cn, joinList, ma, sharedMessages, volts, type Amount } from "./shared";

const zhs = sharedMessages.zh;

export type FeedFix = {
  /** The feed pin to wire, and its part's ground pin's label, if it has one. */
  feed: string;
  ground?: string;
  /** A catalog battery big enough, by name. */
  pack?: string;
  total: Amount;
  /** The loads' parts. */
  parts: string[];
  /** The feed pin's label. */
  via: string;
};

export type Draw = {
  /** The source's name, and its pin's label. */
  source: string;
  sourceLabel: string;
  /** Each load (two or fewer are named; more are counted). */
  loads: string[];
  /** Rails made from the source whose loads count here too. */
  rails: string[];
  /** The rails are on the source's own part ("its 3.3V"). */
  ownRails: boolean;
  /** The one load is a motor. */
  stalls: boolean;
  total: Amount;
};

export type Budget = {
  source: string;
  budget: Amount;
  rails: string[];
  ownRails: boolean;
  may: boolean;
  /** The source's part. */
  board: string;
};

export interface TooMuchCurrentMessages {
  /** Cable-fed loads: a supply big enough on their feed. */
  feedFix(f: FeedFix): string;
  /** A source that gives power until a supply is plugged into its part's socket. */
  handoverFix(v: number, socket: string): string;
  /** A plug-in supply: a bigger one in the same socket. */
  plugFix(v: number, total: Amount, socket: string): string;
  /** One socket's own limit. */
  socketWhat(part: string, draw: Amount, socket: string): string;
  socketWhy(kind: string, limit: Amount): string;
  /** `noun`: what plugs into the socket, if the port says. */
  socketFix(kind: string, noun: string | undefined, limit: Amount): string;
  what(d: Draw): string;
  why(b: Budget): string;
  /** A part with no ground pin of its own: "X's ground". */
  groundOf(part: string): string;
  /** Move the heaviest loads (three or more are counted) to a supply of their own. */
  ownSupplyFix(parts: string[], need: Amount, join: string): string;
  /** More of the battery that's already overloaded. */
  secondPackFix(parts: string[], pack: string, join: string): string;
  ownPackFix(parts: string[], pack: string, join: string): string;
}

/** "these 3 parts from their", "A and B from their", "A from its". */
const whom = (names: string[]) =>
  names.length > 2
    ? `these ${names.length} parts from their`
    : `${joinList(names)} from ${names.length > 1 ? "their" : "its"}`;

const en: TooMuchCurrentMessages = {
  feedFix(f) {
    const names = f.parts;
    const who =
      names.length > 2
        ? `these ${names.length} parts get their`
        : `${joinList(names)} ${names.length > 1 ? "get their" : "gets its"}`;
    const wire = `Wire ${f.feed}${f.ground ? ` and ${f.ground}` : ""}`;
    const to = f.pack
      ? `to a ${f.pack} instead`
      : `to a supply that can give at least ${about(Boolean(f.total.estimate))}${ma(f.total.value)} mA`;
    return `${wire} ${to}; ${who} power through ${f.via}.`;
  },
  handoverFix: (v, socket) => `Plug a ${volts(v)} V supply into ${socket}.`,
  plugFix: (v, total, socket) =>
    `Plug a ${volts(v)} V supply that can give at least ${about(Boolean(total.estimate))}${ma(total.value)} mA into ${socket} instead.`,
  socketWhat: (part, draw, socket) =>
    `${part} can draw up to ${about(Boolean(draw.estimate))}${ma(draw.value)} mA through ${socket}, more than one socket can carry.`,
  socketWhy: (kind, limit) =>
    `Each ${kind} socket carries at most ${about(Boolean(limit.estimate))}${ma(limit.value)} mA.`,
  socketFix: (kind, noun, limit) =>
    `Use a ${kind} ${noun ?? "part"} that draws ${about(Boolean(limit.estimate))}${ma(limit.value)} mA or less.`,
  what(d) {
    const { loads } = d;
    const drawn = `${about(Boolean(d.total.estimate))}${ma(d.total.value)} mA`;
    const railLabels = joinList(d.rails);
    // A count of parts takes in the loads on those rails, so it names them
    // too: "3 parts on uno's 5V and 3.3V".
    const railNames = d.rails.length ? ` and ${railLabels}` : "";
    const who =
      loads.length > 2
        ? `${loads.length} parts on ${d.source}${railNames}`
        : joinList(loads);
    const when =
      loads.length > 1 ? " together" : d.stalls ? " when it stalls" : "";
    return loads.length > 2
      ? `${who} can draw up to ${drawn}${when}, more than ${!d.rails.length ? "it" : d.ownRails ? `its ${d.sourceLabel}` : d.source} can supply.`
      : `${who} can draw up to ${drawn}${when}, more than ${d.source} can supply.`;
  },
  why(b) {
    // The rails made from this one, whose loads are counted here too.
    const fedText = b.rails.length
      ? `including what ${b.ownRails ? "its " : ""}${joinList(b.rails)} ${b.rails.length > 1 ? "give" : "gives"} out, `
      : "";
    return `${b.source} can supply ${b.budget.estimate ? "about " : "only "}${ma(b.budget.value)} mA, ${fedText}and drawing more ${b.may ? "may" : "can"} make parts reset or damage ${b.board}.`;
  },
  groundOf: (part) => `${part}'s ground`,
  ownSupplyFix: (parts, need, join) =>
    `Power ${whom(parts)} own supply that can give at least ${about(Boolean(need.estimate))}${ma(need.value)} mA, and join its ground to ${join}.`,
  secondPackFix: (parts, pack, join) =>
    `Power ${parts.length > 2 ? `these ${parts.length} parts` : joinList(parts)} from a second ${pack}, and wire the new pack's − to ${join}.`,
  ownPackFix: (parts, pack, join) =>
    `Power ${whom(parts)} own ${pack}, and wire the battery's − to ${join}.`,
};

/** "这 3 个元件" or the parts by name. */
const zhWho = (names: string[]) => (names.length > 2 ? `这 ${names.length} 个元件` : zhs.list(names));

const zh: TooMuchCurrentMessages = {
  feedFix(f) {
    const wire = cn`把${f.feed}${f.ground ? cn`和${f.ground}` : ""}`;
    const to = f.pack ? cn`改接到${f.pack}` : cn`改接到一个至少能提供${zhs.mA(f.total)}的电源`;
    return cn`${wire}${to}；${zhWho(f.parts)}${f.parts.length > 1 ? "都" : ""}通过${f.via}获得电源。`;
  },
  handoverFix: (v, socket) => cn`把一个 ${volts(v)} V 电源插到${socket}。`,
  plugFix: (v, total, socket) =>
    cn`改为把一个至少能提供${zhs.mA(total)}的 ${volts(v)} V 电源插到${socket}。`,
  socketWhat: (part, draw, socket) =>
    cn`${part}通过${socket}最多可能吸取${zhs.mA(draw)}，超过了单个接口能承载的电流。`,
  socketWhy: (kind, limit) => cn`每个${kind}接口最多只能承载${zhs.mA(limit)}。`,
  socketFix: (kind, noun, limit) =>
    cn`改用电流不超过${zhs.mA(limit)}的${kind}${noun ?? "元件"}。`,
  what(d) {
    const { loads } = d;
    if (loads.length > 2) {
      const on = cn`${d.source}${d.rails.length ? cn`和${zhs.list(d.rails)}` : ""}`;
      const than = !d.rails.length ? "它" : d.ownRails ? cn`它的${d.sourceLabel}` : d.source;
      return cn`${on}上的 ${loads.length} 个元件加起来最多可能吸取${zhs.mA(d.total)}，超过了${than}能提供的电流。`;
    }
    const when = loads.length > 1 ? "加起来" : d.stalls ? "堵转时" : "";
    return cn`${zhs.list(loads)}${when}最多可能吸取${zhs.mA(d.total)}，超过了${d.source}能提供的电流。`;
  },
  why(b) {
    const fed = b.rails.length ? cn`（包括${b.ownRails ? "它的" : ""}${zhs.list(b.rails)}输出的电流）` : "";
    return cn`${b.source}${b.budget.estimate ? "大约只能" : "只能"}提供 ${ma(b.budget.value)} mA${fed}，吸取更多电流${b.may ? "可能会" : "会"}让元件复位，或损坏${b.board}。`;
  },
  groundOf: (part) => cn`${part}的 GND（地）`,
  ownSupplyFix: (parts, need, join) =>
    cn`用一个至少能提供${zhs.mA(need)}的单独电源给${zhWho(parts)}供电，并把这个电源的 GND（地）连接到${join}。`,
  secondPackFix: (parts, pack, join) =>
    cn`再用一个${pack}给${zhWho(parts)}供电，并把新电池的 − 连接到${join}。`,
  ownPackFix: (parts, pack, join) =>
    cn`用单独的${pack}给${zhWho(parts)}供电，并把这个电池的 − 连接到${join}。`,
};

export const tooMuchCurrentMessages: Record<Lang, TooMuchCurrentMessages> = { en, zh };
