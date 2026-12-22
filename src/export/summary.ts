// A standalone printable page: diagram, pin table, free pins, parts list and
// warnings. Built from escaped string templates; every user string goes
// through esc(). Its headings and table words are the on-screen panels' own
// (src/i18n/ui.ts); the rest is in src/i18n/export.ts.

import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { exportMessages } from "../i18n/export";
import { HTML_LANG, type Lang } from "../i18n/lang";
import { tablesMessages } from "../i18n/tables";
import { UI } from "../i18n/ui";
import type { Currency } from "../parts/types";
import { isShopUrl, type Shop } from "../parts/shops";
import { partsList } from "../tables/partsList";
import { powerBudget, type SupplyBlock } from "../tables/powerBudget";
import {
  canGiveLine,
  estimateFoot,
  hasStars,
  overPeakLine,
  powerEmptyBlock,
  powerEmptyDesign,
  powerLoop,
  powerShared,
  runtimeLine,
  star,
  typicalOverLine,
} from "../tables/powerCopy";
import { typicalOver } from "../tables/powerBudget";
import { ma } from "../checks/rules/shared";
import { freePins, pinTable } from "../tables/pinTable";
import { diagramSvg } from "./diagramSvg";

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const CSS = `
:root{color-scheme:light}
body{font:14px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;color:#16222C;margin:24px auto;max-width:900px;padding:0 16px}
h1{font-size:1.6rem;margin:0}h2{font-size:1.1rem;margin:1.4em 0 .4em;border-bottom:1px solid #B7C0C8}
.date{color:#5E6D7A;margin:0 0 1em}
.diagram svg{width:100%;height:auto;border:1px solid #B7C0C8}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:3px 8px;border-bottom:1px solid #D3D9DE}
td.num,th.num{text-align:right}caption{text-align:left;font-weight:600;padding:3px 8px}
li{margin-bottom:.6em}.what{font-weight:600}
.foot{color:#5E6D7A;font-size:.9em;margin-top:1.6em}
@page{size:auto;margin:14mm}
@media print{body{margin:0;max-width:none;padding:0}h2{break-after:avoid}tr,li,.diagram{break-inside:avoid}}
`;

function powerBlockHtml(b: SupplyBlock, lang: Lang, hideWarnings = false): string {
  const ui = UI[lang];
  const stars = hasStars(b);
  const lines: string[] = [];
  if (b.canGiveMa !== undefined) lines.push(canGiveLine(b, lang));
  if (b.capacityMah !== undefined && b.runtimeMin !== undefined) lines.push(runtimeLine(b, lang));
  if (!hideWarnings && typicalOver(b)) lines.push(typicalOverLine(b, lang));
  if (!hideWarnings && b.overPeak) lines.push(overPeakLine(b, lang));
  if (b.shared) lines.push(powerShared(lang));
  if (b.loopNote) lines.push(powerLoop(lang));
  const table = b.loads.length
    ? `<table><caption>${esc(b.title)}</caption><thead><tr><th>${esc(ui.power.load)}</th><th class="num">${esc(ui.power.typical)}</th><th class="num">${esc(ui.power.peak)}</th></tr></thead><tbody>${b.loads
        .map(
          (l) =>
            `<tr><td>${esc(l.label)}</td><td class="num">${ma(l.typicalMa)}${star(l.estimate)}</td><td class="num">${ma(l.peakMa)}${star(l.estimate)}</td></tr>`,
        )
        .join("")}</tbody><tfoot><tr><th>${esc(ui.power.total)}</th><th class="num">${ma(b.typicalMa)}${star(stars)}</th><th class="num">${ma(b.peakMa)}${star(stars)}</th></tr></tfoot></table>`
    : `<p class="what">${esc(b.title)}</p><p>${esc(powerEmptyBlock(lang))}</p>`;
  return `${table}${lines.map((t) => `<p>${esc(t)}</p>`).join("")}${stars ? `<p class="foot">${esc(estimateFoot(lang))}</p>` : ""}`;
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const CNY = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 });

/** The page in `lang`. English dates use the browser's locale, Chinese dates zh-CN. */
/** `hideWarnings`: a challenge is running, so the warnings section says they are hidden instead of listing them. */
export function summaryHtml(d: Design, currency: Currency = "usd", lang: Lang = "en", shop: Shop = "jd", hideWarnings = false): string {
  const ui = UI[lang];
  const m = exportMessages[lang];
  const type = tablesMessages[lang].typeCell;
  const pins = pinTable(d, lang);
  const free = freePins(d, lang);
  const { rows, total, estimate } = partsList(d, currency, lang, shop);
  const money = currency === "cny" ? (n: number) => CNY.format(n) : usd;
  const warnings = hideWarnings ? [] : runChecks(d, lang);
  const date = new Date().toLocaleDateString(lang === "zh" ? "zh-CN" : undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const pinRows = pins.length
    ? pins.map((r) => `<tr><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td>${esc(r.kind === "cable" ? r.name : type(r.type))}</td></tr>`).join("")
    : `<tr><td colspan="3">${esc(ui.pinTable.none)}</td></tr>`;
  const freeItems = free.length
    ? free.map((f) => `<li>${esc(ui.pinTable.freeOn(f.part, f.pins))}</li>`).join("")
    : `<li>${esc(m.noBoards)}</li>`;
  const partRows = rows
    .map(
      (r) =>
        `<tr><td>${r.buy && isShopUrl(r.buy.url) ? `<a href="${esc(r.buy.url)}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a>` : esc(r.name)}</td><td class="num">${r.qty}</td><td class="num">${money(r.unit)}${star(r.estimate)}</td><td class="num">${money(r.line)}${star(r.estimate)}</td></tr>`,
    )
    .join("");
  const budget = powerBudget(d, lang);
  const powerHtml = budget.length
    ? budget.map((b) => powerBlockHtml(b, lang, hideWarnings)).join("")
    : `<p>${esc(powerEmptyDesign(lang))}</p>`;
  const warnItems = hideWarnings
    ? `<p>${esc(CHALLENGE_LEAD[lang].hiddenNote)}</p>`
    : warnings.length
    ? `<ul>${warnings
        .map(
          (w) =>
            `<li><span class="what">${esc(w.severity === "todo" ? m.toFinish : m.problem)}${esc(w.what)}</span><br>${esc(w.why)}<br>${esc(ui.warnings.fix)}${esc(w.fix)}</li>`,
        )
        .join("")}</ul>`
    : `<p>${esc(ui.warnings.none)}</p>`;

  return `<!doctype html>
<html lang="${HTML_LANG[lang]}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(m.summaryTitle(d.name))}</title>
<style>${CSS}</style>
</head>
<body>
<h1>${esc(d.name)}</h1>
<p class="date">${esc(date)}</p>
<div class="diagram">${diagramSvg(d, lang)}</div>
<h2>${esc(ui.panel.pinTable)}</h2>
<table><thead><tr><th>${esc(ui.pinTable.from)}</th><th>${esc(ui.pinTable.to)}</th><th>${esc(ui.pinTable.type)}</th></tr></thead><tbody>${pinRows}</tbody></table>
<h2>${esc(ui.pinTable.freePins)}</h2>
<ul>${freeItems}</ul>
<h2>${esc(ui.panel.partsList)}</h2>
<table><thead><tr><th>${esc(ui.partsList.part)}</th><th class="num">${esc(ui.partsList.qty)}</th><th class="num">${esc(ui.partsList.unit)}</th><th class="num">${esc(m.lineTotal)}</th></tr></thead><tbody>${partRows}</tbody><tfoot><tr><th>${esc(ui.partsList.total)}</th><th></th><th></th><th class="num">${money(total)}${star(estimate)}</th></tr></tfoot></table>${estimate ? `<p class="foot">${esc(estimateFoot(lang))}</p>` : ""}
<h2>${esc(ui.panel.power)}</h2>
${powerHtml}
<h2>${esc(ui.warnings.region)}</h2>
${warnItems}
<p class="foot">${esc(ui.warnings.footer)}</p>
</body>
</html>
`;
}
