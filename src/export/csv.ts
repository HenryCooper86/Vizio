// CSV exports. Part names can come from a friend's share link, so any text
// cell that a spreadsheet might read as a formula gets a leading apostrophe.

import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import { partsList } from "../tables/partsList";
import { pinTable } from "../tables/pinTable";

const FORMULA_START = /^[=+\-@\t\r]/;

function textCell(s: string): string {
  const neutral = FORMULA_START.test(s);
  const v = neutral ? `'${s}` : s;
  return neutral || /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const money = (n: number) => n.toFixed(2);

function toCsv(rows: string[][]): string {
  return rows.map((r) => r.join(",")).join("\r\n");
}

export function partsListCsv(d: Design, _currency: Currency = "usd"): string {
  const { rows, total } = partsList(d);
  return toCsv([
    ["Part", "Quantity", "Unit price (USD approx.)", "Line total (USD approx.)"],
    ...rows.map((r) => [textCell(r.name), String(r.qty), money(r.unit), money(r.line)]),
    ["Total", "", "", money(total)],
  ]);
}

export function pinTableCsv(d: Design): string {
  return toCsv([
    ["From", "To", "Type"],
    ...pinTable(d).map((r) => [textCell(r.from), textCell(r.to), textCell(r.kind === "cable" ? r.name : r.type)]),
  ]);
}
