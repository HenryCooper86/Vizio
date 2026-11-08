// The tables' own words, per language: the pin table's type cell and its
// name for a cable with no cable type, and the power budget's titles, load
// labels and sentences. English is moved verbatim from
// src/tables/powerBudget.ts, src/tables/powerCopy.ts and src/export/csv.ts;
// Chinese follows GLOSSARY.md. Figures come in as numbers and are formatted
// the same in both languages (2,500 mA).

import type { WireType } from "../tables/pinTable";
import { about, cn, ma } from "./checks/shared";
import { listZh, type Lang } from "./lang";
import { UI } from "./ui";

export interface TablesMessages {
  /** A wire's type in the pin table CSV and the summary: the type itself in English. */
  typeCell(type: WireType): string;
  /** A cable with no cable type between its ports. */
  cable: string;
  /** A board on USB power: "USB (from the computer or a charger): Arduino Uno R3". */
  usbTitle(name: string): string;
  /** A board on a supply the design doesn't show. */
  ownSupplyTitle(name: string): string;
  /** Supplies that share one block. */
  sharedTitle(titles: string[]): string;
  /** A board's own draw: "Arduino Uno R3 itself". */
  itself(name: string): string;
  /** A load reached through another part's output: "TT gear motor via L298N OUT1". */
  via(name: string, part: string, pin: string): string;
  /** 220 → "about 3 h 40 min". */
  runtime(minutes: number): string;
  emptyDesign: string;
  emptyBlock: string;
  shared: string;
  loop: string;
  /** The footnote for "*", also under the parts list. */
  estimateFoot: string;
  canGive(mA: number, estimate: boolean): string;
  /** `pack`: the supply is a battery pack. */
  typicalOver(pack: boolean): string;
  runtimeLine(runtime: string, capacityMah: number, usablePct: number): string;
  overPeak(pack: boolean): string;
  /** The Power tab's mark beside a runtime under half an hour (accessible label). */
  shortRuntimeMark(minutes: number): string;
}

/** 220 → "about 3 h 40 min". */
export function runtimeText(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 5) return "under 5 min";
  if (m < 60) return `about ${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return `about ${h} h${rest ? ` ${rest} min` : ""}`;
}

const USB_TITLE = "USB (from the computer or a charger): ";
const OWN_SUPPLY_TITLE = "Its own power supply (not in this design): ";

const en: TablesMessages = {
  typeCell: (type) => type,
  cable: "Cable",
  usbTitle: (name) => `${USB_TITLE}${name}`,
  ownSupplyTitle: (name) => `${OWN_SUPPLY_TITLE}${name}`,
  sharedTitle: (titles) => titles.join(" and "),
  itself: (name) => `${name} itself`,
  via: (name, part, pin) => `${name} via ${part} ${pin}`,
  runtime: runtimeText,
  emptyDesign: "Add a battery or power supply to see the power budget.",
  emptyBlock: "Nothing is drawing from this supply yet.",
  shared: "Shared, can't tell how they split.",
  loop: "Part of this supply's load couldn't be followed (a loop in the wiring).",
  estimateFoot: "* estimate",
  canGive: (mA, estimate) => `Can give ${about(estimate)}${ma(mA)} mA.`,
  typicalOver: (pack) => `Even at typical draw this needs more than the ${pack ? "pack" : "supply"} gives.`,
  runtimeLine: (runtime, capacityMah, usablePct) =>
    `Runs ${runtime} at typical draw (${ma(capacityMah)} mAh, ${usablePct}% usable).`,
  shortRuntimeMark: (minutes) => `Runs out in under ${minutes} minutes`,
  overPeak: (pack) =>
    `If everything starts or stalls at once, this can need more than the ${pack ? "pack" : "supply"} gives, which can reset the board.`,
};

// The wire type words are the pin table's own (one source for both).
const TYPES_ZH: Record<WireType, string> = UI.zh.pinTable.typeWord;
const supplyZh = (pack: boolean) => (pack ? "电池组" : "电源");

const zh: TablesMessages = {
  // Anything that isn't a wire type stays as it is, as in English.
  typeCell: (type) => TYPES_ZH[type] ?? type,
  cable: "线缆",
  usbTitle: (name) => cn`USB（来自电脑或充电器）：${name}`,
  ownSupplyTitle: (name) => cn`独立电源（不在本设计中）：${name}`,
  sharedTitle: (titles) => listZh(titles),
  itself: (name) => cn`${name}本身`,
  via: (name, part, pin) => cn`${name}，经由${part}的${pin}`,
  runtime(minutes) {
    const m = Math.round(minutes);
    if (m < 5) return "不到 5 分钟";
    if (m < 60) return `约 ${m} 分钟`;
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return `约 ${h} 小时${rest ? ` ${rest} 分钟` : ""}`;
  },
  emptyDesign: "添加电池或电源后，就能看到电源预算。",
  emptyBlock: "还没有元件从这个电源取电。",
  shared: "由多个电源共同供电，无法判断它们各自分担多少。",
  loop: "这个电源的部分负载无法追踪（接线中有环路）。",
  estimateFoot: "* 估算",
  canGive: (mA, estimate) => cn`可提供${estimate ? "约 " : ""}${ma(mA)} mA。`,
  typicalOver: (pack) => `即使按典型电流计算，所需电流也超过了${supplyZh(pack)}能提供的电流。`,
  runtimeLine: (runtime, capacityMah, usablePct) =>
    cn`按典型电流可运行${runtime}（${ma(capacityMah)} mAh，可用 ${usablePct}%）。`,
  shortRuntimeMark: (minutes) => `不到 ${minutes} 分钟就会耗尽`,
  overPeak: (pack) => `如果所有元件同时启动或堵转，所需电流可能超过${supplyZh(pack)}能提供的电流，这可能导致主板复位。`,
};

export const tablesMessages: Record<Lang, TablesMessages> = { en, zh };
