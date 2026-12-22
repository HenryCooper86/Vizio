import { CodedError } from "./errors";
import { z } from "zod";
import { CATALOG, getPart } from "../parts/catalog";
import { CUSTOM_PARTS_PER_DESIGN, customPartDef, isCustomPartId, parseCustomPart, type CustomPartSpec } from "../parts/custom";
import { cableTypeById } from "../parts/ports";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PartDef, SettingValues } from "../parts/types";
import { MAX_CABLES, MAX_PARTS, MAX_WIRES, NAME_MAX, NOTE_MAX, PRICE_CNY_MAX, PRICE_MAX } from "./types";
import { isPartAccent } from "../parts/accents";
import { isJointId, takesJoint } from "./joint";
import { isInstalled } from "./installation";
import { cleanSpot } from "./pictureSpot";
import { cleanNote } from "./note";
import type { Cable, Wire, Design } from "./types";

const DAMAGED = "This design file is damaged or from a newer version of Vizio.";

const id = z.string().min(1).max(100);
const name = z.string().transform((s) => s.replace(/[\r\n\t\u2028\u2029]+/g, " ").trim().slice(0, NAME_MAX));
const coord = z.number().finite();
const pinRef = z.object({ part: id, pin: id });
const portRef = z.object({ part: id, port: id });

// A stale or damaged checklist mark drops only itself on load.
const mark = z.string().optional().catch(undefined);
function validateMark<T extends Cable | Wire>(c: T): T {
  if (c.installedFor !== undefined && !isInstalled(c)) delete c.installedFor;
  return c;
}
const body = {
  id,
  name,
  createdAt: z.string().max(100),
  updatedAt: z.string().max(100),
  parts: z
    .array(
      z.object({
        id,
        type: id,
        name,
        x: coord,
        y: coord,
        settings: z.record(z.string(), z.unknown()),
        // The maker's note and colour: checked below, so a bad one drops only itself.
        note: z.unknown().optional(),
        color: z.unknown().optional(),
        joint: z.unknown().optional(),
        picture: z.unknown().optional(),
        breadboard: z.unknown().optional(),
      }),
    )
    .max(MAX_PARTS),
  wires: z.array(z.object({ id, a: pinRef, b: pinRef, installedFor: mark }).transform(validateMark)).max(MAX_WIRES),
  prices: z.record(z.string(), z.number().finite().min(0).max(PRICE_MAX)),
  // Checked entry by entry below, so one bad value drops only itself.
  pricesCny: z.record(z.string(), z.unknown()).optional(),
  // The maker's own parts: each checked strictly by parseCustomPart below.
  customParts: z.array(z.unknown()).max(CUSTOM_PARTS_PER_DESIGN).optional(),
};

// Version 1 designs have no cables; they open as version 2 with none.
const schema = z.union([
  z.object({ schema: z.literal(2), ...body, cables: z.array(z.object({ id, a: portRef, b: portRef, installedFor: mark }).transform(validateMark)).max(MAX_CABLES) }),
  z.object({ schema: z.literal(1), ...body }).transform((v) => ({ ...v, schema: 2 as const, cables: [] as Cable[] })),
]);

export function newDesign(name = "Untitled robot"): Design {
  const now = new Date().toISOString();
  return {
    schema: 2,
    id: crypto.randomUUID(),
    name: name.trim().slice(0, NAME_MAX) || "Untitled robot",
    createdAt: now,
    updatedAt: now,
    parts: [],
    wires: [],
    cables: [],
    prices: {},
  };
}

/**
 * The own parts a design carries, checked: every one must be a valid spec
 * with its own id, or the design is damaged (it came from a newer Vizio, or
 * someone edited it by hand). Own parts are looked up here, never on this
 * device, so a design opens the same everywhere and a link can't lean on
 * parts it doesn't carry.
 */
function carriedParts(list: unknown[] | undefined): Map<string, { spec: CustomPartSpec; def: PartDef }> {
  const out = new Map<string, { spec: CustomPartSpec; def: PartDef }>();
  for (const raw of list ?? []) {
    const spec = parseCustomPart(raw);
    if (!spec || out.has(spec.id) || CATALOG.some((p) => p.id === spec.id)) throw new CodedError("design-damaged", DAMAGED);
    out.set(spec.id, { spec, def: customPartDef(spec) });
  }
  return out;
}

/** Parse untrusted data into a Design. Throws Error with a friendly message. */
export function parseDesign(raw: unknown): Design {
  const r = schema.safeParse(raw);
  if (!r.success) throw new CodedError("design-damaged", DAMAGED);
  const d = r.data;
  const carried = carriedParts(d.customParts);
  // An own part's id is looked up in what the design carries, never in this
  // device's library or the open design; anything else as everywhere else.
  const lookup = (type: string): PartDef | undefined => (isCustomPartId(type) ? carried.get(type)?.def : getPart(type));

  const partIds = new Set<string>();
  const pinsByPart = new Map<string, Set<string>>();
  const portPinsByPart = new Map<string, Set<string>>(); // line pins inside ports: no wire may end on them
  const portsByPart = new Map<string, Set<string>>();
  const parts = d.parts.map((p) => {
    if (partIds.has(p.id)) throw new CodedError("design-damaged", DAMAGED);
    partIds.add(p.id);
    const def = lookup(p.type);
    if (!def) throw new CodedError("unknown-part", `This design uses a part Vizio doesn't know: ${p.type.slice(0, 40)}.`, { type: p.type.slice(0, 40) });
    // Keep only known settings of the right type and range; others take defaults.
    const settings: SettingValues = defaultSettings(def);
    for (const s of def.settings ?? []) {
      const v = p.settings[s.id];
      if (s.type === "boolean" && typeof v === "boolean") settings[s.id] = v;
      else if (s.type === "number" && typeof v === "number" && Number.isFinite(v) && v >= s.min && v <= s.max) settings[s.id] = v;
      else if (s.type === "choice" && typeof v === "string" && s.options.some((o) => o.value === v)) settings[s.id] = v;
    }
    const resolved = resolvePins(def, settings);
    pinsByPart.set(p.id, new Set(resolved.map((x) => x.id)));
    portPinsByPart.set(p.id, new Set(resolved.filter((x) => x.port).map((x) => x.id)));
    portsByPart.set(p.id, new Set((def.ports ?? []).map((x) => x.id)));
    const { note: rawNote, color: rawColor, joint: rawJoint, picture: rawSpot, breadboard: rawBread, ...kept } = p;
    const picture = cleanSpot(rawSpot);
    const breadboard = cleanSpot(rawBread);
    const joint = takesJoint(p.type) && isJointId(rawJoint) ? rawJoint : null;
    const note = cleanNote(rawNote);
    return { ...kept, name: p.name || def.name, settings, ...(note ? { note } : {}), ...(isPartAccent(rawColor) ? { color: rawColor } : {}), ...(joint ? { joint } : {}), ...(picture ? { picture } : {}), ...(breadboard ? { breadboard } : {}) };
  });

  const wireIds = new Set<string>();
  const pairs = new Set<string>();
  const wires = d.wires.filter((w) => {
    if (wireIds.has(w.id)) throw new CodedError("design-damaged", DAMAGED);
    wireIds.add(w.id);
    for (const end of [w.a, w.b]) {
      if (!pinsByPart.get(end.part)?.has(end.pin)) throw new CodedError("design-damaged", DAMAGED);
      if (portPinsByPart.get(end.part)?.has(end.pin)) throw new CodedError("design-damaged", DAMAGED);
    }
    // A pin wired to itself, or a second wire between the same two pins, does
    // nothing: drop it, as addWire would never have made it.
    const ends = [`${w.a.part}\0${w.a.pin}`, `${w.b.part}\0${w.b.pin}`].sort();
    if (ends[0] === ends[1]) return false;
    const pair = ends.join("\0\0");
    if (pairs.has(pair)) return false;
    pairs.add(pair);
    return true;
  });

  // Cables join ports that exist on two different parts; each port takes one cable.
  const cableIds = new Set<string>();
  const usedPorts = new Set<string>();
  for (const c of d.cables) {
    if (cableIds.has(c.id) || wireIds.has(c.id)) throw new CodedError("design-damaged", DAMAGED);
    cableIds.add(c.id);
    const keys = [c.a, c.b].map((end) => {
      if (!portsByPart.get(end.part)?.has(end.port)) throw new CodedError("design-damaged", DAMAGED);
      return `${end.part}\0${end.port}`;
    });
    // As addCable: never two ports of one part (an STS3215's bus1 to its own bus2).
    if (c.a.part === c.b.part) throw new CodedError("design-damaged", DAMAGED);
    for (const k of keys) {
      if (usedPorts.has(k)) throw new CodedError("design-damaged", DAMAGED);
      usedPorts.add(k);
    }
  }

  // Prices for an own part count only while the design places it (its copy goes otherwise).
  const placed = new Set(parts.map((p) => p.type));
  const priced = (type: string) => (isCustomPartId(type) ? placed.has(type) : !!getPart(type) || !!cableTypeById(type));
  const prices: Record<string, number> = {};
  for (const [type, v] of Object.entries(d.prices)) {
    if (priced(type)) prices[type] = v;
  }

  const pricesCny: Record<string, number> = {};
  for (const [type, v] of Object.entries(d.pricesCny ?? {})) {
    if (
      priced(type) &&
      typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= PRICE_CNY_MAX
    ) pricesCny[type] = v;
  }

  // Only the own parts the design places travel with it, in the order it first places them.
  const used = [...placed].flatMap((type) => {
    const c = carried.get(type);
    return c ? [c.spec] : [];
  });

  const { pricesCny: _drop, customParts: _carried, ...rest } = d;
  return {
    ...rest,
    name: d.name || "Untitled robot",
    parts,
    wires,
    prices,
    ...(Object.keys(pricesCny).length > 0 ? { pricesCny } : {}),
    ...(used.length > 0 ? { customParts: used } : {}),
  };
}
