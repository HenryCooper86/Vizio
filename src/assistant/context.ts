// What the assistant sees: the design as plain text, built from the same
// modules the app shows (warnings, pin table, power budget). Pure.

import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { ASSISTANT } from "../i18n/assistant";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import type { Lang } from "../i18n/lang";
import { partText } from "../i18n/partText";
import { getPart } from "../parts/catalog";
import { isCustomPartId } from "../parts/custom";
import { defaultSettings } from "../parts/types";
import { pinTable } from "../tables/pinTable";
import { tablesMessages } from "../i18n/tables";
import { powerBudget } from "../tables/powerBudget";
import type { ChatMessage } from "./providers";

export const CONTEXT_MAX = 40_000;
export const HISTORY_MAX_MESSAGES = 20;
export const HISTORY_MAX_CHARS = 4_000;

function partLines(d: Design, lang: Lang): string[] {
  const m = ASSISTANT[lang];
  return d.parts.map((p) => {
    const def = getPart(p.type);
    const catalog = def && def.name !== p.name ? ` (${def.name})` : "";
    const base = def ? defaultSettings(def) : {};
    const text = partText(lang, p.type);
    const changed: string[] = [];
    for (const s of def?.settings ?? []) {
      const v = p.settings[s.id];
      if (v === undefined || v === base[s.id]) continue;
      const shown =
        s.type === "boolean" ? (v ? m.on : m.off) : s.type === "choice" ? text.option(s.id, String(v)) : `${v}${s.unit ? ` ${s.unit}` : ""}`;
      changed.push(m.setting(text.setting(s.id).label, shown));
    }
    if (isCustomPartId(p.type)) changed.unshift(m.ownPart);
    if (p.note) changed.push(m.note(p.note.replace(/\s+/g, " ")));
    return `- ${p.name}${catalog}${changed.length ? `; ${changed.join("; ")}` : ""}`;
  });
}

export function warningLines(d: Design, lang: Lang): string[] {
  const m = ASSISTANT[lang];
  const colon = lang === "zh" ? "：" : ": ";
  return runChecks(d, lang).map(
    (w) =>
      `- [${w.severity === "problem" ? m.problem : m.todo}] ${w.what} ${m.why}${colon}${w.why} ${m.fix}${colon}${w.fix}${w.estimate ? ` (${m.estimate})` : ""}`,
  );
}

function powerLines(d: Design, lang: Lang): string[] {
  const m = ASSISTANT[lang];
  return powerBudget(d, lang).map((b) => {
    const can = b.canGiveMa !== undefined ? m.canGive(b.canGiveMa, b.canGiveEstimate) : "";
    const run = b.runtimeMin !== undefined ? `, ${m.runtime(Math.round(b.runtimeMin))}` : "";
    return `- ${m.supplyLine(b.title, can, b.typicalMa, b.peakMa, b.overPeak)}${run}`;
  });
}

export function assistantContext(d: Design, lang: Lang): string {
  const m = ASSISTANT[lang];
  const parts = partLines(d, lang);
  const warns = warningLines(d, lang);
  const power = powerLines(d, lang);
  const rows = pinTable(d, lang).map((r) =>
    r.kind === "cable"
      ? `- ${r.from} -> ${r.to} (${m.cableWord}: ${r.name})`
      : `- ${r.from} -> ${r.to} (${tablesMessages[lang].typeCell(r.type)})`,
  );

  const build = (wireRows: string[], note: string): string =>
    [
      m.contextIntro,
      m.design(d.name),
      "",
      `## ${m.parts}`,
      ...(parts.length ? parts : [m.noParts]),
      "",
      `## ${m.warnings}`,
      ...(warns.length ? warns : [m.noWarnings]),
      "",
      `## ${m.power}`,
      ...(power.length ? power : [m.noPower]),
      "",
      `## ${m.wires}`,
      ...(wireRows.length ? wireRows : [m.noWires]),
      ...(note ? [note] : []),
    ].join("\n");

  let kept = rows;
  let text = build(kept, "");
  if (text.length <= CONTEXT_MAX) return text;
  // Trim pin rows first: binary search the most rows that fit with the note.
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (build(rows.slice(0, mid), m.trimmed(rows.length - mid, rows.length)).length <= CONTEXT_MAX) lo = mid;
    else hi = mid - 1;
  }
  kept = rows.slice(0, lo);
  text = build(kept, m.trimmed(rows.length - lo, rows.length));
  // Warnings or parts alone too long (absurd): hard cap.
  return text.length > CONTEXT_MAX ? text.slice(0, CONTEXT_MAX) : text;
}

/**
 * The instructions, then the design. With `edit` the model has tools and its
 * instructions say how to use them (and, for a read-only design, that it
 * can't change it); without, it is told it can only read and answer.
 */
export function systemPrompt(d: Design, lang: Lang, mode: { edit: boolean; readOnly?: boolean } = { edit: false }): string {
  const m = ASSISTANT[lang];
  const e = ASSISTANT_EDIT[lang];
  const rules = mode.edit ? (mode.readOnly ? [e.instructions, e.readOnlyRule] : [e.instructions]) : [m.instructions];
  const head = m.answerIn ? [...rules, m.answerIn] : rules;
  return [...head, "", assistantContext(d, lang)].join("\n");
}

export function trimHistory(h: ChatMessage[]): ChatMessage[] {
  const last = h.slice(-HISTORY_MAX_MESSAGES);
  // The first kept message must be the maker's.
  const first = last.findIndex((x) => x.role === "user");
  if (first < 0) return [];
  // Cut by code points so a surrogate pair is never split.
  return last.slice(first).map((x) => ({
    ...x,
    content: x.content.length > HISTORY_MAX_CHARS ? Array.from(x.content).slice(0, HISTORY_MAX_CHARS).join("") : x.content,
  }));
}
