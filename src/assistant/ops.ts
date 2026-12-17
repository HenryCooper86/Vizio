// What the assistant may do to a design: a closed list of operations, each a
// thin layer over the same pure commands the diagram uses (src/design/
// commands.ts), applied to a draft copy and never to the open design (rulings
// R154). A batch is all or nothing: every operation is checked against the
// draft as the ones before it left it, and one failure leaves the draft as it
// was, with a message per failed operation the model can act on.
//
// Parts and pins are named the way the maker reads them: a part by its name
// (or its id, or the `ref` an add_part in the same batch gave it), a pin by
// its id or its printed label. A name that could mean two things is refused
// rather than guessed: a wire on the wrong pin is the worst thing this app
// can do.
//
// R213 adds replace_part (wires follow a pin of the same id, else the same
// printed label, never a position: `replacePart` in commands.ts), set_color
// (a named accent only) and make_part: one of the maker's own parts, from a
// spec checked by the same strict schema as the form's, with every figure an
// estimate. A made part is registered for getPart at once
// (`registerAssistantParts`), so the rest of the batch, the checks and the
// proposal find it.

import { addCable, addPart, addWire, deleteCable, deletePart, deleteWire, renamePart, replacePart, setPartColor, setPartNote, setSetting } from "../design/commands";
import { MAX_PARTS, type Design, type PlacedPart } from "../design/types";
import { PART_ACCENTS, isPartAccent } from "../parts/accents";
import { getPart } from "../parts/catalog";
import { CUSTOM_CATEGORIES, CUSTOM_LABEL_MAX, CUSTOM_PIN_KINDS, customPartSchema, newCustomPartId, parseCustomPart, specProblems, type CustomPartSpec } from "../parts/custom";
import { registerAssistantParts } from "../parts/customRegistry";
import { resolvePins, type PinDef } from "../parts/types";
import { spotFor } from "../ui/spot";

export const MAX_OPS = 60;

type PinEnd = { part: string; pin: string };
type PortEnd = { part: string; port: string };
export type Op =
  | { op: "add_part"; type: string; ref?: string; name?: string; near?: string }
  | { op: "remove_part"; part: string }
  | { op: "rename_part"; part: string; name: string }
  | { op: "set_setting"; part: string; setting: string; value: boolean | number | string }
  | { op: "set_note"; part: string; note: string }
  | { op: "connect"; from: PinEnd; to: PinEnd }
  | { op: "disconnect"; from: PinEnd; to: PinEnd }
  | { op: "plug_cable"; from: PortEnd; to: PortEnd }
  | { op: "unplug_cable"; part: string; port: string }
  | { op: "replace_part"; part: string; type: string }
  | { op: "set_color"; part: string; color: string }
  | { op: "make_part"; ref?: string; spec: Omit<CustomPartSpec, "id">; near?: string };

export const OP_NAMES = [
  "add_part",
  "remove_part",
  "rename_part",
  "set_setting",
  "set_note",
  "set_color",
  "connect",
  "disconnect",
  "plug_cable",
  "unplug_cable",
  "replace_part",
  "make_part",
] as const;

/**
 * `notes` are lines for the model about what an operation did beyond the
 * obvious (which wires replace_part kept and dropped, the id a made part got),
 * in batch order.
 */
export type OpsResult = { ok: true; design: Design; applied: number; notes: string[] } | { ok: false; errors: string[] };

/** What one batch knows as it goes: refs to placed parts, refs to made part types, and notes. */
type Batch = { refs: Map<string, string>; types: Map<string, string>; notes: string[] };

class OpError extends Error {}
const fail = (message: string): never => {
  throw new OpError(message);
};

const str = (v: unknown, what: string): string => (typeof v === "string" && v.trim() ? v.trim() : fail(`${what} must be a non-empty string`));
const listed = (items: string[], max = 40) => (items.length > max ? `${items.slice(0, max).join(", ")}, …` : items.join(", "));

/** The part a name means: a ref from this batch, an id, then an exact name, then a name whatever its case. */
export function findPart(d: Design, refs: Map<string, string>, raw: unknown): PlacedPart {
  const key = str(raw, "part");
  const byId = d.parts.find((p) => p.id === (refs.get(key) ?? key));
  if (byId) return byId;
  let hits = d.parts.filter((p) => p.name === key);
  if (!hits.length) hits = d.parts.filter((p) => p.name.toLowerCase() === key.toLowerCase());
  if (hits.length === 1) return hits[0]!;
  if (hits.length > 1) return fail(`"${key}" names ${hits.length} parts; use the part's id from get_design (${listed(hits.map((p) => p.id))})`);
  return fail(`no part "${key}" in the design; the parts are: ${listed(d.parts.map((p) => p.name)) || "(none)"}`);
}

/** The part a name means, or the message saying why it means none (or more than one). */
export function resolvePart(d: Design, raw: unknown): { part: PlacedPart } | { error: string } {
  try {
    return { part: findPart(d, new Map(), raw) };
  } catch (e) {
    if (e instanceof OpError) return { error: e.message };
    throw e;
  }
}

const pinsOf = (p: PlacedPart): PinDef[] => {
  const def = getPart(p.type);
  return def ? resolvePins(def, p.settings).filter((x) => !x.port) : [];
};

/** A label as a maker would type it: "D9 (PWM)" also answers to "D9". */
const short = (label: string) => label.split(/[\s(（/]/)[0]!.toLowerCase();

function findPin(p: PlacedPart, raw: unknown): PinDef {
  const key = str(raw, "pin");
  const pins = pinsOf(p);
  const tries: ((x: PinDef) => boolean)[] = [
    (x) => x.id === key,
    (x) => x.label === key,
    (x) => x.label.toLowerCase() === key.toLowerCase(),
    (x) => short(x.label) === key.toLowerCase(),
  ];
  for (const t of tries) {
    const hits = pins.filter(t);
    if (hits.length === 1) return hits[0]!;
    if (hits.length > 1) return fail(`"${key}" matches ${hits.length} pins of ${p.name}; use a pin id (${listed(hits.map((x) => `${x.id} = ${x.label}`))})`);
  }
  return fail(`${p.name} has no pin "${key}"; its pins are: ${listed(pins.map((x) => `${x.id} = ${x.label}`))}`);
}

function findPortId(p: PlacedPart, raw: unknown): string {
  const key = str(raw, "port");
  const ports = getPart(p.type)?.ports ?? [];
  const hit = ports.find((x) => x.id === key) ?? ports.find((x) => x.label.toLowerCase() === key.toLowerCase());
  return hit ? hit.id : fail(`${p.name} has no port "${key}"; its ports are: ${listed(ports.map((x) => `${x.id} = ${x.label}`)) || "(none)"}`);
}


/** A part type an operation names: a make_part ref from this batch, else a type id getPart knows. */
function findType(b: Batch, raw: unknown): string {
  const key = str(raw, "type");
  const type = b.types.get(key) ?? key;
  return getPart(type) ? type : fail(`unknown part type "${key}"; use an id from search_parts, or the ref of a make_part earlier in this batch`);
}

function takeRef(b: Batch, raw: unknown, partId: string): void {
  if (raw === undefined) return;
  const ref = str(raw, "ref");
  if (b.refs.has(ref) || b.types.has(ref)) fail(`ref "${ref}" is used twice in this batch`);
  b.refs.set(ref, partId);
}

const pathText = (path: readonly PropertyKey[]) =>
  path.reduce<string>((out, k) => (typeof k === "number" ? `${out}[${k}]` : `${out}.${String(k)}`), "spec");

const PROBLEM_TEXT: Record<string, string> = {
  duplicate: "is used by another pin too; each pin needs its own",
  "below-min": "is below minV",
  "no-such-power-in": "must name a power-in pin of this part",
  "no-power-out": "is true, but no pin is a power-out",
};

/**
 * What is wrong with a make_part spec, in words a model can act on, or [] when
 * nothing is. The strict schema's complaints by field, then the cross-field
 * rules the form also enforces.
 */
export function specErrors(raw: unknown): string[] {
  const r = customPartSchema.safeParse(raw);
  if (r.success) return [];
  const out: string[] = [];
  for (const issue of r.error.issues) {
    if (issue.code === "custom" && issue.path.length === 0) continue; // the cross-field rules, said below
    if (issue.code === "unrecognized_keys") out.push(`${pathText(issue.path)} has fields a spec doesn't take: ${issue.keys.join(", ")}`);
    else out.push(`${pathText(issue.path)}: ${issue.message}`);
  }
  if (!out.length) {
    const spec = raw as CustomPartSpec;
    for (const p of specProblems(spec)) out.push(p.pin === null ? `spec.${p.field} ${PROBLEM_TEXT[p.problem]}` : `spec.pins[${p.pin}].${p.field} ${PROBLEM_TEXT[p.problem]}`);
    spec.pins.forEach((p, i) => {
      if ((p.kind === "signal-in" || p.kind === "signal-out") && p.level !== undefined && p.follows !== undefined)
        out.push(`spec.pins[${i}] gives both level and follows; give one`);
    });
  }
  if (!out.length) out.push("spec is not a valid part");
  return out;
}

/**
 * A spec the model wrote, given an id (any it sent is replaced) and pin ids
 * where it left them out (p1, p2, … by place), then checked as the form's are.
 */
function madeSpec(raw: unknown): CustomPartSpec {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("make_part needs `spec`, an object: { name, category, description?, makesPower?, pins: [...] }");
  const o = raw as Record<string, unknown>;
  const pins = Array.isArray(o.pins)
    ? o.pins.map((pin, i) => (pin && typeof pin === "object" && !Array.isArray(pin) && !("id" in pin) ? { id: `p${i + 1}`, ...pin } : pin))
    : o.pins;
  const candidate = { ...o, id: newCustomPartId(), pins };
  const spec = parseCustomPart(candidate);
  if (!spec) {
    const hint = `(categories: ${CUSTOM_CATEGORIES.join(", ")}; pin kinds: ${CUSTOM_PIN_KINDS.join(", ")}; labels at most ${CUSTOM_LABEL_MAX} characters)`;
    return fail(`the part's spec was refused: ${specErrors(candidate).join("; ")} ${hint}`);
  }
  return spec;
}

function one(d: Design, b: Batch, raw: unknown): Design {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("each operation must be an object with an `op`");
  const o = raw as Record<string, unknown>;
  const refs = b.refs;
  const end = (v: unknown, what: string): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(`${what} must be an object`);
  const place = (type: string): { design: Design; partId: string } => {
    if (d.parts.length >= MAX_PARTS) return fail(`the design is at its limit of ${MAX_PARTS} parts`);
    const near = o.near === undefined ? undefined : findPart(d, refs, o.near);
    const r = addPart(d, type, spotFor(d, type, near));
    if (!r.partId) return fail(r.ownLimit ? "the design holds as many of the maker's own parts as it can" : "the part could not be added");
    return { design: r.design, partId: r.partId };
  };
  switch (o.op) {
    case "add_part": {
      const type = findType(b, o.type);
      const r = place(type);
      let next = r.design;
      if (o.name !== undefined) next = renamePart(next, r.partId, str(o.name, "name"));
      takeRef(b, o.ref, r.partId);
      return next;
    }
    case "make_part": {
      const spec = madeSpec(o.spec);
      if (o.ref !== undefined && (refs.has(str(o.ref, "ref")) || b.types.has(str(o.ref, "ref")))) return fail(`ref "${String(o.ref)}" is used twice in this batch`);
      registerAssistantParts([spec]);
      const r = place(spec.id);
      takeRef(b, o.ref, r.partId);
      if (o.ref !== undefined) b.types.set(str(o.ref, "ref"), spec.id);
      b.notes.push(`Made the maker's own part "${spec.name}" (type ${spec.id}) with ${spec.pins.length} pin(s), and placed it. Its figures count as hand-entered estimates.`);
      return r.design;
    }
    case "remove_part":
      return deletePart(d, findPart(d, refs, o.part).id);
    case "rename_part": {
      const p = findPart(d, refs, o.part);
      const next = renamePart(d, p.id, str(o.name, "name"));
      return next;
    }
    case "replace_part": {
      const p = findPart(d, refs, o.part);
      const type = findType(b, o.type);
      if (type === p.type) return fail(`${p.name} is already a ${type}`);
      const r = replacePart(d, p.id, type);
      if (r.ownLimit) return fail("the design holds as many of the maker's own parts as it can");
      if (r.design === d) return fail(`${p.name} could not be replaced`);
      const after = r.design.parts.find((x) => x.id === p.id)!;
      const oldDef = getPart(p.type);
      const oldLabel = (pin: string) => (oldDef && resolvePins(oldDef, p.settings).find((x) => x.id === pin)?.label) ?? pin;
      const newDef = getPart(type)!;
      const newLabel = (pin: string) => resolvePins(newDef, after.settings).find((x) => x.id === pin)?.label ?? pin;
      const other = (wireId: string) => {
        const w = d.wires.find((x) => x.id === wireId)!;
        const far = w.a.part === p.id ? w.b : w.a;
        const fp = d.parts.find((x) => x.id === far.part);
        const fd = fp && getPart(fp.type);
        return `${fp?.name ?? far.part} ${(fd && resolvePins(fd, fp.settings).find((x) => x.id === far.pin)?.label) ?? far.pin}`;
      };
      const why = { "no-match": "the new part has no pin with that id or printed label", ambiguous: "that label is on more than one pin of the new part", duplicate: "it would repeat another wire" };
      b.notes.push(`Replaced ${p.name} (${p.type}) with ${after.name} (${type}); its settings are the new part's defaults.`);
      for (const k of r.kept) b.notes.push(`- kept: ${p.name} ${oldLabel(k.from)} → ${after.name} ${newLabel(k.to)} (by ${k.by === "id" ? "pin id" : "printed label"}; the wire goes to ${other(k.wireId)})`);
      for (const x of r.dropped) b.notes.push(`- dropped: the wire from ${p.name} ${oldLabel(x.pin)} to ${other(x.wireId)}: ${why[x.why]}`);
      for (const c of r.cablesDropped) b.notes.push(`- dropped: the cable on port ${c.port}: the new part has no port ${c.port}`);
      return r.design;
    }
    case "set_setting": {
      const p = findPart(d, refs, o.part);
      const settings = getPart(p.type)?.settings ?? [];
      const key = str(o.setting, "setting");
      const s = settings.find((x) => x.id === key) ?? settings.find((x) => x.label.toLowerCase() === key.toLowerCase());
      if (!s) return fail(`${p.name} has no setting "${key}"; its settings are: ${listed(settings.map((x) => x.id)) || "(none)"}`);
      const v = o.value;
      if (typeof v !== "boolean" && typeof v !== "number" && typeof v !== "string") return fail("value must be true/false, a number or a string");
      if (p.settings[s.id] === v) return d;
      const next = setSetting(d, p.id, s.id, v);
      if (next === d) {
        const allowed = s.type === "boolean" ? "true or false" : s.type === "number" ? `a number from ${s.min} to ${s.max} ${s.unit}` : `one of ${listed(s.options.map((x) => x.value))}`;
        return fail(`${p.name}'s setting ${s.id} takes ${allowed}`);
      }
      return next;
    }
    case "set_note": {
      const p = findPart(d, refs, o.part);
      if (typeof o.note !== "string") return fail("note must be a string (empty clears it)");
      return setPartNote(d, p.id, o.note);
    }
    case "set_color": {
      const p = findPart(d, refs, o.part);
      if (typeof o.color !== "string") return fail(`color must be one of ${PART_ACCENTS.join(", ")}, or "" to clear it`);
      const color = o.color.trim().toLowerCase();
      if (color !== "" && !isPartAccent(color)) return fail(`color "${o.color}" isn't one Vizio draws; use one of ${PART_ACCENTS.join(", ")}, or "" to clear it`);
      return setPartColor(d, p.id, color === "" ? null : color);
    }
    case "connect":
    case "disconnect": {
      const from = end(o.from, "from");
      const to = end(o.to, "to");
      const pa = findPart(d, refs, from.part);
      const pb = findPart(d, refs, to.part);
      const a = { part: pa.id, pin: findPin(pa, from.pin).id };
      const bb = { part: pb.id, pin: findPin(pb, to.pin).id };
      const same = (x: typeof a, y: typeof a) => x.part === y.part && x.pin === y.pin;
      const wire = d.wires.find((w) => (same(w.a, a) && same(w.b, bb)) || (same(w.a, bb) && same(w.b, a)));
      if (o.op === "disconnect") return wire ? deleteWire(d, wire.id) : fail(`no wire joins ${pa.name} ${from.pin} and ${pb.name} ${to.pin}`);
      if (wire) return d; // already wired: nothing to do, and not a mistake
      if (same(a, bb)) return fail("a pin can't be wired to itself");
      const r = addWire(d, a, bb);
      if (!r.wireId) return fail(r.atLimit ? "the design is at its limit of wires" : `${pa.name} ${from.pin} and ${pb.name} ${to.pin} can't be wired`);
      return r.design;
    }
    case "plug_cable": {
      const from = end(o.from, "from");
      const to = end(o.to, "to");
      const pa = findPart(d, refs, from.part);
      const pb = findPart(d, refs, to.part);
      const r = addCable(d, { part: pa.id, port: findPortId(pa, from.port) }, { part: pb.id, port: findPortId(pb, to.port) });
      if (!r.cableId) return fail(r.busy ? "one of those ports already has a cable; unplug it first" : r.atLimit ? "the design is at its limit of cables" : "a cable needs two ports on two different parts");
      return r.design;
    }
    case "unplug_cable": {
      const p = findPart(d, refs, o.part);
      const port = findPortId(p, o.port);
      const cable = d.cables.find((c) => [c.a, c.b].some((e) => e.part === p.id && e.port === port));
      return cable ? deleteCable(d, cable.id) : fail(`${p.name}'s port ${port} has no cable`);
    }
    default:
      return fail(`unknown op "${String(o.op)}"; the ops are ${OP_NAMES.join(", ")}`);
  }
}

/** Applies a batch to `design`, all or nothing. Never throws. */
export function applyOps(design: Design, ops: unknown): OpsResult {
  if (!Array.isArray(ops)) return { ok: false, errors: ["`ops` must be a list of operations"] };
  if (ops.length === 0) return { ok: false, errors: ["`ops` is empty"] };
  if (ops.length > MAX_OPS) return { ok: false, errors: [`at most ${MAX_OPS} operations in one batch; send the rest in another`] };
  const batch: Batch = { refs: new Map(), types: new Map(), notes: [] };
  const errors: string[] = [];
  let d = design;
  ops.forEach((raw, i) => {
    try {
      d = one(d, batch, raw);
    } catch (e) {
      if (!(e instanceof OpError)) throw e;
      errors.push(`#${i + 1}: ${e.message}`);
    }
  });
  return errors.length ? { ok: false, errors } : { ok: true, design: d, applied: ops.length, notes: batch.notes };
}
