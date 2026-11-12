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

import { addCable, addPart, addWire, deleteCable, deletePart, deleteWire, renamePart, setPartNote, setSetting } from "../design/commands";
import { MAX_PARTS, type Design, type PlacedPart } from "../design/types";
import { getPart } from "../parts/catalog";
import { resolvePins, type PinDef } from "../parts/types";
import { partBox } from "../ui/layout";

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
  | { op: "unplug_cable"; part: string; port: string };

export const OP_NAMES = ["add_part", "remove_part", "rename_part", "set_setting", "set_note", "connect", "disconnect", "plug_cable", "unplug_cable"] as const;

export type OpsResult = { ok: true; design: Design; applied: number } | { ok: false; errors: string[] };

class OpError extends Error {}
const fail = (message: string): never => {
  throw new OpError(message);
};

const str = (v: unknown, what: string): string => (typeof v === "string" && v.trim() ? v.trim() : fail(`${what} must be a non-empty string`));
const listed = (items: string[], max = 40) => (items.length > max ? `${items.slice(0, max).join(", ")}, …` : items.join(", "));

/** The part a name means: a ref from this batch, an id, then an exact name, then a name whatever its case. */
function findPart(d: Design, refs: Map<string, string>, raw: unknown): PlacedPart {
  const key = str(raw, "part");
  const byId = d.parts.find((p) => p.id === (refs.get(key) ?? key));
  if (byId) return byId;
  let hits = d.parts.filter((p) => p.name === key);
  if (!hits.length) hits = d.parts.filter((p) => p.name.toLowerCase() === key.toLowerCase());
  if (hits.length === 1) return hits[0]!;
  if (hits.length > 1) return fail(`"${key}" names ${hits.length} parts; use the part's id from get_design (${listed(hits.map((p) => p.id))})`);
  return fail(`no part "${key}" in the design; the parts are: ${listed(d.parts.map((p) => p.name)) || "(none)"}`);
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

const GAP = 40;
const STEP = 40;

/** A clear spot for a new part: beside `near`, else to the right of everything, walking down until nothing overlaps. */
function spotFor(d: Design, type: string, near: PlacedPart | undefined): { x: number; y: number } {
  const boxes = d.parts.map((p) => ({ x: p.x, y: p.y, ...partBox(p) }));
  const size = partBox({ id: "", type, name: "", x: 0, y: 0, settings: {} });
  const nearBox = near && boxes[d.parts.indexOf(near)];
  const right = boxes.length ? Math.max(...boxes.map((b) => b.x + b.width)) : 0;
  const top = boxes.length ? Math.min(...boxes.map((b) => b.y)) : 0;
  const start = nearBox ? { x: nearBox.x + nearBox.width + 3 * GAP, y: nearBox.y } : { x: boxes.length ? right + 3 * GAP : 0, y: top };
  const clear = (x: number, y: number) =>
    !boxes.some((o) => x < o.x + o.width + GAP && x + size.width + GAP > o.x && y < o.y + o.height + GAP && y + size.height + GAP > o.y);
  const snap = (n: number) => Math.round(n / 10) * 10;
  for (let col = 0; col < 6; col++)
    for (let row = 0; row < 60; row++) {
      const x = snap(start.x + col * (size.width + 3 * GAP));
      const y = snap(start.y + row * STEP);
      if (clear(x, y)) return { x, y };
    }
  return { x: snap(start.x), y: snap(start.y) };
}

function one(d: Design, refs: Map<string, string>, raw: unknown): Design {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("each operation must be an object with an `op`");
  const o = raw as Record<string, unknown>;
  const end = (v: unknown, what: string): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(`${what} must be an object`);
  switch (o.op) {
    case "add_part": {
      const type = str(o.type, "type");
      const def = getPart(type);
      if (!def) return fail(`unknown part type "${type}"; use an id from search_parts`);
      if (d.parts.length >= MAX_PARTS) return fail(`the design is at its limit of ${MAX_PARTS} parts`);
      const near = o.near === undefined ? undefined : findPart(d, refs, o.near);
      const r = addPart(d, type, spotFor(d, type, near));
      if (!r.partId) return fail(r.ownLimit ? "the design holds as many of the maker's own parts as it can" : "the part could not be added");
      let next = r.design;
      if (o.name !== undefined) next = renamePart(next, r.partId, str(o.name, "name"));
      if (o.ref !== undefined) {
        const ref = str(o.ref, "ref");
        if (refs.has(ref)) return fail(`ref "${ref}" is used twice in this batch`);
        refs.set(ref, r.partId);
      }
      return next;
    }
    case "remove_part":
      return deletePart(d, findPart(d, refs, o.part).id);
    case "rename_part": {
      const p = findPart(d, refs, o.part);
      const next = renamePart(d, p.id, str(o.name, "name"));
      return next;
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
    case "connect":
    case "disconnect": {
      const from = end(o.from, "from");
      const to = end(o.to, "to");
      const pa = findPart(d, refs, from.part);
      const pb = findPart(d, refs, to.part);
      const a = { part: pa.id, pin: findPin(pa, from.pin).id };
      const b = { part: pb.id, pin: findPin(pb, to.pin).id };
      const same = (x: typeof a, y: typeof a) => x.part === y.part && x.pin === y.pin;
      const wire = d.wires.find((w) => (same(w.a, a) && same(w.b, b)) || (same(w.a, b) && same(w.b, a)));
      if (o.op === "disconnect") return wire ? deleteWire(d, wire.id) : fail(`no wire joins ${pa.name} ${from.pin} and ${pb.name} ${to.pin}`);
      if (wire) return d; // already wired: nothing to do, and not a mistake
      if (same(a, b)) return fail("a pin can't be wired to itself");
      const r = addWire(d, a, b);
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
  const refs = new Map<string, string>();
  const errors: string[] = [];
  let d = design;
  ops.forEach((raw, i) => {
    try {
      d = one(d, refs, raw);
    } catch (e) {
      if (!(e instanceof OpError)) throw e;
      errors.push(`#${i + 1}: ${e.message}`);
    }
  });
  return errors.length ? { ok: false, errors } : { ok: true, design: d, applied: ops.length };
}
