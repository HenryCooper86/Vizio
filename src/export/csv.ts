// CSV exports. Part names can come from a friend's share link, so any text
// cell that a spreadsheet might read as a formula gets a leading apostrophe.

import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import { exportMessages } from "../i18n/export";
import type { Lang } from "../i18n/lang";
import { tablesMessages } from "../i18n/tables";
import { UI } from "../i18n/ui";
import { isShopUrl, type Shop } from "../parts/shops";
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

// Chinese CSVs start with a UTF-8 byte order mark, or Excel on Windows reads
// them in the local code page and the Chinese comes out garbled. English is
// left as it was.
function toCsv(rows: string[][], lang: Lang): string {
  return (lang === "zh" ? "\uFEFF" : "") + rows.map((r) => r.join(",")).join("\r\n");
}

export function partsListCsv(d: Design, currency: Currency = "usd", lang: Lang = "en", shop: Shop = "jd"): string {
  const { rows, total } = partsList(d, currency, lang, shop);
  const m = exportMessages[lang];
  const cny = currency === "cny";
  const money = cny ? cnyCell : usdCell;
  // The currency's name, as the parts list's switch shows it.
  const label = cny ? UI[lang].partsList.cny : UI[lang].partsList.usd;
  const link = (r: (typeof rows)[number]) => (r.buy && isShopUrl(r.buy.url) ? textCell(r.buy.url) : "");
  return toCsv([
    [
      m.csvPart,
      m.csvQty,
      m.csvUnit(label),
      m.csvLine(label),
      ...(cny ? [m.csvEstimate] : []),
      m.csvBuy,
    ],
    ...rows.map((r) => [
      textCell(r.name),
      String(r.qty),
      money(r.unit),
      money(r.line),
      ...(cny ? [r.estimate ? m.csvYes : ""] : []),
      link(r),
    ]),
    [m.csvTotal, "", "", money(total), ...(cny ? [""] : []), ""],
  ], lang);
}

export function pinTableCsv(d: Design, lang: Lang = "en"): string {
  const m = exportMessages[lang];
  const type = tablesMessages[lang].typeCell;
  return toCsv([
    [m.csvFrom, m.csvTo, m.csvType],
    ...pinTable(d, lang).map((r) => [textCell(r.from), textCell(r.to), textCell(r.kind === "cable" ? r.name : type(r.type))]),
  ], lang);
}
