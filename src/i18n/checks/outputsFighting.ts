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
}

const en: OutputsFightingMessages = {
  what: (outputs) => `${joinList(outputs)} are outputs wired together.`,
  why: "When one drives the wire high and another drives it low, the signal can't be read and the parts may be damaged.",
  moveFix: (moved, free, board) =>
    `Give each output its own board pin: move ${moved} to ${free} on ${board}.`,
  fix: "Give each output its own board pin, so only one part drives each wire.",
};

const zh: OutputsFightingMessages = {
  what: (outputs) => cn`${zhs.list(outputs)}都是输出，却被连在了一起。`,
  why: "当一个把导线拉高、另一个把它拉低时，信号就无法读取，元件也可能损坏。",
  moveFix: (moved, free, board) =>
    cn`让每个输出各用一个主板引脚：把${moved}改接到${zhs.possessive(board, free)}。`,
  fix: "让每个输出各用一个主板引脚，这样每条导线只由一个元件驱动。",
};

export const outputsFightingMessages: Record<Lang, OutputsFightingMessages> = { en, zh };
