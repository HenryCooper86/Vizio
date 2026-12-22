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
};

export const outputsFightingMessages: Record<Lang, OutputsFightingMessages> = { en, zh };
