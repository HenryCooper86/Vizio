// A standalone printable page: diagram, pin table, free pins, parts list and
// warnings. Built from escaped string templates; every user string goes
// through esc().

import { runChecks } from "../checks";
import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import { isShopUrl } from "../parts/shops";
import { partsList } from "../tables/partsList";
import { powerBudget, type SupplyBlock } from "../tables/powerBudget";
import {
  canGiveLine,
  hasStars,
  overPeakLine,
  POWER_EMPTY_BLOCK,
  POWER_EMPTY_DESIGN,
  ESTIMATE_FOOT,
  POWER_LOOP,
  POWER_SHARED,
  runtimeLine,
  star,
  typicalOver,
  typicalOverLine,
} from "../tables/powerCopy";
import { ma } from "../checks/rules/shared";
import { freePins, pinTable } from "../tables/pinTable";
import { WARNINGS_FOOTER } from "../ui/WarningsPanel";
import { diagramSvg } from "./diagramSvg";

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const CSS = `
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

function powerBlockHtml(b: SupplyBlock): string {
  const stars = hasStars(b);
  const lines: string[] = [];
  if (b.canGiveMa !== undefined) lines.push(canGiveLine(b));
  if (b.capacityMah !== undefined && b.runtimeMin !== undefined) lines.push(runtimeLine(b));
  if (typicalOver(b)) lines.push(typicalOverLine(b));
  if (b.overPeak) lines.push(overPeakLine(b));
  if (b.shared) lines.push(POWER_SHARED);
  if (b.loopNote) lines.push(POWER_LOOP);
  const table = b.loads.length
    ? `<table><caption>${esc(b.title)}</caption><thead><tr><th>Load</th><th class="num">Typical (mA)</th><th class="num">Peak (mA)</th></tr></thead><tbody>${b.loads
        .map(
          (l) =>
            `<tr><td>${esc(l.label)}</td><td class="num">${ma(l.typicalMa)}${star(l.estimate)}</td><td class="num">${ma(l.peakMa)}${star(l.estimate)}</td></tr>`,
        )
        .join("")}</tbody><tfoot><tr><th>Total</th><th class="num">${ma(b.typicalMa)}${star(stars)}</th><th class="num">${ma(b.peakMa)}${star(stars)}</th></tr></tfoot></table>`
    : `<p class="what">${esc(b.title)}</p><p>${esc(POWER_EMPTY_BLOCK)}</p>`;
  return `${table}${lines.map((t) => `<p>${esc(t)}</p>`).join("")}${stars ? `<p class="foot">${esc(ESTIMATE_FOOT)}</p>` : ""}`;
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const CNY = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 });

export function summaryHtml(d: Design, currency: Currency = "usd"): string {
  const pins = pinTable(d);
  const free = freePins(d);
  const { rows, total, estimate } = partsList(d, currency);
  const money = currency === "cny" ? (n: number) => CNY.format(n) : usd;
  const warnings = runChecks(d);
  const date = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

  const pinRows = pins.length
    ? pins.map((r) => `<tr><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td>${esc(r.kind === "cable" ? r.name : r.type)}</td></tr>`).join("")
    : `<tr><td colspan="3">No wires yet.</td></tr>`;
  const freeItems = free.length
    ? free.map((f) => `<li>${esc(f.part)}: ${f.pins.length ? esc(f.pins.join(", ")) : "none"}</li>`).join("")
    : "<li>No boards in this design.</li>";
  const partRows = rows
    .map(
      (r) =>
        `<tr><td>${r.buy && isShopUrl(r.buy.url) ? `<a href="${esc(r.buy.url)}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a>` : esc(r.name)}</td><td class="num">${r.qty}</td><td class="num">${money(r.unit)}${star(r.estimate)}</td><td class="num">${money(r.line)}${star(r.estimate)}</td></tr>`,
    )
    .join("");
  const budget = powerBudget(d);
  const powerHtml = budget.length ? budget.map(powerBlockHtml).join("") : `<p>${esc(POWER_EMPTY_DESIGN)}</p>`;
  const warnItems = warnings.length
    ? `<ul>${warnings
        .map(
          (w) =>
            `<li><span class="what">${w.severity === "todo" ? "To finish: " : "Problem: "}${esc(w.what)}</span><br>${esc(w.why)}<br>Fix: ${esc(w.fix)}</li>`,
        )
        .join("")}</ul>`
    : "<p>No problems found.</p>";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(d.name)} - wiring summary</title>
<style>${CSS}</style>
</head>
<body>
<h1>${esc(d.name)}</h1>
<p class="date">${esc(date)}</p>
<div class="diagram">${diagramSvg(d)}</div>
<h2>Pin table</h2>
<table><thead><tr><th>From</th><th>To</th><th>Type</th></tr></thead><tbody>${pinRows}</tbody></table>
<h2>Free pins</h2>
<ul>${freeItems}</ul>
<h2>Parts list</h2>
<table><thead><tr><th>Part</th><th class="num">Qty</th><th class="num">Unit (approx.)</th><th class="num">Total (approx.)</th></tr></thead><tbody>${partRows}</tbody><tfoot><tr><th>Total (approx.)</th><th></th><th></th><th class="num">${money(total)}${star(estimate)}</th></tr></tfoot></table>${estimate ? `<p class="foot">${esc(ESTIMATE_FOOT)}</p>` : ""}
<h2>Power</h2>
${powerHtml}
<h2>Warnings</h2>
${warnItems}
<p class="foot">${esc(WARNINGS_FOOTER)}</p>
</body>
</html>
`;
}
