// Rule 9's words (a cable between ports that don't fit, two power inputs, an
// accessory on a board it isn't made for), per language. English is moved
// verbatim from src/checks/rules/plugFit.ts. Port labels arrive already in
// the language; port type labels ("USB-C port") stay as printed in both.

import type { Lang } from "../lang";
import { cn, joinList, sharedMessages } from "./shared";

const zhs = sharedMessages.zh;

/** What to pick instead of an accessory made for other boards. */
export type AccessoryKind = "adapter" | "camera" | "accessory";

export interface PlugFitMessages {
  /** A cable's end: a placed part and its port ("Raspberry Pi 5 USB-C power"). */
  end(part: string, port: string): string;
  doesntFitWhat(a: string, b: string): string;
  /** Both ends are sockets of one type. */
  sameTypeWhy(type: string): string;
  /** The ends are two types no cable joins. */
  typesWhy(a: string, b: string): string;
  /** "Plug it into a 24-pin CSI camera connector instead, like RDK X3 Module's CAM1." */
  plugInstead(type: string, like?: string): string;
  /** The example when the port's label only repeats its type. */
  oneOn(name: string): string;
  /** A socket that takes power: a power supply into it instead. */
  supplyInstead(supply: string, port: string): string;
  /** "Put the RDK X3 Camera Adapter between them"; `the` when it goes by its catalog name. */
  bridge(name: string, the: boolean): string;
  /** Every placed bridge is in use. */
  bridgeAnother(name: string): string;

  // Two power inputs.
  bothWhat(a: string, b: string): string;
  bothWhy: string;
  bothFix(supply?: string): string;

  // An accessory on a board it isn't made for.
  notMadeWhat(acc: string, board: string): string;
  notMadeWhy(boards: string[]): string;
  notMadeFix(first: string, instead: string): string;
  /** The accessory is a go-between: plug its other part straight into the board. */
  straightInto(part: string, socket: string): string;
  pickMade(kind: AccessoryKind, board: string): string;

  // Two video sockets that both send (`out`) or both take a picture (R201).
  sameWayWhat(a: string, b: string, out: boolean): string;
  sameWayWhy(out: boolean): string;
  /** `to`: a catalog socket that goes the other way, "DisplayModule …'s Micro-HDMI in". */
  sameWayFix(out: boolean, to?: string): string;
}

/** "FAKRA connectors (C-code, blue)": the plural of a port type's label. */
const plural = (label: string) => label.replace(/\b(port|connector|header|jack)\b/, "$1s");

const KIND_EN: Record<AccessoryKind, string> = {
  adapter: "an adapter",
  camera: "a camera",
  accessory: "an accessory",
};

const en: PlugFitMessages = {
  end: (part, port) => `${part} ${port}`,
  doesntFitWhat: (a, b) => `${a} and ${b} don't take the same plug.`,
  sameTypeWhy: (type) => `No cable joins two ${plural(type)}.`,
  typesWhy: (a, b) => `A ${a} can't connect to a ${b}.`,
  plugInstead: (type, like) =>
    like ? `Plug it into a ${type} instead, like ${like}.` : `Plug it into a ${type} instead.`,
  oneOn: (name) => `the one on the ${name}`,
  supplyInstead: (supply, port) =>
    `Plug a power supply, such as the ${supply}, into ${port} instead.`,
  bridge: (name, the) => `Put ${the ? "the " : ""}${name} between them.`,
  bridgeAnother: (name) => `Put another ${name} between them.`,

  bothWhat: (a, b) => `${a} and ${b} are both power inputs.`,
  bothWhy:
    "Neither one supplies power, so connecting them powers nothing and may let one board back-feed the other.",
  bothFix: (supply) =>
    supply
      ? `Plug a power supply, such as the ${supply}, into one of them instead.`
      : "Plug a power supply into one of them instead.",

  notMadeWhat: (acc, board) => `${acc} isn't made for ${board}.`,
  notMadeWhy: (boards) => `Its maker's documents list it for ${joinList(boards)} only.`,
  notMadeFix: (first, instead) => `Use it with ${first}, or ${instead}.`,
  straightInto: (part, socket) => `plug ${part} straight into ${socket}`,
  pickMade: (kind, board) => `pick ${KIND_EN[kind]} made for ${board}`,

  sameWayWhat: (a, b, out) => (out ? `${a} and ${b} both send a picture.` : `${a} and ${b} both take a picture.`),
  sameWayWhy: (out) =>
    out
      ? "An HDMI port on a board is an output: a cable between two of them shows nothing on either."
      : "A display's HDMI input only takes a picture: a cable between two of them shows nothing on either.",
  sameWayFix: (out, to) =>
    out
      ? to
        ? `Plug one end into a display's HDMI input instead, such as ${to}.`
        : "Plug one end into a display's HDMI input instead."
      : to
        ? `Plug one end into a board's HDMI port instead, such as ${to}.`
        : "Plug one end into a board's HDMI port instead.",
};

const KIND_ZH: Record<AccessoryKind, string> = {
  adapter: "转接板",
  camera: "摄像头",
  accessory: "配件",
};

const zh: PlugFitMessages = {
  end: (part, port) => zhs.possessive(part, port),
  doesntFitWhat: (a, b) => cn`${a}和${b}用的不是同一种插头。`,
  sameTypeWhy: (type) => cn`没有线缆能把两个${type}连在一起。`,
  typesWhy: (a, b) => cn`${a}无法连接到${b}。`,
  plugInstead: (type, like) => (like ? cn`把它改插到${type}上，例如${like}。` : cn`把它改插到${type}上。`),
  oneOn: (name) => cn`${name}上的那个`,
  supplyInstead: (supply, port) => cn`改为把电源（例如${supply}）插到${port}上。`,
  bridge: (name) => cn`在它们之间接上${name}。`,
  bridgeAnother: (name) => cn`在它们之间再接一个${name}。`,

  bothWhat: (a, b) => cn`${a}和${b}都是电源输入。`,
  bothWhy: "两者都不提供电源，所以把它们连起来不会给任何元件供电，还可能让一块主板向另一块反向供电。",
  bothFix: (supply) =>
    supply ? cn`改为把电源（例如${supply}）插到其中一个上。` : "改为把电源插到其中一个上。",

  notMadeWhat: (acc, board) => cn`${acc}不是为${board}设计的。`,
  notMadeWhy: (boards) => cn`厂家文档只说明它适用于${zhs.list(boards)}。`,
  notMadeFix: (first, instead) => cn`把它用在${first}上，或者${instead}。`,
  straightInto: (part, socket) => cn`把${part}直接插到${socket}上`,
  pickMade: (kind, board) => cn`选一个为${board}设计的${KIND_ZH[kind]}`,

  sameWayWhat: (a, b, out) => (out ? cn`${a}和${b}都在输出画面。` : cn`${a}和${b}都在接收画面。`),
  sameWayWhy: (out) =>
    out
      ? "主板上的 HDMI 接口是输出口：把两个输出口连起来，哪一边都不会显示画面。"
      : "显示屏的 HDMI 输入口只接收画面：把两个输入口连起来，哪一边都不会显示画面。",
  sameWayFix: (out, to) =>
    out
      ? to
        ? cn`改为把其中一端插到显示屏的 HDMI 输入口上，例如${to}。`
        : "改为把其中一端插到显示屏的 HDMI 输入口上。"
      : to
        ? cn`改为把其中一端插到主板的 HDMI 接口上，例如${to}。`
        : "改为把其中一端插到主板的 HDMI 接口上。",
};

export const plugFitMessages: Record<Lang, PlugFitMessages> = { en, zh };

