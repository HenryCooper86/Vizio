// A maker's own part: a module Vizio doesn't know, described in a short form
// (its name and pins, with the figures the maker knows) and turned into an
// ordinary PartDef, so the checks, tables, diagram and exports treat it like
// any catalog part (rulings R151).
//
// What is stored, in the maker's library on this device and in every design
// that uses the part, is the spec below, never the PartDef: a closed set of
// pin kinds and fields that `customPartSchema` checks strictly, because specs
// arrive from share links and files written by anyone. `customPartDef` builds
// the PartDef from it the same way every time. Nothing is filled in: a blank
// figure is no figure, as on a catalog pin without one.

import { z } from "zod";
import { NAME_MAX } from "../design/types";
import { PART_ACCENTS, type PartAccent } from "./accents";
import { I2C_SETTING } from "./i2c";
import type { Capability, Category, Figure, PartDef, PinDef, SettingValues } from "./types";
import { resolvePins } from "./types";

/** The one source of every figure on a maker's own part: not a URL, never shown as a link. */
export const CUSTOM_SOURCE = "your-own-part";

export const CUSTOM_ID_PREFIX = "custom-";
export const CUSTOM_ID_RE = /^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const CUSTOM_PIN_ID_RE = /^p[1-9][0-9]{0,2}$/;

export const CUSTOM_PINS_MAX = 40;
export const CUSTOM_LABEL_MAX = 16;
export const CUSTOM_NAME_MAX = NAME_MAX;
export const CUSTOM_DESCRIPTION_MAX = 200;
/** How many different own parts one design may carry. */
export const CUSTOM_PARTS_PER_DESIGN = 20;
/** How many own parts the library on one device may hold. */
export const CUSTOM_LIBRARY_MAX = 100;
export const CUSTOM_VOLTS_MAX = 60;
export const CUSTOM_MA_MAX = 20_000;

export const CUSTOM_CATEGORIES = ["Motors", "Drivers", "Sensors", "Power", "Helpers"] as const satisfies readonly Category[];
export type CustomCategory = (typeof CUSTOM_CATEGORIES)[number];

/** What a part's input asks of the board pin that drives it. */
export const INPUT_NEEDS = ["pwm", "i2c-sda", "i2c-scl", "serial", "spi-mosi", "spi-sck"] as const;
/** What a part's output asks of the board pin that reads it. */
export const OUTPUT_NEEDS = ["analog", "serial", "spi-miso"] as const;
export type InputNeed = (typeof INPUT_NEEDS)[number];
export type OutputNeed = (typeof OUTPUT_NEEDS)[number];

// "motor" is a motor's own terminal; "motor-out" is a driver's output that such a terminal is wired to (R176).
export const CUSTOM_PIN_KINDS = ["ground", "power-in", "power-out", "signal-in", "signal-out", "motor", "motor-out"] as const;
export type CustomPinKind = (typeof CUSTOM_PIN_KINDS)[number];

/** The edge of the part's box a pin is drawn on. Absent on every pin: Vizio lays them out (`customPinSide`). */
export const CUSTOM_PIN_SIDES = ["left", "right", "top", "bottom"] as const;
export type CustomPinSide = (typeof CUSTOM_PIN_SIDES)[number];
/** An icon is named, never drawn by the spec: a name the app has shapes for, else the "your part" glyph. */
export const CUSTOM_ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

type Base = { id: string; label: string; required?: boolean; side?: CustomPinSide };
export type CustomPin =
  | (Base & { kind: "ground" })
  | (Base & { kind: "power-in"; minV?: number; maxV?: number; peakMa?: number; typicalMa?: number })
  | (Base & { kind: "power-out"; volts?: number; maxMa?: number; from?: string })
  | (Base & { kind: "signal-in"; level?: number; follows?: string; tolerant5V?: boolean; needs?: InputNeed })
  | (Base & { kind: "signal-out"; level?: number; follows?: string; needs?: OutputNeed })
  | (Base & { kind: "motor"; peakMa?: number; typicalMa?: number })
  | (Base & { kind: "motor-out"; from?: string });

export type CustomPartSpec = {
  id: string;
  name: string;
  category: CustomCategory;
  description?: string;
  /** It makes its own power (a battery, a wall supply): its power-out pins are live without being fed. */
  makesPower?: boolean;
  /** The part's colour in the library and on the diagram; absent, its kind's colour. */
  accent?: PartAccent;
  /** The name of one of the app's part icons; absent or unknown, the "your part" glyph. */
  icon?: string;
  pins: CustomPin[];
};

export const isCustomPartId = (id: string): boolean => CUSTOM_ID_RE.test(id);
export const newCustomPartId = (): string => `${CUSTOM_ID_PREFIX}${crypto.randomUUID()}`;

// ---- validation

// Control characters, and the bidirectional overrides that could make a
// shared label read as something else. Line breaks never belong in a name.
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
export const hasBadChars = (s: string): boolean => BAD_CHARS.test(s);

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s.trim() === s && !hasBadChars(s));
const volts = z.number().finite().min(0).max(CUSTOM_VOLTS_MAX);
const level = z.number().finite().gt(0).max(CUSTOM_VOLTS_MAX);
const ma = z.number().finite().min(0).max(CUSTOM_MA_MAX);
const pinId = z.string().regex(CUSTOM_PIN_ID_RE);
const base = {
  id: pinId,
  label: text(CUSTOM_LABEL_MAX).refine((s) => s.length > 0),
  required: z.boolean().optional(),
  side: z.enum(CUSTOM_PIN_SIDES).optional(),
};

const pinSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("ground") }),
  z.strictObject({ ...base, kind: z.literal("power-in"), minV: volts.optional(), maxV: volts.optional(), peakMa: ma.optional(), typicalMa: ma.optional() }),
  z.strictObject({ ...base, kind: z.literal("power-out"), volts: level.optional(), maxMa: ma.optional(), from: pinId.optional() }),
  z.strictObject({ ...base, kind: z.literal("signal-in"), level: level.optional(), follows: pinId.optional(), tolerant5V: z.boolean().optional(), needs: z.enum(INPUT_NEEDS).optional() }),
  z.strictObject({ ...base, kind: z.literal("signal-out"), level: level.optional(), follows: pinId.optional(), needs: z.enum(OUTPUT_NEEDS).optional() }),
  z.strictObject({ ...base, kind: z.literal("motor"), peakMa: ma.optional(), typicalMa: ma.optional() }),
  z.strictObject({ ...base, kind: z.literal("motor-out"), from: pinId.optional() }),
]);

/**
 * One spec, checked strictly: no extra keys anywhere, a closed set of pin
 * kinds and fields, capped text, numbers in range. The cross-field rules
 * (unique pins, a range the right way round, a level that follows a power
 * input of this part) are `specProblems`.
 */
export const customPartSchema = z
  .strictObject({
    id: z.string().regex(CUSTOM_ID_RE),
    name: text(CUSTOM_NAME_MAX).refine((s) => s.length > 0),
    category: z.enum(CUSTOM_CATEGORIES),
    description: text(CUSTOM_DESCRIPTION_MAX).optional(),
    makesPower: z.boolean().optional(),
    accent: z.enum(PART_ACCENTS).optional(),
    icon: z.string().regex(CUSTOM_ICON_RE).optional(),
    pins: z.array(pinSchema).min(1).max(CUSTOM_PINS_MAX),
  })
  .refine((s) => specProblems(s as CustomPartSpec).length === 0 && !(s.pins as CustomPin[]).some(levelBoth));

/** What is wrong with a spec beyond its shape, one entry per pin field (an empty list when nothing is). */
export type SpecProblem =
  | { pin: number; field: "label"; problem: "duplicate" }
  | { pin: number; field: "id"; problem: "duplicate" }
  | { pin: number; field: "maxV"; problem: "below-min" }
  | { pin: number; field: "follows" | "from"; problem: "no-such-power-in" }
  | { pin: null; field: "makesPower"; problem: "no-power-out" };

/** A level is a voltage or follows a power input, never both. */
const levelBoth = (p: CustomPin) => (p.kind === "signal-in" || p.kind === "signal-out") && p.level !== undefined && p.follows !== undefined;

export function specProblems(spec: CustomPartSpec): SpecProblem[] {
  const out: SpecProblem[] = [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  const powerIns = new Set(spec.pins.filter((p) => p.kind === "power-in").map((p) => p.id));
  spec.pins.forEach((p, i) => {
    if (ids.has(p.id)) out.push({ pin: i, field: "id", problem: "duplicate" });
    ids.add(p.id);
    if (labels.has(p.label)) out.push({ pin: i, field: "label", problem: "duplicate" });
    labels.add(p.label);
    if (p.kind === "power-in" && p.minV !== undefined && p.maxV !== undefined && p.minV > p.maxV)
      out.push({ pin: i, field: "maxV", problem: "below-min" });
    if ((p.kind === "signal-in" || p.kind === "signal-out") && p.follows !== undefined) {
      if (!powerIns.has(p.follows)) out.push({ pin: i, field: "follows", problem: "no-such-power-in" });
    }
    if ((p.kind === "power-out" || p.kind === "motor-out") && p.from !== undefined && !powerIns.has(p.from))
      out.push({ pin: i, field: "from", problem: "no-such-power-in" });
  });
  if (spec.makesPower && !spec.pins.some((p) => p.kind === "power-out"))
    out.push({ pin: null, field: "makesPower", problem: "no-power-out" });
  return out;
}

/** The spec if `raw` is a valid one (in its canonical form), else null. Never throws. */
export function parseCustomPart(raw: unknown): CustomPartSpec | null {
  const r = customPartSchema.safeParse(raw);
  return r.success ? canonicalSpec(r.data as CustomPartSpec) : null;
}

/**
 * The spec with its keys in one fixed order and nothing undefined or false
 * that means the same as absent, so two specs of the same part compare and
 * serialize the same way wherever they were made.
 */
export function canonicalSpec(spec: CustomPartSpec): CustomPartSpec {
  const pick = <T extends object>(o: T, keys: (keyof T)[]): T => {
    const out = {} as T;
    for (const k of keys) {
      const v = o[k];
      if (v !== undefined && v !== false) out[k] = v;
    }
    return out;
  };
  const pins = spec.pins.map((p): CustomPin => {
    switch (p.kind) {
      case "ground":
        return pick(p, ["id", "label", "kind", "required", "side"]);
      case "power-in":
        return pick(p, ["id", "label", "kind", "required", "minV", "maxV", "peakMa", "typicalMa", "side"]);
      case "power-out":
        return pick(p, ["id", "label", "kind", "required", "volts", "maxMa", "from", "side"]);
      case "signal-in":
        return pick(p, ["id", "label", "kind", "required", "level", "follows", "tolerant5V", "needs", "side"]);
      case "signal-out":
        return pick(p, ["id", "label", "kind", "required", "level", "follows", "needs", "side"]);
      case "motor":
        return pick(p, ["id", "label", "kind", "required", "peakMa", "typicalMa", "side"]);
      case "motor-out":
        return pick(p, ["id", "label", "kind", "required", "from", "side"]);
    }
  });
  const head = pick(spec, ["id", "name", "category", "description", "makesPower", "accent", "icon"]);
  if (head.description === "") delete head.description;
  return { ...head, pins };
}

// ---- the PartDef

const fig = (value: number): Figure => ({ value, source: CUSTOM_SOURCE, estimate: true });
const opt = <K extends string>(key: K, value: number | undefined): Partial<Record<K, Figure>> =>
  value === undefined ? {} : ({ [key]: fig(value) } as Record<K, Figure>);

const INPUT_CAPS: Record<InputNeed, Capability> = {
  pwm: "pwm",
  "i2c-sda": "i2c-sda",
  "i2c-scl": "i2c-scl",
  serial: "uart-tx", // the board's TX drives the part's RX
  "spi-mosi": "spi-mosi",
  "spi-sck": "spi-sck",
};

/**
 * Which side of the box each pin goes on, chosen for the maker: up to four
 * pins down the left, as the small catalog parts have them; more split in
 * header order, the first half on the left and the rest on the right.
 */
export function customPinSide(index: number, count: number): PinDef["side"] {
  if (count <= 4) return "left";
  return index < Math.ceil(count / 2) ? "left" : "right";
}

function pinDef(p: CustomPin, index: number, count: number): PinDef {
  const common = {
    id: p.id,
    label: p.label,
    group: "header",
    side: p.side ?? customPinSide(index, count),
    ...(p.required ? { required: true } : {}),
  };
  switch (p.kind) {
    case "ground":
      return { ...common, kind: "ground" };
    case "power-in":
      return {
        ...common,
        kind: "power-in",
        ...opt("minInVolts", p.minV),
        ...opt("maxInVolts", p.maxV),
        ...opt("drawMa", p.peakMa),
        ...opt("typicalMa", p.typicalMa),
      };
    case "power-out":
      return {
        ...common,
        kind: "power-out",
        ...opt("volts", p.volts),
        ...opt("maxCurrentMa", p.maxMa),
        ...(p.from ? { drawsFrom: { pins: [p.from], converter: "linear" as const } } : {}),
      };
    case "signal-in":
      return {
        ...common,
        kind: "input",
        ...(p.follows ? { logic: { followsPin: p.follows } } : opt("logic", p.level)),
        ...(p.tolerant5V ? { tolerant5V: true } : {}),
        ...(p.needs ? { needs: [INPUT_CAPS[p.needs]] } : {}),
      };
    case "signal-out":
      return {
        ...common,
        kind: "output",
        ...(p.follows ? { logic: { followsPin: p.follows } } : opt("logic", p.level)),
        ...(p.needs === "analog" ? { analogOut: true } : {}),
        ...(p.needs === "serial" ? { needs: ["uart-rx" as const] } : {}),
        ...(p.needs === "spi-miso" ? { needs: ["spi-miso" as const] } : {}),
      };
    case "motor":
      return { ...common, kind: "motor-in", ...opt("drawMa", p.peakMa), ...opt("typicalMa", p.typicalMa) };
    // A driver's output: the motor's current comes through the driver from the power input named,
    // as a catalog driver's coil pins say it.
    case "motor-out":
      return { ...common, kind: "motor-out", ...(p.from ? { drawsFrom: { pins: [p.from], converter: "linear" as const } } : {}) };
  }
}

// One PartDef per spec object, so caches keyed on the PartDef (label widths)
// and on the design stay valid until the spec itself is replaced.
const built = new WeakMap<CustomPartSpec, PartDef>();

/** The PartDef a maker's spec describes: no settings, ports, ties or switches; every figure the maker's own. */
export function customPartDef(spec: CustomPartSpec): PartDef {
  const known = built.get(spec);
  if (known) return known;
  const def: PartDef = {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    description: spec.description ?? "",
    keywords: [],
    priceUsd: 0,
    sources: [CUSTOM_SOURCE],
    pins: spec.pins.map((p, i) => pinDef(p, i, spec.pins.length)),
    ...(spec.makesPower ? { alwaysPowered: true } : {}),
  };
  built.set(spec, def);
  return def;
}

/** True when two specs describe the same part in the same words and figures. */
export function sameSpec(a: CustomPartSpec, b: CustomPartSpec): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---- an own part from a catalog part

const NEED_OF_INPUT = new Map<Capability, InputNeed>(
  (Object.entries(INPUT_CAPS) as [InputNeed, Capability][]).map(([need, cap]) => [cap, need]),
);
const NEED_OF_OUTPUT = new Map<Capability, OutputNeed>([
  ["uart-rx", "serial"],
  ["spi-miso", "spi-miso"],
]);
const isCustomCategory = (c: Category): c is CustomCategory => (CUSTOM_CATEGORIES as readonly Category[]).includes(c);

// The PinDef keys an own part can say again, per kind. A catalog pin with
// any other key says something the form has no field for, so the part is
// not offered for copying: a copy that quietly lost a limit would be wrong
// pin data, the worst bug this app can have.
const COMMON_KEYS = ["id", "label", "kind", "group", "side", "required"];
const KEYS: Partial<Record<PinDef["kind"], string[]>> = {
  ground: [],
  "power-in": ["minInVolts", "maxInVolts", "drawMa", "typicalMa"],
  "power-out": ["volts", "maxCurrentMa", "drawsFrom"],
  input: ["logic", "tolerant5V", "needs"],
  output: ["logic", "needs", "analogOut"],
  "motor-in": ["drawMa", "typicalMa"],
  "motor-out": ["drawsFrom"],
};

/**
 * A catalog part as an own part the maker can edit: the same labels, kinds,
 * sides and figures, under a new id and name. Null when the part has
 * anything an own part cannot say (a board, a setting other than the I²C address, sockets, pins joined
 * inside, a switch, or a pin fact the form has no field for), so a copy is
 * exact or not offered. The copy's figures are the maker's from then on.
 */
export function specFromCatalog(def: PartDef, settings: SettingValues, id: string, name: string): CustomPartSpec | null {
  if (!isCustomCategory(def.category)) return null;
  if (def.settings?.some((s) => s.id !== I2C_SETTING) || def.ports?.length || def.ties?.length || def.switches?.length || def.camera || def.poweredBySetting) return null;
  const src = resolvePins(def, settings);
  if (src.length === 0 || src.length > CUSTOM_PINS_MAX) return null;
  const idOf = new Map(src.map((p, i) => [p.id, `p${i + 1}`]));
  const powerIn = (pinId: string | undefined) => {
    const p = src.find((x) => x.id === pinId);
    return p?.kind === "power-in" ? idOf.get(p.id) : undefined;
  };
  const pins: CustomPin[] = [];
  for (const p of src) {
    const allowed = KEYS[p.kind];
    if (!allowed || Object.keys(p).some((k) => !COMMON_KEYS.includes(k) && !allowed.includes(k))) return null;
    if (p.label.length > CUSTOM_LABEL_MAX || p.label.trim() !== p.label || hasBadChars(p.label)) return null;
    const base = { id: idOf.get(p.id)!, label: p.label, ...(p.required ? { required: true } : {}), side: p.side };
    let level: { level?: number; follows?: string } = {};
    if (p.logic) {
      if ("followsPin" in p.logic) {
        const follows = powerIn(p.logic.followsPin);
        if (!follows) return null;
        level = { follows };
      } else level = { level: p.logic.value };
    }
    if ((p.needs?.length ?? 0) > 1) return null;
    const need = p.needs?.[0];
    switch (p.kind) {
      case "ground":
        pins.push({ ...base, kind: "ground" });
        break;
      case "power-in":
        pins.push({ ...base, kind: "power-in", minV: p.minInVolts?.value, maxV: p.maxInVolts?.value, peakMa: p.drawMa?.value, typicalMa: p.typicalMa?.value });
        break;
      case "power-out": {
        let from: string | undefined;
        if (p.drawsFrom) {
          if (p.drawsFrom.converter !== "linear" || p.drawsFrom.efficiency || p.drawsFrom.pins.length !== 1) return null;
          from = powerIn(p.drawsFrom.pins[0]);
          if (!from) return null;
        }
        pins.push({ ...base, kind: "power-out", volts: p.volts?.value, maxMa: p.maxCurrentMa?.value, from });
        break;
      }
      case "input": {
        const needs = need ? NEED_OF_INPUT.get(need) : undefined;
        if (need && !needs) return null;
        pins.push({ ...base, kind: "signal-in", ...level, tolerant5V: p.tolerant5V, needs });
        break;
      }
      case "output": {
        const needs: OutputNeed | undefined = p.analogOut ? "analog" : need ? NEED_OF_OUTPUT.get(need) : undefined;
        if ((need && !NEED_OF_OUTPUT.has(need)) || (p.analogOut && need)) return null;
        pins.push({ ...base, kind: "signal-out", ...level, needs });
        break;
      }
      case "motor-in":
        pins.push({ ...base, kind: "motor", peakMa: p.drawMa?.value, typicalMa: p.typicalMa?.value });
        break;
      case "motor-out": {
        let from: string | undefined;
        if (p.drawsFrom) {
          if (p.drawsFrom.converter !== "linear" || p.drawsFrom.efficiency || p.drawsFrom.pins.length !== 1) return null;
          from = powerIn(p.drawsFrom.pins[0]);
          if (!from) return null;
        }
        pins.push({ ...base, kind: "motor-out", from });
        break;
      }
      default:
        return null;
    }
  }
  const description = def.description.length <= CUSTOM_DESCRIPTION_MAX && !hasBadChars(def.description) ? def.description : undefined;
  // parseCustomPart: a copy that isn't a valid spec (a duplicate label, a figure out of the form's range) is no copy.
  return parseCustomPart({
    ...canonicalSpec({ id, name, category: def.category, description, makesPower: def.alwaysPowered, pins }),
  });
}
