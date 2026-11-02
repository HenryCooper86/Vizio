import { z } from "zod";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { SettingValues } from "../parts/types";
import { NAME_MAX, PRICE_MAX } from "./types";
import type { Design } from "./types";

const DAMAGED = "This design file is damaged or from a newer version of Vizio.";
const MAX_PARTS = 500;
const MAX_WIRES = 2000;

const id = z.string().min(1).max(100);
const name = z.string().transform((s) => s.trim().slice(0, NAME_MAX));
const coord = z.number().finite();
const pinRef = z.object({ part: id, pin: id });

const schema = z.object({
  schema: z.literal(1),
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
      }),
    )
    .max(MAX_PARTS),
  wires: z.array(z.object({ id, a: pinRef, b: pinRef })).max(MAX_WIRES),
  prices: z.record(z.string(), z.number().finite().min(0).max(PRICE_MAX)),
});

export function newDesign(name = "Untitled robot"): Design {
  const now = new Date().toISOString();
  return {
    schema: 1,
    id: crypto.randomUUID(),
    name: name.trim().slice(0, NAME_MAX) || "Untitled robot",
    createdAt: now,
    updatedAt: now,
    parts: [],
    wires: [],
    prices: {},
  };
}

/** Parse untrusted data into a Design. Throws Error with a friendly message. */
export function parseDesign(raw: unknown): Design {
  const r = schema.safeParse(raw);
  if (!r.success) throw new Error(DAMAGED);
  const d = r.data;

  const partIds = new Set<string>();
  const pinsByPart = new Map<string, Set<string>>();
  const parts = d.parts.map((p) => {
    if (partIds.has(p.id)) throw new Error(DAMAGED);
    partIds.add(p.id);
    const def = getPart(p.type);
    if (!def) throw new Error(`This design uses a part Vizio doesn't know: ${p.type.slice(0, 40)}.`);
    // Keep only known settings of the right type and range; others take defaults.
    const settings: SettingValues = defaultSettings(def);
    for (const s of def.settings ?? []) {
      const v = p.settings[s.id];
      if (s.type === "boolean" && typeof v === "boolean") settings[s.id] = v;
      else if (s.type === "number" && typeof v === "number" && Number.isFinite(v) && v >= s.min && v <= s.max) settings[s.id] = v;
      else if (s.type === "choice" && typeof v === "string" && s.options.some((o) => o.value === v)) settings[s.id] = v;
    }
    pinsByPart.set(p.id, new Set(resolvePins(def, settings).map((x) => x.id)));
    return { ...p, name: p.name || def.name, settings };
  });

  const wireIds = new Set<string>();
  for (const w of d.wires) {
    if (wireIds.has(w.id)) throw new Error(DAMAGED);
    wireIds.add(w.id);
    for (const end of [w.a, w.b]) {
      if (!pinsByPart.get(end.part)?.has(end.pin)) throw new Error(DAMAGED);
    }
  }

  const prices: Record<string, number> = {};
  for (const [type, v] of Object.entries(d.prices)) {
    if (getPart(type)) prices[type] = v;
  }

  return { ...d, name: d.name || "Untitled robot", parts, prices };
}
