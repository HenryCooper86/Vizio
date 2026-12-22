// Rule 7's words (a part still missing pins, power or a cable), per
// language. English is moved verbatim from src/checks/rules/unfinished.ts.
// The rule picks every branch; these only say it. Port labels, setting
// labels, tie names and a pin's own to-do arrive already in the language.

import type { Lang } from "../lang";
import { article, catalogLabel, cn, joinList, range, sharedMessages, volts, type Amount } from "./shared";

const zhs = sharedMessages.zh;

/** The undriven inputs as a subject: named, or counted when `compact`. */
const channelSubject = (targets: string[], n: number, compact: boolean) =>
  compact ? `${n} inputs` : joinList(targets);
const channelSubjectZh = (targets: string[], n: number, compact: boolean) =>
  compact ? cn`${n} 个输入引脚` : zhs.list(targets);

/** The fix's groups of missing pins, in listing order, by what they connect to. */
export type WireGroup = "feed" | "out" | "ground" | "signal" | "motorIn" | "motorOut";

/** A feed pin and the supply range it takes. */
export type FeedRange = { label: string; min?: Amount; max?: Amount };

export interface UnfinishedMessages {
  // A required port with no cable.
  portWhat(part: string, port: string): string;
  portWhy(part: string, port: string): string;
  /** "Plug PoE into an RDK X5's PoE header." */
  portMadeFor(port: string, board: string, socket: string): string;
  /** "Plug Camera connector into a Raspberry Pi 5, an RDK X5 or an RDK X3 Module." */
  portInto(port: string, parts: string[]): string;
  /** A side that gives power: "Plug a Raspberry Pi Camera Module 3 into 15PIN." */
  intoPort(port: string, parts: string[]): string;
  /** Nothing in the catalog fits: the socket type. */
  portType(port: string, socket: string): string;

  // Missing pins, or no power.
  noPower(part: string): string;
  noPowerNeeds(part: string, labels: string[]): string;
  needs(part: string, labels: string[]): string;
  pinsWhy(part: string, many: boolean): string;
  powerWhy(part: string): string;
  /** A supply with its + wired and its − not. */
  minusWhy(supply: string): string;
  /** `ground` is the ground it belongs with: "Arduino Uno R3's GND". */
  minusFix(minus: string, ground: string): string;
  /** What it feeds has no ground pin (a bare motor). */
  minusFixLoad(minus: string): string;

  // A shifter channel that drives nothing. `targets` are the undriven inputs
  // on it, each "Part's PIN" (a part's pins already joined); `labels` are the
  // bare pin labels. `compact` counts the inputs instead of naming them, for
  // when the named text would pass 160 characters.
  /** "Nothing drives A4988's STEP: it's on the shifter's LV1, and HV1 has nothing wired to it." */
  channelWhat(targets: string[], n: number, shifter: string, near: string, far: string, farWired: boolean, compact: boolean): string;
  channelWhy(labels: string[], compact: boolean): string;
  /** `rail` is the far side's rail, "HV" or "LV". */
  channelFix(far: string, rail: string, labels: string[], compact: boolean): string;
  /** Undriven inputs on both sides of one channel (`lv`, `hv`: its two pins). */
  channelBothWhat(targets: string[], n: number, shifter: string, lv: string, hv: string, compact: boolean): string;
  channelBothFix(lv: string, hv: string): string;

  // The wiring fix: one step per group, then the pins' own to-dos.
  step(group: WireGroup, labels: string[]): string;
  /** Pins of no group. */
  restStep(labels: string[]): string;
  wiring(steps: string[], own: string[]): string;
  /** The missing pins named in a pin's own to-do ("{pins}"). */
  pinsSlot(labels: string[]): string;

  // The power fix.
  /** "Power X first, since VCC gets its power from it." */
  powerFirst(part: string, label: string): string;
  /** "Connect X's 24PIN first, since Camera connector gets its power through it." */
  connectFirst(part: string, port: string, label: string): string;
  /** A supply made for the part, into its socket. */
  plugMade(supply: string, port: string): string;
  /** A supply with the barrel jack's plug. */
  plugBarrel(v: number, plug: string, port: string): string;
  /** A supply of the socket's type (its port type label), with a catalog example. */
  plugGeneric(socket: string, supply: string, port: string): string;
  /** The part's "powered by" setting; `inSettings` adds where it is. */
  turnOn(setting: string, inSettings: boolean): string;
  /** A wire from a supply already on the diagram. */
  wireFrom(source: string, to: string): string;
  wireBattery(labels: string[]): string;
  /** No catalog battery or regulator can meet the draw: the range each feed takes. */
  wireSupplies(feeds: FeedRange[]): string;
  /** The wire may also come from a board pin that has power. */
  orBoardPin(wire: string): string;
  /** The ways to power the part, as one sentence. */
  ways(ways: string[]): string;

  // A part powered only through its ports.
  plugSupply(ports: string[]): string;
  plugIntoBoard(ports: string[], sockets: string[]): string;
  plugIntoParts(ports: string[], parts: string[]): string;
  /** Catalog parts with a socket that fits, and the free socket of a powered part like this one. */
  plugIntoAny(ports: string[], others: string[], own: string[]): string;
}

// The fix's wording by group, for one pin and for several.
const GROUP_EN: Record<WireGroup, { one: string; many?: string }> = {
  feed: { one: "to a power source" },
  out: { one: "to the parts it powers", many: "to the parts they power" },
  ground: { one: "to a GND pin", many: "to GND pins" },
  signal: { one: "to a board pin", many: "to board pins" },
  motorIn: { one: "to a motor driver's output", many: "to a motor driver's outputs" },
  motorOut: { one: "to a motor" },
};

const en: UnfinishedMessages = {
  portWhat: (part, port) => `${part} ${port} isn't connected yet.`,
  portWhy: (part, port) => `${part} won't work until a cable is plugged into ${port}.`,
  portMadeFor: (port, board, socket) => `Plug ${port} into ${article(board)}'s ${socket}.`,
  portInto: (port, parts) => `Plug ${port} into ${joinList(parts.map(article), "or")}.`,
  intoPort: (port, parts) => `Plug ${joinList(parts.map(article), "or")} into ${port}.`,
  portType: (port, socket) => `Plug ${port} into a ${socket}.`,

  noPower: (part) => `${part} has no power.`,
  noPowerNeeds: (part, labels) => `${part} has no power and still needs: ${labels.join(", ")}.`,
  needs: (part, labels) => `${part} still needs: ${labels.join(", ")}.`,
  channelWhat: (targets, n, shifter, near, far, farWired, compact) =>
    `Nothing drives ${channelSubject(targets, n, compact)}: it's on ${catalogLabel(shifter, near)}, and ${
      farWired ? `nothing on ${far} sends a signal` : `${far} has nothing wired to it`
    }.`,
  channelWhy: (labels, compact) =>
    compact || labels.length > 2
      ? "A shifter channel only passes a signal through, so these inputs get no signal until a board pin is wired to the other side."
      : `A shifter channel only passes a signal through, so ${joinList(labels)} ${labels.length > 1 ? "get" : "gets"} no signal until a board pin is wired to the other side.`,
  channelFix: (far, rail, labels, compact) =>
    `Wire ${far} to the board pin that sends ${
      labels.length === 1 && !compact ? `${labels[0]}'s` : "the"
    } signal, with ${rail} on that board's level.`,
  channelBothWhat: (targets, n, shifter, lv, hv, compact) =>
    `Nothing drives ${channelSubject(targets, n, compact)}: they sit on ${catalogLabel(shifter, `${lv} and ${hv}`)}, and nothing sends a signal into either.`,
  channelBothFix: (lv, hv) =>
    `Wire a board pin that sends the signal to ${lv} or ${hv}, with that side's rail on the board's level.`,
  pinsWhy: (part, many) =>
    `${part} won't work until ${many ? "these pins are" : "this pin is"} connected.`,
  powerWhy: (part) => `${part} won't run until it gets power.`,
  minusWhy: (supply) => `Current has to flow back to ${supply}, so nothing it powers will run without this wire.`,
  minusFix: (minus, ground) => `Wire ${minus} to ${ground}.`,
  minusFixLoad: (minus) => `Wire ${minus} to the other side of what it powers.`,

  step(group, labels) {
    const g = GROUP_EN[group];
    return `${joinList(labels)} ${labels.length > 1 ? (g.many ?? g.one) : g.one}`;
  },
  restStep: (labels) => joinList(labels),
  wiring: (steps, own) =>
    [...(steps.length ? [`Wire ${joinList(steps)}.`] : []), ...own].join(" "),
  pinsSlot: (labels) => joinList(labels),

  powerFirst: (part, label) => `Power ${part} first, since ${label} gets its power from it.`,
  connectFirst: (part, port, label) =>
    `Connect ${part}'s ${port} first, since ${label} gets its power through it.`,
  plugMade: (supply, port) => `plug ${article(supply)} into its ${port}`,
  plugBarrel: (v, plug, port) => `plug a ${volts(v)} V supply with a ${plug} plug into its ${port}`,
  // Every port type's label takes "a"; "USB-C port" reads "USB-C".
  plugGeneric: (socket, supply, port) =>
    `plug a ${socket.replace(/ port$/, "")} power supply such as the ${supply} into its ${port}`,
  turnOn: (setting, inSettings) => `turn on “${setting}”${inSettings ? " in its settings" : ""}`,
  wireFrom: (source, to) => `wire ${source} to ${to}`,
  wireBattery: (labels) => `wire ${joinList(labels, "or")} to a battery or regulator`,
  wireSupplies: (feeds) =>
    `wire ${joinList(
      feeds.map((f) => `${f.label} to a supply of ${range(f.min, f.max)}`),
      "or",
    )}`,
  orBoardPin: (wire) => `${wire}, or to a board pin that has power`,
  ways(ways) {
    const text =
      ways.length > 1
        ? `${ways.slice(0, -1).join(", ")}, or ${ways[ways.length - 1]}.`
        : `${ways[0]}.`;
    return text[0].toUpperCase() + text.slice(1);
  },

  plugSupply: (ports) => `Plug a power supply into ${joinList(ports, "or")}.`,
  plugIntoBoard: (ports, sockets) =>
    `Plug ${joinList(ports, "or")} into a board's ${joinList(sockets, "or")}.`,
  plugIntoParts: (ports, parts) =>
    `Plug ${joinList(ports, "or")} into ${joinList(parts.map(article), "or")}.`,
  plugIntoAny(ports, others, own) {
    const into = [
      ...others.map(article),
      ...own.map((d) => `the free socket of ${article(d)} that has power`),
    ];
    return `Plug ${joinList(ports, "or")} ${into.map((x) => `into ${x}`).join(", or ")}.`;
  },
};

// What each group connects to, in Chinese (one word for one pin or several).
const GROUP_ZH: Record<WireGroup, { one: string; many?: string }> = {
  feed: { one: "电源" },
  out: { one: "它要供电的元件", many: "它们要供电的元件" },
  ground: { one: "GND 引脚" },
  signal: { one: "主板引脚" },
  motorIn: { one: "电机驱动板的输出端" },
  motorOut: { one: "电机" },
};

const zhOr = (items: string[]) => zhs.list(items, "or");

const zh: UnfinishedMessages = {
  portWhat: (part, port) => cn`${zhs.possessive(part, port)}还没有连接。`,
  portWhy: (part, port) => cn`${part}要在${port}插上线缆后才能工作。`,
  portMadeFor: (port, board, socket) => cn`把${port}插到${zhs.possessive(board, socket)}上。`,
  portInto: (port, parts) => cn`把${port}插到${zhOr(parts)}上。`,
  intoPort: (port, parts) => cn`把${zhOr(parts)}插到${port}上。`,
  portType: (port, socket) => cn`把${port}插到${socket}上。`,

  noPower: (part) => cn`${part}还没有供电。`,
  noPowerNeeds: (part, labels) => cn`${part}还没有供电，并且还需要连接：${labels.join("、")}。`,
  needs: (part, labels) => cn`${part}还需要连接：${labels.join("、")}。`,
  channelWhat: (targets, n, shifter, near, far, farWired, compact) =>
    cn`没有东西驱动${channelSubjectZh(targets, n, compact)}：它接在${zhs.possessive(shifter, near)}上，${
      farWired ? cn`${far}上也没有信号发出` : cn`${far}还没有接线`
    }。`,
  channelWhy: (labels, compact) =>
    compact || labels.length > 2
      ? "电平转换通道只负责传递信号，所以要等另一侧接上主板引脚后，这些输入才有信号。"
      : cn`电平转换通道只负责传递信号，所以要等另一侧接上主板引脚后，${zhs.list(labels)}才有信号。`,
  channelFix: (far, rail, labels, compact) =>
    cn`把${far}接到发出${compact ? "" : zhs.list(labels)}信号的主板引脚，并让${rail}接该主板的电平。`,
  channelBothWhat: (targets, n, shifter, lv, hv, compact) =>
    cn`没有东西驱动${channelSubjectZh(targets, n, compact)}：它们接在${zhs.possessive(shifter, zhs.list([lv, hv]))}上，两侧都没有信号发出。`,
  channelBothFix: (lv, hv) =>
    cn`把发出信号的主板引脚接到${lv}或${hv}，并让该侧的电源接该主板的电平。`,
  pinsWhy: (part, many) => cn`${part}要等${many ? "这些引脚" : "这个引脚"}连接好后才能工作。`,
  powerWhy: (part) => cn`${part}要通电后才能运行。`,
  minusWhy: (supply) => cn`电流必须流回${supply}，没有这条导线，它供电的元件都无法工作。`,
  minusFix: (minus, ground) => cn`把 ${minus} 连接到${ground}。`,
  minusFixLoad: (minus) => cn`把 ${minus} 连接到用电元件的另一端。`,

  step(group, labels) {
    const g = GROUP_ZH[group];
    return cn`把${zhs.list(labels)}连接到${labels.length > 1 ? (g.many ?? g.one) : g.one}`;
  },
  restStep: (labels) => cn`连接${zhs.list(labels)}`,
  wiring: (steps, own) => [...(steps.length ? [`${steps.join("，")}。`] : []), ...own].join(""),
  pinsSlot: (labels) => zhs.list(labels),

  powerFirst: (part, label) => cn`先给${part}供电，因为${label}从它取电。`,
  connectFirst: (part, port, label) =>
    cn`先连接${zhs.possessive(part, port)}，因为${label}通过它取电。`,
  plugMade: (supply, port) => cn`把${supply}插到它的${port}上`,
  plugBarrel: (v, plug, port) => cn`把带${plug}插头的 ${volts(v)} V 电源插到它的${port}上`,
  // "USB-C 接口" reads "USB-C".
  plugGeneric: (socket, supply, port) =>
    cn`把${socket.replace(/\s*接口$/, "")}电源（例如${supply}）插到它的${port}上`,
  turnOn: (setting, inSettings) => `${inSettings ? "在它的设置中" : ""}打开“${setting}”`,
  wireFrom: (source, to) => cn`把${source}连接到${to}`,
  wireBattery: (labels) => cn`把${zhOr(labels)}连接到电池或稳压器`,
  wireSupplies: (feeds) =>
    feeds.map((f) => cn`把${f.label}连接到${zhs.range(f.min, f.max)}的电源`).join("，或"),
  orBoardPin: (wire) => `${wire}，或连接到有电的主板引脚`,
  ways: (ways) =>
    ways.length > 1 ? `${ways.slice(0, -1).join("，")}，或者${ways[ways.length - 1]}。` : `${ways[0]}。`,

  plugSupply: (ports) => cn`把电源插到${zhOr(ports)}上。`,
  plugIntoBoard: (ports, sockets) => cn`把${zhOr(ports)}插到主板的${zhOr(sockets)}上。`,
  plugIntoParts: (ports, parts) => cn`把${zhOr(ports)}插到${zhOr(parts)}上。`,
  plugIntoAny(ports, others, own) {
    const into = [...others, ...own.map((d) => cn`一个有电的${d}的空闲接口`)];
    return cn`把${zhOr(ports)}${into.map((x) => cn`插到${x}上`).join("，或")}。`;
  },
};

export const unfinishedMessages: Record<Lang, UnfinishedMessages> = { en, zh };
