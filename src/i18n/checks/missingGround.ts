// Rule 5's words (two parts share a signal wire but no ground), per
// language. English is moved verbatim from src/checks/rules/missingGround.ts.

import type { Lang } from "../lang";
import { cn } from "./shared";

export interface MissingGroundMessages {
  what(a: string, b: string): string;
  why: string;
  fix(a: string, b: string): string;
  /** `fed` takes power from `supply`, and no ground joins them. */
  powerWhat(fed: string, supply: string): string;
  powerWhy(fed: string): string;
  /** Both grounds by name: "2S LiPo battery's −", "Arduino Uno R3's GND". */
  powerFix(supplyGround: string, fedGround: string): string;
}

const en: MissingGroundMessages = {
  what: (a, b) => `${a} and ${b} share a signal wire but no ground.`,
  why: "A signal is measured against ground, so without a shared ground the parts can't read each other and may act at random.",
  fix: (a, b) => `Connect a GND pin on ${a} to a GND pin on ${b}.`,
  powerWhat: (fed, supply) => `${fed} takes power from ${supply}, but they share no ground.`,
  powerWhy: (fed) => `Current has to flow back to the supply through ground, so ${fed} won't run without that wire.`,
  powerFix: (supplyGround, fedGround) => `Connect ${supplyGround} to ${fedGround}.`,
};

const zh: MissingGroundMessages = {
  what: (a, b) => cn`${a}和${b}之间有信号导线，却没有共用的 GND（地）。`,
  why: "信号是相对 GND（地）来测量的，没有共用的 GND，这些元件就无法正确读取彼此的信号，还可能出现随机动作。",
  fix: (a, b) => cn`把${a}上的一个 GND 引脚连接到${b}上的一个 GND 引脚。`,
  powerWhat: (fed, supply) => cn`${fed}由${supply}供电，两者却没有共用的 GND（地）。`,
  powerWhy: (fed) => cn`电流必须经过 GND（地）流回电源，没有这条导线，${fed}无法工作。`,
  powerFix: (supplyGround, fedGround) => cn`把${supplyGround}连接到${fedGround}。`,
};

export const missingGroundMessages: Record<Lang, MissingGroundMessages> = { en, zh };
