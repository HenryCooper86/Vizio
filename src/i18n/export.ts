// The exports' own words, per language: the CSV files' headers and cells,
// and the printable summary's and diagram's words that the on-screen panels
// don't already have (those come from ui.ts). English is moved verbatim from
// src/export/csv.ts, summary.ts and diagramSvg.ts; Chinese follows
// GLOSSARY.md. File names stay English.

import type { Lang } from "./lang";

export interface ExportMessages {
  // Parts list CSV. `currency` is the currency's name ("USD", "¥ RMB").
  csvPart: string;
  csvQty: string;
  csvUnit(currency: string): string;
  csvLine(currency: string): string;
  csvEstimate: string;
  csvBuy: string;
  csvTotal: string;
  /** The Estimate column's mark. */
  csvYes: string;
  // Pin table CSV.
  csvFrom: string;
  csvTo: string;
  csvType: string;
  // Printable summary.
  summaryTitle(name: string): string;
  /** The parts list's line total column. */
  lineTotal: string;
  noBoards: string;
  /** Before a problem's what. */
  problem: string;
  /** Before a to-do's what. */
  toFinish: string;
  /** The diagram of a design with no parts. */
  emptyDiagram: string;
}

const en: ExportMessages = {
  csvPart: "Part",
  csvQty: "Quantity",
  csvUnit: (currency) => `Unit price (${currency} approx.)`,
  csvLine: (currency) => `Line total (${currency} approx.)`,
  csvEstimate: "Estimate",
  csvBuy: "Buy link",
  csvTotal: "Total",
  csvYes: "yes",
  csvFrom: "From",
  csvTo: "To",
  csvType: "Type",
  summaryTitle: (name) => `${name} - wiring summary`,
  lineTotal: "Total (approx.)",
  noBoards: "No boards in this design.",
  problem: "Problem: ",
  toFinish: "To finish: ",
  emptyDiagram: "Empty design",
};

const zh: ExportMessages = {
  csvPart: "元件",
  csvQty: "数量",
  csvUnit: (currency) => `单价（${currency}，约）`,
  csvLine: (currency) => `小计（${currency}，约）`,
  csvEstimate: "估算",
  csvBuy: "购买链接",
  csvTotal: "合计",
  csvYes: "是",
  csvFrom: "起点",
  csvTo: "终点",
  csvType: "类型",
  summaryTitle: (name) => `${name} - 接线摘要`,
  lineTotal: "小计（约）",
  noBoards: "这个设计里没有主板。",
  problem: "问题：",
  toFinish: "待完成：",
  emptyDiagram: "空白设计",
};

export const exportMessages: Record<Lang, ExportMessages> = { en, zh };
