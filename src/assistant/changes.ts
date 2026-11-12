// What a proposal would change, in the maker's words: the difference between
// the design as it is and the assistant's draft, read from the two designs
// themselves and never from what the model said it did (rulings R154).

import { runChecks } from "../checks";
import { portLabel } from "../design/ports";
import type { Design, PinRef, PlacedPart } from "../design/types";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import type { Lang } from "../i18n/lang";
import { partText, pinLabelText } from "../i18n/partText";
import { UI } from "../i18n/ui";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";

export const CHANGES_SHOWN = 14;

function pinText(d: Design, ref: PinRef, lang: Lang): string {
  const part = d.parts.find((p) => p.id === ref.part);
  const def = part && getPart(part.type);
  const pin = def && resolvePins(def, part.settings).find((x) => x.id === ref.pin);
  return `${part?.name ?? ref.part} · ${pin ? pinLabelText(lang, pin.label) : ref.pin}`;
}

const pairKey = (a: string, b: string) => [a, b].sort().join("\u0000\u0000");
const wireKey = (w: { a: PinRef; b: PinRef }) => pairKey(`${w.a.part}\u0000${w.a.pin}`, `${w.b.part}\u0000${w.b.pin}`);

/** One line per change, in the order a maker would do them: parts, settings, wires, cables. */
export function describeChanges(before: Design, after: Design, lang: Lang): string[] {
  const t = ASSISTANT_EDIT[lang].proposal;
  const ui = UI[lang];
  const out: string[] = [];
  const was = new Map(before.parts.map((p) => [p.id, p]));
  const now = new Map(after.parts.map((p) => [p.id, p]));
  for (const p of after.parts) if (!was.has(p.id)) out.push(t.added(p.name));
  for (const p of before.parts) if (!now.has(p.id)) out.push(t.removed(p.name));
  const settingLines = (p: PlacedPart, old: PlacedPart | undefined) => {
    const def = getPart(p.type);
    const text = partText(lang, p.type);
    for (const s of def?.settings ?? []) {
      const v = p.settings[s.id] ?? s.default;
      const o = old ? (old.settings[s.id] ?? s.default) : s.default;
      if (v === o) continue;
      const shown = s.type === "boolean" ? (v ? ui.card.yes : ui.card.no) : s.type === "choice" ? text.option(s.id, String(v)) : `${v} ${s.unit}`;
      out.push(t.setting(p.name, text.setting(s.id).label, shown));
    }
  };
  for (const p of after.parts) {
    const old = was.get(p.id);
    if (old && old.name !== p.name) out.push(t.renamed(old.name, p.name));
    settingLines(p, old);
    if ((old?.note ?? "") !== (p.note ?? "")) out.push(p.note ? t.note(p.name) : t.noteCleared(p.name));
  }
  const oldWires = new Set(before.wires.map(wireKey));
  const newWires = new Set(after.wires.map(wireKey));
  for (const w of after.wires) if (!oldWires.has(wireKey(w))) out.push(t.wired(pinText(after, w.a, lang), pinText(after, w.b, lang)));
  // A wire that went with its part is said by the part's line.
  for (const w of before.wires)
    if (!newWires.has(wireKey(w)) && now.has(w.a.part) && now.has(w.b.part)) out.push(t.unwired(pinText(before, w.a, lang), pinText(before, w.b, lang)));
  const cableKey = (c: Design["cables"][number]) => pairKey(`${c.a.part}\u0000${c.a.port}`, `${c.b.part}\u0000${c.b.port}`);
  const oldCables = new Set(before.cables.map(cableKey));
  const newCables = new Set(after.cables.map(cableKey));
  for (const c of after.cables) if (!oldCables.has(cableKey(c))) out.push(t.plugged(portLabel(after, c.a, lang), portLabel(after, c.b, lang)));
  for (const c of before.cables)
    if (!newCables.has(cableKey(c)) && now.has(c.a.part) && now.has(c.b.part)) out.push(t.unplugged(portLabel(before, c.a, lang), portLabel(before, c.b, lang)));
  return out;
}

export type CheckCounts = { problems: number; todos: number };
export function checkCounts(d: Design, lang: Lang): CheckCounts {
  const all = runChecks(d, lang);
  const problems = all.filter((w) => w.severity === "problem").length;
  return { problems, todos: all.length - problems };
}

/** A proposal as the panel shows it. */
export type Proposal = {
  /** The design object the draft was made from: applying is allowed only while it is still the open design. */
  base: Design;
  draft: Design;
  changes: string[];
  before: CheckCounts;
  after: CheckCounts;
  status: "pending" | "applied" | "discarded" | "stale";
};

export function makeProposal(base: Design, draft: Design, lang: Lang): Proposal | null {
  const changes = describeChanges(base, draft, lang);
  if (draft === base || changes.length === 0) return null;
  return { base, draft, changes, before: checkCounts(base, lang), after: checkCounts(draft, lang), status: "pending" };
}
