// Rule 5's words (two parts share a signal wire but no ground), per
// language. English is moved verbatim from src/checks/rules/missingGround.ts.

import type { Lang } from "../lang";
import { cn } from "./shared";

export interface MissingGroundMessages {
  what(a: string, b: string): string;
  why: string;
  fix(a: string, b: string): string;
}

const en: MissingGroundMessages = {
  what: (a, b) => `${a} and ${b} share a signal wire but no ground.`,
  why: "A signal is measured against ground, so without a shared ground the parts can't read each other and may act at random.",
  fix: (a, b) => `Connect a GND pin on ${a} to a GND pin on ${b}.`,
};

const zh: MissingGroundMessages = {
  what: (a, b) => cn`${a}和${b}之间有信号导线，却没有共用的 GND（地）。`,
  why: "信号是相对 GND（地）来测量的，没有共用的 GND，这些元件就无法正确读取彼此的信号，还可能出现随机动作。",
  fix: (a, b) => cn`把${a}上的一个 GND 引脚连接到${b}上的一个 GND 引脚。`,
};

export const missingGroundMessages: Record<Lang, MissingGroundMessages> = { en, zh };
