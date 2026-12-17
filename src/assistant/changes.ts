// What a proposal would change, in the maker's words: the difference between
// the design as it is and the assistant's draft, read from the two designs
// themselves and never from what the model said it did (rulings R154).
//
// R213 adds what the preview dialog and direct apply need: the warnings
// before and after (not only their counts), what the draft touched (for the
// diagram's highlight), what it deletes (said before Apply), what a Fix did to
// the warnings it was asked about (`fixOutcome`, after Schematica's), and when
// a draft must be previewed whatever the maker chose (`mustPreview`).

import { runChecks, type Warning } from "../checks";
import { portLabel } from "../design/ports";
import type { Cable, Design, PinRef, PlacedPart, Wire } from "../design/types";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import type { Lang } from "../i18n/lang";
import { PART_CARD } from "../i18n/partCard";
import { partText, pinLabelText } from "../i18n/partText";
import { UI } from "../i18n/ui";
import { getPart } from "../parts/catalog";
import { isAssistantPart } from "../parts/customRegistry";
import { resolvePins } from "../parts/types";

export const CHANGES_SHOWN = 14;
/** More wires than this removed in one draft, and it previews even with previews off. */
export const PREVIEW_WIRES = 10;

function pinText(d: Design, ref: PinRef, lang: Lang): string {
  const part = d.parts.find((p) => p.id === ref.part);
  const def = part && getPart(part.type);
  const pin = def && resolvePins(def, part.settings).find((x) => x.id === ref.pin);
  return `${part?.name ?? ref.part} · ${pin ? pinLabelText(lang, pin.label) : ref.pin}`;
}

const pairKey = (a: string, b: string) => [a, b].sort().join("\u0000\u0000");
const wireKey = (w: { a: PinRef; b: PinRef }) => pairKey(`${w.a.part}\u0000${w.a.pin}`, `${w.b.part}\u0000${w.b.pin}`);
const cableKey = (c: Cable) => pairKey(`${c.a.part}\u0000${c.a.port}`, `${c.b.part}\u0000${c.b.port}`);
const typeName = (type: string) => getPart(type)?.name ?? type;

/** Own parts the draft carries that the design didn't and the assistant made (not a library part it placed). */
function madeParts(before: Design, after: Design) {
  const had = new Set((before.customParts ?? []).map((s) => s.id));
  return (after.customParts ?? []).filter((s) => !had.has(s.id) && isAssistantPart(s.id));
}

/** One line per change, in the order a maker would do them: parts, settings, wires, cables. */
export function describeChanges(before: Design, after: Design, lang: Lang): string[] {
  const t = ASSISTANT_EDIT[lang].proposal;
  const ui = UI[lang];
  const out: string[] = [];
  const was = new Map(before.parts.map((p) => [p.id, p]));
  const now = new Map(after.parts.map((p) => [p.id, p]));
  for (const s of madeParts(before, after)) out.push(t.made(s.name));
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
    // A replaced part is said once, by the names it had and its new type; its settings start at their defaults.
    const replaced = old && old.type !== p.type;
    if (replaced) out.push(t.replaced(old.name, p.name === old.name ? typeName(p.type) : p.name));
    else if (old && old.name !== p.name) out.push(t.renamed(old.name, p.name));
    if (!replaced) settingLines(p, old);
    if ((old?.note ?? "") !== (p.note ?? "")) out.push(p.note ? t.note(p.name) : t.noteCleared(p.name));
    if (old && (old.color ?? null) !== (p.color ?? null)) out.push(p.color ? t.color(p.name, PART_CARD[lang].accents[p.color]) : t.colorCleared(p.name));
  }
  const oldWires = new Set(before.wires.map(wireKey));
  const newWires = new Set(after.wires.map(wireKey));
  for (const w of after.wires) if (!oldWires.has(wireKey(w))) out.push(t.wired(pinText(after, w.a, lang), pinText(after, w.b, lang)));
  // A wire that went with its part is said by the part's line.
  for (const w of before.wires)
    if (!newWires.has(wireKey(w)) && now.has(w.a.part) && now.has(w.b.part)) out.push(t.unwired(pinText(before, w.a, lang), pinText(before, w.b, lang)));
  const oldCables = new Set(before.cables.map(cableKey));
  const newCables = new Set(after.cables.map(cableKey));
  for (const c of after.cables) if (!oldCables.has(cableKey(c))) out.push(t.plugged(portLabel(after, c.a, lang), portLabel(after, c.b, lang)));
  for (const c of before.cables)
    if (!newCables.has(cableKey(c)) && now.has(c.a.part) && now.has(c.b.part)) out.push(t.unplugged(portLabel(before, c.a, lang), portLabel(before, c.b, lang)));
  return out;
}

export type CheckCounts = { problems: number; todos: number };
/** Problems and to-finish notes among `warnings`. */
export function countsOf(warnings: readonly Warning[]): CheckCounts {
  const problems = warnings.filter((w) => w.severity === "problem").length;
  return { problems, todos: warnings.length - problems };
}
export function checkCounts(d: Design, lang: Lang): CheckCounts {
  return countsOf(runChecks(d, lang));
}

/**
 * What the draft added or changed, by id, for the diagram's highlight: parts
 * new or different in any way, wires and cables new or moved to other pins
 * or ports (a replaced part's re-attached wires keep their ids).
 */
export function touchedOf(before: Design, after: Design): { parts: string[]; wires: string[] } {
  const was = new Map(before.parts.map((p) => [p.id, p]));
  const parts = after.parts.filter((p) => {
    const old = was.get(p.id);
    return !old || JSON.stringify(old) !== JSON.stringify(p);
  });
  const oldWires = new Map<string, Wire>(before.wires.map((w) => [w.id, w]));
  const oldCables = new Map<string, Cable>(before.cables.map((c) => [c.id, c]));
  const wires = [
    ...after.wires.filter((w) => {
      const old = oldWires.get(w.id);
      return !old || wireKey(old) !== wireKey(w);
    }),
    ...after.cables.filter((c) => {
      const old = oldCables.get(c.id);
      return !old || cableKey(old) !== cableKey(c);
    }),
  ];
  return { parts: parts.map((p) => p.id), wires: wires.map((w) => w.id) };
}

/**
 * What the draft deletes, in the maker's words: each part it removes by
 * name, then each wire and cable it removes between parts that stay (a wire
 * that goes with its part is said by the part).
 */
export function removedOf(before: Design, after: Design, lang: Lang): string[] {
  const t = ASSISTANT_EDIT[lang].proposal;
  const now = new Set(after.parts.map((p) => p.id));
  const out = before.parts.filter((p) => !now.has(p.id)).map((p) => p.name);
  const wires = new Set(after.wires.map((w) => w.id));
  for (const w of before.wires)
    if (!wires.has(w.id) && now.has(w.a.part) && now.has(w.b.part)) out.push(t.wireBetween(pinText(before, w.a, lang), pinText(before, w.b, lang)));
  const cables = new Set(after.cables.map((c) => c.id));
  for (const c of before.cables)
    if (!cables.has(c.id) && now.has(c.a.part) && now.has(c.b.part)) out.push(t.cableBetween(portLabel(before, c.a, lang), portLabel(before, c.b, lang)));
  return out;
}

/**
 * What became of one warning a Fix was asked about. A warning is the same
 * warning before and after when its id is (`${rule}:${sorted target keys}`);
 * its words may change. `deleted`: it went only because a part it names was
 * removed, which is not a fix; `parts` are those parts' names.
 */
export type TargetOutcome =
  | { warning: Warning; result: "fixed" }
  | { warning: Warning; result: "still"; now: Warning }
  | { warning: Warning; result: "deleted"; parts: string[] };
/** `introduced`: problems and to-finish notes the draft raises that the design didn't. */
export type Outcome = { targets: TargetOutcome[]; introduced: Warning[] };

export function fixOutcome(targets: readonly Warning[], before: readonly Warning[], after: readonly Warning[], base: Design, draft: Design): Outcome {
  const now = new Map(after.map((w) => [w.id, w]));
  const had = new Set(before.map((w) => w.id));
  const kept = new Set(draft.parts.map((p) => p.id));
  const name = (id: string) => base.parts.find((p) => p.id === id)?.name ?? id;
  return {
    // A warning that was not on the design to begin with was gone before the reply: it is not the reply's to claim.
    targets: targets.filter((w) => had.has(w.id)).map((warning): TargetOutcome => {
      const still = now.get(warning.id);
      if (still) return { warning, result: "still", now: still };
      const gone = warning.parts.filter((id) => !kept.has(id));
      return gone.length ? { warning, result: "deleted", parts: gone.map(name) } : { warning, result: "fixed" };
    }),
    introduced: after.filter((w) => !had.has(w.id)),
  };
}

/** A proposal as the panel shows it. */
export type Proposal = {
  /** The design object the draft was made from: applying is allowed only while it is still the open design. */
  base: Design;
  draft: Design;
  changes: string[];
  /** The warnings on the base and on the draft. */
  before: Warning[];
  after: Warning[];
  touched: { parts: string[]; wires: string[] };
  removed: string[];
  /** Only for a Fix: what became of the warnings it targeted. */
  outcome: Outcome | null;
  status: "pending" | "applied" | "discarded" | "stale";
};

/** The proposal for a draft, or null when it changes nothing. `targets`: the warnings a Fix was asked about. */
export function makeProposal(base: Design, draft: Design, lang: Lang, targets?: readonly Warning[]): Proposal | null {
  if (draft === base) return null;
  const changes = describeChanges(base, draft, lang);
  if (changes.length === 0) return null;
  const before = runChecks(base, lang);
  const after = runChecks(draft, lang);
  return {
    base,
    draft,
    changes,
    before,
    after,
    touched: touchedOf(base, draft),
    removed: removedOf(base, draft, lang),
    outcome: targets?.length ? fixOutcome(targets, before, after, base, draft) : null,
    status: "pending",
  };
}

/**
 * A draft that previews even with "Preview changes before applying" off: it
 * removes a part the maker had, removes more than PREVIEW_WIRES wires, or
 * brings in an own part the design didn't carry.
 */
export function mustPreview(p: Pick<Proposal, "base" | "draft">): boolean {
  const { base, draft } = p;
  const parts = new Set(draft.parts.map((x) => x.id));
  if (base.parts.some((x) => !parts.has(x.id))) return true;
  const wires = new Set(draft.wires.map((w) => w.id));
  if (base.wires.filter((w) => !wires.has(w.id)).length > PREVIEW_WIRES) return true;
  const own = new Set((base.customParts ?? []).map((s) => s.id));
  return (draft.customParts ?? []).some((s) => !own.has(s.id));
}
