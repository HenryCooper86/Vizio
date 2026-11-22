// The form behind "Make your own part": what the fields hold while the maker
// types (strings, as inputs give them), and the check that turns them into a
// spec or into one message per field to fix (rulings R151). Pure, so the
// dialog only draws it.
//
// What the maker typed is what the spec says: a blank figure stays blank,
// nothing is rounded or filled in, and a field the chosen kind doesn't use is
// kept in the draft (switching back restores it) but never reaches the spec.

import type { CustomPartMessages } from "../i18n/customParts";
import type { PartAccent } from "../parts/accents";
import {
  CUSTOM_DESCRIPTION_MAX,
  CUSTOM_LABEL_MAX,
  CUSTOM_MA_MAX,
  CUSTOM_NAME_MAX,
  CUSTOM_PINS_MAX,
  CUSTOM_VOLTS_MAX,
  canonicalSpec,
  hasBadChars,
  newCustomPartId,
  type CustomCategory,
  type CustomPartSpec,
  type CustomPin,
  type CustomPinKind,
  type CustomPinSide,
  type InputNeed,
  type OutputNeed,
} from "../parts/custom";

export type LevelMode = "unknown" | "fixed" | "follows";

export type DraftPin = {
  id: string;
  label: string;
  kind: CustomPinKind;
  required: boolean;
  /** The edge it is drawn on, or "auto": Vizio lays it out. */
  side: CustomPinSide | "auto";
  // power in, and a motor terminal's peak and typical
  minV: string;
  maxV: string;
  peakMa: string;
  typicalMa: string;
  // power out
  volts: string;
  maxMa: string;
  from: string;
  // signals
  levelMode: LevelMode;
  follows: string;
  levelV: string;
  tolerant5V: boolean;
  needIn: InputNeed | "";
  needOut: OutputNeed | "";
};

export type Draft = {
  id: string;
  name: string;
  category: CustomCategory;
  description: string;
  makesPower: boolean;
  /** "" is the kind's colour. */
  accent: PartAccent | "";
  /** "" is the "your part" glyph. */
  icon: string;
  pins: DraftPin[];
};

/** The fields of a pin, in the order the form shows them (the order a failed save looks for the first to fix). */
export const PIN_FIELDS = [
  "label",
  "minV",
  "maxV",
  "peakMa",
  "typicalMa",
  "volts",
  "maxMa",
  "from",
  "levelMode",
  "levelV",
] as const;
export type PinField = (typeof PIN_FIELDS)[number];

/** A field's key: a part field, or `<pin id>.<field>`. */
export type FieldKey = "name" | "description" | "makesPower" | "pins" | `${string}.${PinField}`;
export const pinKey = (pinId: string, field: PinField): FieldKey => `${pinId}.${field}`;

export function blankPin(id: string, kind: CustomPinKind = "signal-in", label = ""): DraftPin {
  return {
    id,
    label,
    kind,
    required: true,
    side: "auto",
    minV: "",
    maxV: "",
    peakMa: "",
    typicalMa: "",
    volts: "",
    maxMa: "",
    from: "",
    levelMode: "unknown",
    follows: "",
    levelV: "",
    tolerant5V: false,
    needIn: "",
    needOut: "",
  };
}

/** The next free pin id: p1, p2, … (ids stay with their pin when it moves or is relabelled, so wires keep it). */
export function nextPinId(pins: { id: string }[]): string {
  const used = new Set(pins.map((p) => p.id));
  for (let n = 1; ; n++) if (!used.has(`p${n}`)) return `p${n}`;
}

/** A new part's form: the two pins nearly every module has, labelled and nothing more. */
export function newDraft(): Draft {
  return {
    id: newCustomPartId(),
    name: "",
    category: "Sensors",
    description: "",
    makesPower: false,
    accent: "",
    icon: "",
    pins: [blankPin("p1", "power-in", "VCC"), blankPin("p2", "ground", "GND")],
  };
}

const str = (n: number | undefined) => (n === undefined ? "" : String(n));

/** The form for an existing part, every field as the spec has it. */
export function draftFrom(spec: CustomPartSpec): Draft {
  return {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    description: spec.description ?? "",
    makesPower: !!spec.makesPower,
    accent: spec.accent ?? "",
    icon: spec.icon ?? "",
    pins: spec.pins.map((p) => {
      const d = blankPin(p.id, p.kind, p.label);
      d.required = !!p.required;
      d.side = p.side ?? "auto";
      switch (p.kind) {
        case "power-in":
          return { ...d, minV: str(p.minV), maxV: str(p.maxV), peakMa: str(p.peakMa), typicalMa: str(p.typicalMa) };
        case "power-out":
          return { ...d, volts: str(p.volts), maxMa: str(p.maxMa), from: p.from ?? "" };
        case "motor":
          return { ...d, peakMa: str(p.peakMa), typicalMa: str(p.typicalMa) };
        case "motor-out":
          return { ...d, from: p.from ?? "" };
        case "signal-in":
        case "signal-out": {
          const level =
            p.follows !== undefined
              ? { levelMode: "follows" as const, follows: p.follows }
              : p.level !== undefined
                ? { levelMode: "fixed" as const, levelV: str(p.level) }
                : {};
          return p.kind === "signal-in"
            ? { ...d, ...level, tolerant5V: !!p.tolerant5V, needIn: p.needs ?? "" }
            : { ...d, ...level, needOut: p.needs ?? "" };
        }
        default:
          return d;
      }
    }),
  };
}

export type FormError = { key: FieldKey; message: string };

// Plain decimal numbers, as a number field gives them: no sign, no exponent.
const NUMBER = /^(\d+(\.\d*)?|\.\d+)$/;

/**
 * Checks the form. Returns the spec when every field is right, else the
 * fields to fix in the order the form shows them (no spec).
 */
export function checkDraft(draft: Draft, m: CustomPartMessages["errors"]): { errors: FormError[]; spec: CustomPartSpec | null } {
  const errors: FormError[] = [];
  const fail = (key: FieldKey, message: string) => errors.push({ key, message });

  const textOf = (key: FieldKey, raw: string, max: number, required: string | null): string | undefined => {
    const t = raw.trim();
    if (!t) {
      if (required) fail(key, required);
      return undefined;
    }
    if (t.length > max) fail(key, m.tooLong(max));
    else if (hasBadChars(t)) fail(key, m.chars);
    return t;
  };

  const name = textOf("name", draft.name, CUSTOM_NAME_MAX, m.name);
  const description = textOf("description", draft.description, CUSTOM_DESCRIPTION_MAX, null);
  if (draft.pins.length === 0) fail("pins", m.noPins);
  if (draft.pins.length > CUSTOM_PINS_MAX) fail("pins", m.maxPins(CUSTOM_PINS_MAX));
  if (draft.makesPower && !draft.pins.some((p) => p.kind === "power-out")) fail("makesPower", m.noPowerOut);

  const powerIns = new Set(draft.pins.filter((p) => p.kind === "power-in").map((p) => p.id));
  const labels = new Set<string>();
  const pins: CustomPin[] = [];
  for (const p of draft.pins) {
    const key = (f: PinField) => pinKey(p.id, f);
    const label = textOf(key("label"), p.label, CUSTOM_LABEL_MAX, m.label);
    if (label !== undefined && label.length <= CUSTOM_LABEL_MAX) {
      if (labels.has(label)) fail(key("label"), m.labelTaken);
      labels.add(label);
    }
    // A blank figure is no figure; anything else must be a number in range.
    const num = (f: PinField, raw: string, max: number, unit: string, above0 = false): number | undefined => {
      const t = raw.trim();
      if (!t) return undefined;
      const n = NUMBER.test(t) ? Number(t) : NaN;
      if (!Number.isFinite(n) || n > max || (above0 && n <= 0)) {
        fail(key(f), above0 ? m.level(max) : m.number(0, max, unit));
        return undefined;
      }
      return n;
    };
    const V = (f: PinField, raw: string, above0 = false) => num(f, raw, CUSTOM_VOLTS_MAX, "V", above0);
    const mA = (f: PinField, raw: string) => num(f, raw, CUSTOM_MA_MAX, "mA");
    const base = { id: p.id, label: label ?? "", ...(p.required ? { required: true } : {}), ...(p.side !== "auto" ? { side: p.side } : {}) };

    const level = (): { level?: number; follows?: string } => {
      if (p.levelMode === "follows") {
        if (!powerIns.has(p.follows)) {
          fail(key("levelMode"), m.followsGone);
          return {};
        }
        return { follows: p.follows };
      }
      if (p.levelMode === "fixed") {
        const v = V("levelV", p.levelV, true);
        if (v === undefined && !p.levelV.trim()) fail(key("levelV"), m.level(CUSTOM_VOLTS_MAX));
        return v === undefined ? {} : { level: v };
      }
      return {};
    };

    switch (p.kind) {
      case "ground":
        pins.push({ ...base, kind: "ground" });
        break;
      case "power-in": {
        const minV = V("minV", p.minV);
        const maxV = V("maxV", p.maxV);
        if (minV !== undefined && maxV !== undefined && minV > maxV) fail(key("maxV"), m.belowMin);
        pins.push({ ...base, kind: "power-in", minV, maxV, peakMa: mA("peakMa", p.peakMa), typicalMa: mA("typicalMa", p.typicalMa) });
        break;
      }
      case "power-out": {
        if (p.from && !powerIns.has(p.from)) fail(key("from"), m.followsGone);
        pins.push({ ...base, kind: "power-out", volts: V("volts", p.volts, true), maxMa: mA("maxMa", p.maxMa), from: p.from || undefined });
        break;
      }
      case "signal-in":
        pins.push({ ...base, kind: "signal-in", ...level(), tolerant5V: p.tolerant5V, needs: p.needIn || undefined });
        break;
      case "signal-out":
        pins.push({ ...base, kind: "signal-out", ...level(), needs: p.needOut || undefined });
        break;
      case "motor":
        pins.push({ ...base, kind: "motor", peakMa: mA("peakMa", p.peakMa), typicalMa: mA("typicalMa", p.typicalMa) });
        break;
      case "motor-out":
        if (p.from && !powerIns.has(p.from)) fail(key("from"), m.followsGone);
        pins.push({ ...base, kind: "motor-out", from: p.from || undefined });
        break;
    }
  }

  if (errors.length) return { errors: ordered(errors, draft), spec: null };
  const spec = canonicalSpec({
    id: draft.id,
    name: name!,
    category: draft.category,
    description,
    makesPower: draft.makesPower,
    accent: draft.accent || undefined,
    icon: draft.icon || undefined,
    pins,
  });
  return { errors: [], spec };
}

/** Errors in the order the form shows their fields, one per field. */
function ordered(errors: FormError[], draft: Draft): FormError[] {
  const order: FieldKey[] = ["name", "description", "makesPower", "pins"];
  for (const p of draft.pins) for (const f of PIN_FIELDS) order.push(pinKey(p.id, f));
  const seen = new Set<FieldKey>();
  return errors
    .filter((e) => (seen.has(e.key) ? false : (seen.add(e.key), true)))
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
