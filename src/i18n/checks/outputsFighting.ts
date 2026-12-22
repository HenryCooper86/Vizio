// Rule 6's words (two part outputs wired together), per language. English
// is moved verbatim from src/checks/rules/outputsFighting.ts.

import type { Lang } from "../lang";
import { cn, joinList, sharedMessages } from "./shared";

const zhs = sharedMessages.zh;

export interface OutputsFightingMessages {
  /** The outputs on the one net. */
  what(outputs: string[]): string;
  why: string;
  /** Move the last output to a free pin on a board. */
  moveFix(moved: string, free: string, board: string): string;
  /** No board has a free pin to suggest. */
  fix: string;
  /** Two or more I²C parts that answer at one address on one bus (R218). */
  address: {
    what(parts: string[], address: string): string;
    why: string;
    /** Hold a part's address pin at a supply or ground; `to` is that pin's name. */
    pinFix(pin: string, to: string, address: string): string;
    /** The address pin is held at the clashing level: free it. */
    unpinFix(pin: string, address: string): string;
    /** Solder jumpers; `option` is the setting's own words for the address ("0x41 (A0 bridged)"). */
    jumperFix(part: string, option: string): string;
    /** The address the unit was built with. */
    unitFix(part: string, option: string): string;
    /** Parts whose address only code can move, held off the bus one at a time. */
    holdFix(pin: string): string;
    /** The board's other I²C pins. */
    busFix(part: string, sda: string, scl: string, board: string): string;
    fix(part: string): string;
  };
  /** Two or more SPI parts (or a screen and its own card socket) picked by one chip select wire (R221). */
  select: {
    /** `to`: the board pin they share. */
    what(pins: string[], to: string): string;
    groundWhat(pins: string[]): string;
    why: string;
    /** One part held at ground on a bus it shares (R222). */
    heldWhat(pin: string, others: string[]): string;
    heldWhy: string;
    /** A board pin for each moved chip select, in order; `shifter` when its signal must go through one. */
    fix(moved: string[], free: string[], board: string, shifter?: string): string;
    /** Too few free pins on the board. */
    fullFix(moved: string[], board: string): string;
  };
}

const en: OutputsFightingMessages = {
  what: (outputs) => `${joinList(outputs)} are outputs wired together.`,
  why: "When one drives the wire high and another drives it low, the signal can't be read and the parts may be damaged.",
  moveFix: (moved, free, board) =>
    `Give each output its own board pin: move ${moved} to ${free} on ${board}.`,
  fix: "Give each output its own board pin, so only one part drives each wire.",
  address: {
    what: (parts, address) => `${joinList(parts)} share an I²C bus and ${parts.length > 2 ? "all" : "both"} answer at address ${address}.`,
    why: "A board calls an I²C part by its address. Parts with the same one answer together, so readings come out wrong and displays copy each other.",
    pinFix: (pin, to, address) => `Wire ${pin} to ${to}: that moves it to address ${address}.`,
    unpinFix: (pin, address) => `Take the wire off ${pin}: that moves it back to address ${address}.`,
    jumperFix: (part, option) => `Solder the address jumpers on ${part} for ${option}, then choose that address on its card.`,
    unitFix: (part, option) => `Use a display that answers at ${option} for ${part}, and choose that address on its card.`,
    holdFix: (pin) => `Wire ${pin} to a board pin of its own. Your code then wakes these parts one at a time and gives each a new address.`,
    busFix: (part, sda, scl, board) => `Move ${part} to another I²C bus on ${board}: SDA to ${sda} and SCL to ${scl}.`,
    fix: (part) => `Keep one of them on this bus. Swap ${part} for a part with another address, or give it a board of its own.`,
  },
  select: {
    what: (pins, to) => `${joinList(pins)} share one chip select pin, ${to}.`,
    groundWhat: (pins) => `${joinList(pins)} are ${pins.length > 2 ? "all" : "both"} wired to GND, so they are always selected.`,
    why: "Parts on one SPI bus take turns: each listens only while its own chip select picks it. Picked together, screens show the same thing and answers collide.",
    heldWhat: (pin, others) => `${pin} is wired to GND, so it is always selected, on an SPI bus shared with ${joinList(others)}.`,
    heldWhy: "It takes in everything the board sends to the others, so a screen can fill with garbage, and it may answer when another part is asked.",
    fix: (moved, free, board, shifter) =>
      `Move ${joinList(moved)} to ${joinList(free)} on ${board}${shifter ? `, through ${moved.length > 1 ? "free channels" : "a free channel"} of ${shifter}` : ""}, and use ${free.length > 1 ? "those pins" : "that pin"} in your code.`,
    fullFix: (moved, board) => `Give ${joinList(moved)} a board pin of ${moved.length > 1 ? "their" : "its"} own. ${board} has too few pins free, so free one up first.`,
  },
};

const zh: OutputsFightingMessages = {
  what: (outputs) => cn`${zhs.list(outputs)}都是输出，却被连在了一起。`,
  why: "当一个把导线拉高、另一个把它拉低时，信号就无法读取，元件也可能损坏。",
  moveFix: (moved, free, board) =>
    cn`让每个输出各用一个主板引脚：把${moved}改接到${zhs.possessive(board, free)}。`,
  fix: "让每个输出各用一个主板引脚，这样每条导线只由一个元件驱动。",
  address: {
    what: (parts, address) => cn`${zhs.list(parts)}在同一条 I²C 总线上，而且地址都是 ${address}。`,
    why: "主板靠地址来呼叫 I²C 元件。地址相同的元件会同时应答，读数就会出错，显示屏会显示一样的内容。",
    pinFix: (pin, to, address) => cn`把${pin}接到${to}：这样它的地址就变为 ${address}。`,
    unpinFix: (pin, address) => cn`拆掉${pin}上的导线：这样它的地址就变回 ${address}。`,
    jumperFix: (part, option) => cn`把${part}的地址跳线焊成 ${option}，然后在它的卡片上选择这个地址。`,
    unitFix: (part, option) => cn`把${part}换成地址为 ${option} 的显示屏，并在它的卡片上选择这个地址。`,
    holdFix: (pin) => cn`把${pin}单独接到一个主板引脚。这样代码就能逐个唤醒这些元件，并给每个分配新地址。`,
    busFix: (part, sda, scl, board) => cn`把${part}移到${board}的另一条 I²C 总线：SDA 接 ${sda}，SCL 接 ${scl}。`,
    fix: (part) => cn`这条总线上只保留其中一个。把${part}换成地址不同的元件，或者让它单独用一块主板。`,
  },
  select: {
    what: (pins, to) => cn`${zhs.list(pins)}共用同一个片选引脚：${to}。`,
    groundWhat: (pins) => cn`${zhs.list(pins)}都接在 GND 上，所以它们始终处于选中状态。`,
    why: "同一条 SPI 总线上的元件轮流通信：每个元件只在自己的片选选中它时才接收数据。同时选中时，显示屏会显示一样的内容，应答也会互相冲突。",
    heldWhat: (pin, others) => cn`${pin}接在 GND 上，所以始终处于选中状态，而它和${zhs.list(others)}共用一条 SPI 总线。`,
    heldWhy: "主板发给其他元件的数据它也会全部接收，所以显示屏可能出现乱码，主板询问其他元件时它也可能抢着应答。",
    fix: (moved, free, board, shifter) =>
      cn`把${zhs.list(moved)}${moved.length > 1 ? "分别" : ""}改接到${board}的${zhs.list(free)}${shifter ? cn`（经过${shifter}的空闲通道）` : ""}，并在代码中使用${free.length > 1 ? "这些引脚" : "这个引脚"}。`,
    fullFix: (moved, board) => cn`让${zhs.list(moved)}${moved.length > 1 ? "各用" : "单独用"}一个主板引脚。${board}的空闲引脚不够，请先腾出引脚。`,
  },
};

export const outputsFightingMessages: Record<Lang, OutputsFightingMessages> = { en, zh };
