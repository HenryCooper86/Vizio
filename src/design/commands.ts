import { isPartAccent, type PartAccent } from "../parts/accents";
import { getPart } from "../parts/catalog";
import { CUSTOM_PARTS_PER_DESIGN, isCustomPartId, sameSpec, type CustomPartSpec } from "../parts/custom";
import { customPartSpec } from "../parts/customRegistry";
import { cableTypeById } from "../parts/ports";
import { defaultSettings, resolvePins } from "../parts/types";
import type { Currency, PinDef } from "../parts/types";
import type { ErrorCode } from "./errors";
import { isJointId, takesJoint, type JointId } from "./joint";
import { installationStamp, isInstalled } from "./installation";
import { cleanNote } from "./note";
import { cleanSpot, sameSpot, type PictureSpot } from "./pictureSpot";
import { MAX_CABLES, MAX_PARTS, MAX_WIRES, NAME_MAX, PRICE_CNY_MAX, PRICE_MAX } from "./types";
import type { Cable, Wire, Design, PinRef, PlacedPart, PortRef } from "./types";

export const PARTS_LIMIT_MESSAGE = `This design has reached the limit of ${MAX_PARTS} parts.`;
export const WIRES_LIMIT_MESSAGE = `This design has reached the limit of ${MAX_WIRES} wires.`;
export const CABLES_LIMIT_MESSAGE = `This design has reached the limit of ${MAX_CABLES} cables.`;
export const OWN_PARTS_LIMIT_MESSAGE = `This design has reached the limit of ${CUSTOM_PARTS_PER_DESIGN} of your own parts.`;

const touch = (d: Design, patch: Partial<Design>): Design => ({
  ...d,
  ...patch,
  updatedAt: new Date().toISOString(),
});

/** Mark or reopen a physical connection as a normal, undoable design edit. */
export function setInstalled(d: Design, id: string, installed: boolean): Design {
  const update = <T extends Wire | Cable>(items: T[]): T[] => {
    const item = items.find((c) => c.id === id);
    if (!item || isInstalled(item) === installed) return items;
    const next = { ...item };
    if (installed) next.installedFor = installationStamp(item);
    else delete next.installedFor;
    return items.map((c) => c === item ? next : c);
  };
  const wires = update(d.wires);
  const cables = update(d.cables);
  return wires === d.wires && cables === d.cables ? d : touch(d, { wires, cables });
}

function uniqueName(d: Design, type: string, base: string): string {
  const taken = new Set(d.parts.filter((p) => p.type === type).map((p) => p.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/**
 * The design's own parts with `type`'s copy added when it is one the design
 * doesn't carry yet (the copy getPart finds: the library's), or null when the
 * design already carries CUSTOM_PARTS_PER_DESIGN others. Catalog types leave
 * the list as it is.
 */
function carrying(d: Design, type: string): CustomPartSpec[] | undefined | null {
  if (!isCustomPartId(type) || d.customParts?.some((s) => s.id === type)) return d.customParts;
  const spec = customPartSpec(type);
  if (!spec) throw new Error(`Unknown part: ${type}`);
  if ((d.customParts?.length ?? 0) >= CUSTOM_PARTS_PER_DESIGN) return null;
  return [...(d.customParts ?? []), spec];
}

/** The design's own parts, less any it no longer places. */
function prune(parts: PlacedPart[], specs: CustomPartSpec[] | undefined): Partial<Design> {
  if (!specs) return {};
  const placed = new Set(parts.map((p) => p.type));
  const kept = specs.filter((s) => placed.has(s.id));
  return { customParts: kept.length ? kept : undefined };
}

/** A patch without keys set to undefined, so a design never holds `customParts: undefined`. */
function clean(d: Design): Design {
  if (d.customParts !== undefined) return d;
  const { customParts: _gone, ...rest } = d;
  return rest;
}

/**
 * Adds a part; at MAX_PARTS it returns the same design and no part id. An own
 * part brings its copy into the design; at CUSTOM_PARTS_PER_DESIGN different
 * own parts a new one returns the same design with `ownLimit` set.
 */
export function addPart(
  d: Design,
  type: string,
  at: { x: number; y: number },
): { design: Design; partId: string | null; ownLimit?: true } {
  const def = getPart(type);
  if (!def) throw new Error(`Unknown part: ${type}`);
  if (d.parts.length >= MAX_PARTS) return { design: d, partId: null };
  const customParts = carrying(d, type);
  if (customParts === null) return { design: d, partId: null, ownLimit: true };
  const part: PlacedPart = {
    id: crypto.randomUUID(),
    type,
    name: uniqueName(d, type, def.name),
    x: at.x,
    y: at.y,
    settings: defaultSettings(def),
  };
  return {
    design: touch(d, { parts: [...d.parts, part], ...(customParts ? { customParts } : {}) }),
    partId: part.id,
  };
}

export function movePart(d: Design, partId: string, to: { x: number; y: number }): Design {
  const p = d.parts.find((x) => x.id === partId);
  if (!p || !Number.isFinite(to.x) || !Number.isFinite(to.y)) return d;
  if (p.x === to.x && p.y === to.y) return d;
  return touch(d, {
    parts: d.parts.map((x) => (x.id === partId ? { ...x, x: to.x, y: to.y } : x)),
  });
}

/** The Picture view's two drawings, each with its own places: the real parts (R186) and the breadboard (R187). */
export type PictureLayout = "picture" | "breadboard";

/**
 * Puts parts where the maker wants them in the Picture view (R186) or on its
 * breadboard (R187), whose places are apart from the diagram's and from each
 * other's. Parts not in `spots` keep what they have.
 */
export function placeInPicture(d: Design, spots: ReadonlyMap<string, PictureSpot>, view: PictureLayout = "picture"): Design {
  let changed = false;
  const parts = d.parts.map((p) => {
    const spot = cleanSpot(spots.get(p.id));
    const was = p[view];
    if (!spot || (was && sameSpot(was, spot))) return p;
    changed = true;
    return { ...p, [view]: spot };
  });
  return changed ? touch(d, { parts }) : d;
}

/** Gives the Picture view's layout, or its breadboard's, back to Vizio. */
export function tidyPicture(d: Design, view: PictureLayout = "picture"): Design {
  if (!d.parts.some((p) => p[view])) return d;
  return touch(d, {
    parts: d.parts.map((p) => {
      const { [view]: _gone, ...rest } = p;
      return rest;
    }),
  });
}

const cleanName = (s: string) => s.trim().slice(0, NAME_MAX).trim();

export function renamePart(d: Design, partId: string, name: string): Design {
  const n = cleanName(name);
  const p = d.parts.find((x) => x.id === partId);
  if (!n || !p || p.name === n) return d;
  return touch(d, { parts: d.parts.map((x) => (x.id === partId ? { ...x, name: n } : x)) });
}

/** Sets or clears (blank) the maker's note on a part. */
export function setPartNote(d: Design, partId: string, text: string): Design {
  const note = cleanNote(text);
  const p = d.parts.find((x) => x.id === partId);
  if (!p || (p.note ?? "") === note) return d;
  return touch(d, {
    parts: d.parts.map((x) => {
      if (x.id !== partId) return x;
      const { note: _old, ...rest } = x;
      return note ? { ...rest, note } : rest;
    }),
  });
}

/** Gives a part the maker's colour, or (null) its kind's colour back. */
export function setPartColor(d: Design, partId: string, color: PartAccent | null): Design {
  const p = d.parts.find((x) => x.id === partId);
  if (!p || (p.color ?? null) === color || (color !== null && !isPartAccent(color))) return d;
  return touch(d, {
    parts: d.parts.map((x) => {
      if (x.id !== partId) return x;
      const { color: _old, ...rest } = x;
      return color ? { ...rest, color } : rest;
    }),
  });
}

/** Says which joint of the 3D arm a hobby servo stands for, or (null) none. */
export function setPartJoint(d: Design, partId: string, joint: JointId | null): Design {
  const p = d.parts.find((x) => x.id === partId);
  if (!p || !takesJoint(p.type) || (p.joint ?? null) === joint || (joint !== null && !isJointId(joint))) return d;
  return touch(d, {
    parts: d.parts.map((x) => {
      if (x.id !== partId) return x;
      const { joint: _old, ...rest } = x;
      return joint ? { ...rest, joint } : rest;
    }),
  });
}

export function renameDesign(d: Design, name: string): Design {
  const n = cleanName(name);
  if (!n || d.name === n) return d;
  return touch(d, { name: n });
}

/** Copies a part; for a missing part, or at MAX_PARTS, it returns the same design and no part id. */
export function duplicatePart(d: Design, partId: string): { design: Design; partId: string | null } {
  const p = d.parts.find((x) => x.id === partId);
  if (!p || d.parts.length >= MAX_PARTS) return { design: d, partId: null };
  const def = getPart(p.type);
  // A copy is another servo, not the same joint again; the Picture view finds it a place of its own.
  const { joint: _joint, picture: _picture, breadboard: _breadboard, ...rest } = p;
  const copy: PlacedPart = {
    ...rest,
    id: crypto.randomUUID(),
    name: uniqueName(d, p.type, def?.name ?? p.name),
    x: p.x + 24,
    y: p.y + 24,
    settings: { ...p.settings },
  };
  return { design: touch(d, { parts: [...d.parts, copy] }), partId: copy.id };
}

/** Removes a part with its wires and cables; the last of an own part takes the design's copy with it. */
export function deletePart(d: Design, partId: string): Design {
  if (!d.parts.some((p) => p.id === partId)) return d;
  const parts = d.parts.filter((p) => p.id !== partId);
  return clean(
    touch(d, {
      parts,
      wires: d.wires.filter((w) => w.a.part !== partId && w.b.part !== partId),
      cables: d.cables.filter((c) => c.a.part !== partId && c.b.part !== partId),
      ...prune(parts, d.customParts),
    }),
  );
}

/**
 * Replaces the design's copy of an own part with `spec` (the maker edited it
 * in the library). Wires on pins the new version no longer has go, as the
 * pins do; a part's name that was the old part name follows the new one. A
 * design that doesn't carry the part, or carries this version already, is
 * returned as it is.
 */
export function updateCustomPart(d: Design, spec: CustomPartSpec): Design {
  const old = d.customParts?.find((s) => s.id === spec.id);
  if (!old || sameSpec(old, spec)) return d;
  const pins = new Set(spec.pins.map((p) => p.id));
  const mine = new Set(d.parts.filter((p) => p.type === spec.id).map((p) => p.id));
  const keeps = (end: PinRef) => !mine.has(end.part) || pins.has(end.pin);
  // "Name" and "Name 2" (as addPart numbers them) follow a new part name; a name the maker gave stays.
  const follow = (name: string): string => {
    if (name === old.name) return spec.name;
    const n = name.startsWith(`${old.name} `) ? name.slice(old.name.length + 1) : "";
    return /^\d+$/.test(n) ? cleanName(`${spec.name} ${n}`) : name;
  };
  const renamed = old.name === spec.name ? d.parts : d.parts.map((p) => (p.type === spec.id ? { ...p, name: follow(p.name) } : p));
  return touch(d, {
    parts: renamed,
    wires: d.wires.filter((w) => keeps(w.a) && keeps(w.b)),
    customParts: d.customParts!.map((s) => (s.id === spec.id ? spec : s)),
  });
}

/** A wire end `replacePart` moved: the old pin's id and the new part's pin it now ends on. */
export type ReattachedEnd = { wireId: string; from: string; to: string; by: "id" | "label" };
/**
 * A wire `replacePart` dropped, with the old pin it ended on: `no-match` (no
 * pin of that id or printed label), `ambiguous` (the label names pins the new
 * part doesn't join inside), `duplicate` (it would repeat another wire, or join
 * a pin to itself).
 */
export type DroppedEnd = { wireId: string; pin: string; why: "no-match" | "ambiguous" | "duplicate" };
export type ReplaceResult = {
  design: Design;
  kept: ReattachedEnd[];
  dropped: DroppedEnd[];
  cablesKept: string[];
  cablesDropped: { cableId: string; port: string }[];
  /** The new type is an own part, and the design holds as many others as it can: nothing changed. */
  ownLimit?: true;
};

/**
 * Puts another type of part in a placed part's place, under the same id, so
 * its wires, cables, note and colour stay with it. The settings become the new
 * type's defaults. Its name follows the new type unless the maker gave it one
 * (a name addPart chose, "Name" or "Name 2", follows). Its places in the
 * Picture view and on the breadboard go, since its shape is another's: Vizio
 * lays it out there until the maker moves it. A joint goes unless the new type
 * takes one.
 *
 * Each wire on the part moves to the new part's pin with the same id, else the
 * one with the same printed label, exactly as printed (case and all). When
 * either type is one of the maker's own parts, only the label counts: an own
 * part's pin ids (p1, p2, …) are its list's order. Where that label is on
 * more than one pin, the first is taken only when the part joins them all
 * inside (its grounds); otherwise the wire goes. Never by position: a wire on
 * the wrong pin is the worst thing this app can do. A cable stays where the
 * new part has a port of the same id. A missing part, an unknown type or the
 * same type returns the same design.
 */
export function replacePart(d: Design, partId: string, type: string): ReplaceResult {
  const none: ReplaceResult = { design: d, kept: [], dropped: [], cablesKept: [], cablesDropped: [] };
  const p = d.parts.find((x) => x.id === partId);
  const oldDef = p && getPart(p.type);
  const def = getPart(type);
  if (!p || !def || p.type === type) return none;
  const customParts = carrying(d, type);
  if (customParts === null) return { ...none, ownLimit: true };

  const settings = defaultSettings(def);
  const oldPins = oldDef ? resolvePins(oldDef, p.settings) : [];
  const newPins = resolvePins(def, settings).filter((x) => !x.port);
  const tiedTogether = (ids: string[]) => (def.ties ?? []).some((t) => ids.every((id) => t.includes(id)));
  // An own part's pin ids are only places in its list (p1, p2, …), so they say nothing about another part's.
  const idsMean = !isCustomPartId(p.type) && !isCustomPartId(type);
  const moveEnd = (pin: string): { to: string; by: "id" | "label" } | { why: "no-match" | "ambiguous" } => {
    if (idsMean && newPins.some((x) => x.id === pin)) return { to: pin, by: "id" };
    const label = oldPins.find((x) => x.id === pin)?.label;
    const hits = label === undefined ? [] : newPins.filter((x) => x.label === label);
    if (!hits.length) return { why: "no-match" };
    if (hits.length > 1 && !tiedTogether(hits.map((x) => x.id))) return { why: "ambiguous" };
    return { to: hits[0]!.id, by: "label" };
  };

  const kept: ReattachedEnd[] = [];
  const dropped: DroppedEnd[] = [];
  const wires: Wire[] = [];
  const seen = new Set<string>();
  const key = (a: PinRef, b: PinRef) => [`${a.part}\u0000${a.pin}`, `${b.part}\u0000${b.pin}`].sort().join("\u0000\u0000");
  // Wires off the part first, so a moved wire that repeats one of them is the one that goes.
  for (const w of d.wires) if (w.a.part !== partId && w.b.part !== partId) seen.add(key(w.a, w.b));
  for (const w of d.wires) {
    if (w.a.part !== partId && w.b.part !== partId) {
      wires.push(w);
      continue;
    }
    const ends: PinRef[] = [];
    const moves: ReattachedEnd[] = [];
    let lost: DroppedEnd | null = null;
    for (const end of [w.a, w.b]) {
      if (end.part !== partId) {
        ends.push(end);
        continue;
      }
      const m = moveEnd(end.pin);
      if ("why" in m) {
        lost ??= { wireId: w.id, pin: end.pin, why: m.why };
        ends.push(end);
      } else {
        ends.push({ part: partId, pin: m.to });
        moves.push({ wireId: w.id, from: end.pin, to: m.to, by: m.by });
      }
    }
    if (lost) {
      dropped.push(lost);
      continue;
    }
    const [a, b] = ends as [PinRef, PinRef];
    const k = key(a, b);
    if (same(a, b) || seen.has(k)) {
      dropped.push({ wireId: w.id, pin: w.a.part === partId ? w.a.pin : w.b.pin, why: "duplicate" });
      continue;
    }
    seen.add(k);
    kept.push(...moves);
    wires.push(moves.length ? { ...w, a, b } : w);
  }

  const ports = new Set((def.ports ?? []).map((x) => x.id));
  const cablesKept: string[] = [];
  const cablesDropped: { cableId: string; port: string }[] = [];
  const cables = d.cables.filter((c) => {
    const mine = [c.a, c.b].find((e) => e.part === partId);
    if (!mine) return true;
    if (ports.has(mine.port)) {
      cablesKept.push(c.id);
      return true;
    }
    cablesDropped.push({ cableId: c.id, port: mine.port });
    return false;
  });

  // "Name" and "Name 2", as addPart numbers them, follow the new type; a name the maker gave stays.
  const oldName = oldDef?.name;
  const tail = oldName && p.name.startsWith(`${oldName} `) ? p.name.slice(oldName.length + 1) : "";
  const chosen = p.name === oldName || /^\d+$/.test(tail);
  const others = { ...d, parts: d.parts.filter((x) => x.id !== partId) };
  const { picture: _picture, breadboard: _breadboard, joint, ...rest } = p;
  const next: PlacedPart = {
    ...rest,
    type,
    name: chosen ? uniqueName(others, type, def.name) : p.name,
    settings,
    ...(joint !== undefined && takesJoint(type) ? { joint } : {}),
  };
  const parts = d.parts.map((x) => (x.id === partId ? next : x));
  const design = clean(touch(d, { parts, wires, cables, ...(customParts ? { customParts } : {}), ...prune(parts, customParts ?? d.customParts) }));
  return { design, kept, dropped, cablesKept, cablesDropped };
}

/** The pin a reference names, or undefined when the part or pin is gone. */
function findPinDef(d: Design, ref: PinRef): PinDef | undefined {
  const p = d.parts.find((x) => x.id === ref.part);
  const def = p && getPart(p.type);
  if (!p || !def) return undefined;
  return resolvePins(def, p.settings).find((pin) => pin.id === ref.pin);
}

const same = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;

/**
 * Adds a wire. Self-wires, missing pins and duplicates return the same design
 * and no wire id; so does a new wire at MAX_WIRES, with `atLimit` set.
 */
export function addWire(
  d: Design,
  a: PinRef,
  b: PinRef,
): { design: Design; wireId: string | null; atLimit?: true } {
  if (same(a, b)) return { design: d, wireId: null };
  const pa = findPinDef(d, a);
  const pb = findPinDef(d, b);
  if (!pa || !pb) return { design: d, wireId: null };
  if (pa.port || pb.port) return { design: d, wireId: null }; // ports take cables, not wires
  if (d.wires.some((w) => (same(w.a, a) && same(w.b, b)) || (same(w.a, b) && same(w.b, a)))) {
    return { design: d, wireId: null };
  }
  if (d.wires.length >= MAX_WIRES) return { design: d, wireId: null, atLimit: true };
  const wire = {
    id: crypto.randomUUID(),
    a: { part: a.part, pin: a.pin },
    b: { part: b.part, pin: b.pin },
  };
  return { design: touch(d, { wires: [...d.wires, wire] }), wireId: wire.id };
}

export function deleteWire(d: Design, wireId: string): Design {
  if (!d.wires.some((w) => w.id === wireId)) return d;
  return touch(d, { wires: d.wires.filter((w) => w.id !== wireId) });
}

function portExists(d: Design, ref: PortRef): boolean {
  const p = d.parts.find((x) => x.id === ref.part);
  return !!getPart(p?.type ?? "")?.ports?.some((x) => x.id === ref.port);
}

const samePort = (a: PortRef, b: PortRef) => a.part === b.part && a.port === b.port;

/**
 * Adds a cable. A missing port, the same port twice, or two ports on one part
 * return the same design and no cable id. A port that already has a cable
 * sets `busy`; a new cable at MAX_CABLES sets `atLimit`. A plug that does not
 * fit is allowed: warnings never block.
 */
export function addCable(
  d: Design,
  a: PortRef,
  b: PortRef,
): { design: Design; cableId: string | null; atLimit?: true; busy?: true } {
  if (a.part === b.part || !portExists(d, a) || !portExists(d, b)) {
    return { design: d, cableId: null };
  }
  if (d.cables.some((c) => [c.a, c.b].some((e) => samePort(e, a) || samePort(e, b)))) {
    return { design: d, cableId: null, busy: true };
  }
  if (d.cables.length >= MAX_CABLES) return { design: d, cableId: null, atLimit: true };
  const cable = {
    id: crypto.randomUUID(),
    a: { part: a.part, port: a.port },
    b: { part: b.part, port: b.port },
  };
  return { design: touch(d, { cables: [...d.cables, cable] }), cableId: cable.id };
}

export function deleteCable(d: Design, cableId: string): Design {
  if (!d.cables.some((c) => c.id === cableId)) return d;
  return touch(d, { cables: d.cables.filter((c) => c.id !== cableId) });
}

export function setSetting(
  d: Design,
  partId: string,
  key: string,
  value: boolean | number | string,
): Design {
  const p = d.parts.find((x) => x.id === partId);
  const def = p && getPart(p.type);
  const s = def?.settings?.find((x) => x.id === key);
  if (!p || !s) return d;
  const ok =
    (s.type === "boolean" && typeof value === "boolean") ||
    (s.type === "number" &&
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= s.min &&
      value <= s.max) ||
    (s.type === "choice" && typeof value === "string" && s.options.some((o) => o.value === value));
  if (!ok || p.settings[key] === value) return d;
  return touch(d, {
    parts: d.parts.map((x) =>
      x.id === partId ? { ...x, settings: { ...x.settings, [key]: value } } : x,
    ),
  });
}

export function setPrice(
  d: Design,
  type: string,
  input: string,
  currency: Currency = "usd",
): { design: Design; error: string | null; errorCode?: ErrorCode } {
  const cny = currency === "cny";
  const error = cny ? "Enter a price between ¥0 and ¥100,000." : "Enter a price between $0 and $10,000.";
  const errorCode: ErrorCode = cny ? "price-cny" : "price-usd";
  const text = input.trim();
  if (!getPart(type) && !cableTypeById(type)) return { design: d, error, errorCode };
  const field = cny ? "pricesCny" : "prices";
  const current = (cny ? d.pricesCny : d.prices) ?? {};
  if (text === "") {
    if (!(type in current)) return { design: d, error: null };
    const rest = { ...current };
    delete rest[type];
    // An empty ¥ map is left out of the design altogether.
    if (cny && Object.keys(rest).length === 0) {
      const { pricesCny: _gone, ...without } = d;
      return { design: touch(without as Design, {}), error: null };
    }
    return { design: touch(d, { [field]: rest }), error: null };
  }
  const n = cny
    ? /^\d+$/.test(text) ? Number(text) : NaN
    : /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > (cny ? PRICE_CNY_MAX : PRICE_MAX)) return { design: d, error, errorCode };
  const value = cny ? n : Math.round(n * 100) / 100;
  if (current[type] === value) return { design: d, error: null };
  return { design: touch(d, { [field]: { ...current, [type]: value } }), error: null };
}
