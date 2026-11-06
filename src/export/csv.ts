// CSV exports. Part names can come from a friend's share link, so any text
// cell that a spreadsheet might read as a formula gets a leading apostrophe.

import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import { isShopUrl } from "../parts/shops";
import { partsList } from "../tables/partsList";
import { pinTable } from "../tables/pinTable";

const FORMULA_START = /^[=+\-@\t\r]/;

function textCell(s: string): string {
  const neutral = FORMULA_START.test(s);
  const v = neutral ? `'${s}` : s;
  return neutral || /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const usdCell = (n: number) => n.toFixed(2);
const cnyCell = (n: number) => String(Math.round(n));

function toCsv(rows: string[][]): string {
  return rows.map((r) => r.join(",")).join("\r\n");
}

export function partsListCsv(d: Design, currency: Currency = "usd"): string {
  const { rows, total } = partsList(d, currency);
  const cny = currency === "cny";
  const money = cny ? cnyCell : usdCell;
  const label = cny ? "¥ RMB" : "USD";
  const link = (r: (typeof rows)[number]) => (r.buy && isShopUrl(r.buy.url) ? textCell(r.buy.url) : "");
  return toCsv([
    [
      "Part",
      "Quantity",
      `Unit price (${label} approx.)`,
      `Line total (${label} approx.)`,
      ...(cny ? ["Estimate"] : []),
      "Buy link",
    ],
    ...rows.map((r) => [
      textCell(r.name),
      String(r.qty),
      money(r.unit),
      money(r.line),
      ...(cny ? [r.estimate ? "yes" : ""] : []),
      link(r),
    ]),
    ["Total", "", "", money(total), ...(cny ? [""] : []), ""],
  ]);
}

export function pinTableCsv(d: Design): string {
  return toCsv([
    ["From", "To", "Type"],
    ...pinTable(d).map((r) => [textCell(r.from), textCell(r.to), textCell(r.kind === "cable" ? r.name : r.type)]),
  ]);
}
