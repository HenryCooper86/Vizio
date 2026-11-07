import type { Warning } from "../checks/types";
import type { Design, PinRef, PlacedPart } from "../design/types";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { Lang } from "../i18n/lang";
import { pinLabelText } from "../i18n/partText";
import { tutorialMessages } from "../i18n/tutorial";
import { genericCopy } from "./copy";
import { tutorialTexts, type TutorialTextId } from "../i18n/tutorials";
import { FIRST_WIRING, type Pair, type PinEnd, type StepDef, type TutorialDef, type TutorialId } from "./defs";

export const TOUR_BOARD = "arduino-uno-r3";
export const TOUR_SENSOR = "hc-sr04";

export type TourTarget =
  | { kind: "parts-button" }
  | { kind: "tile"; type: string }
  | { kind: "pin"; ref: PinRef }
  | { kind: "warnings" }
  | { kind: "pin-table" }
  | { kind: "power-tab" }
  | { kind: "part"; part: string };

export type WrongWire = { wireId: string; from: string; to: string }; // pin labels, e.g. "Trig", "D8"
export type TourState = {
  step: string;
  kind: StepDef["kind"] | "done";
  number: number | null;
  total: number;
  targets: TourTarget[];
  wrongWire: WrongWire | null;
};
export type TourCopy = { title: string; body: string; hint: string | null };

function pinsOf(p: PlacedPart) {
  const def = getPart(p.type);
  return def ? resolvePins(def, p.settings ?? {}) : [];
}

/** The pins of a placed part an end means: the pin itself, or every ground pin. */
function endPins(part: PlacedPart, pin: string): string[] {
  const pins = pinsOf(part);
  if (pin === "ground")
    return pins.filter((p) => p.kind === "ground").map((p) => p.id);
  return pins.some((p) => p.id === pin) ? [pin] : [];
}

function pinLabel(d: Design, ref: PinRef): string {
  const part = d.parts.find((p) => p.id === ref.part);
  return (
    pinsOf(part ?? ({ type: "", settings: {} } as PlacedPart)).find(
      (p) => p.id === ref.pin,
    )?.label ?? ref.pin
  );
}

/** Where the maker is in a tutorial: the first step not yet met, or done once Next is pressed. */
export function stepState(
  def: TutorialDef,
  d: Design,
  warnings: Warning[],
  nextPressed: boolean,
): TourState {
  const total = def.steps.length;
  const make = (
    i: number | null,
    targets: TourTarget[],
    wrongWire: WrongWire | null,
  ): TourState => {
    const s = i === null ? null : def.steps[i]!;
    return {
      step: s?.id ?? "done",
      kind: s?.kind ?? "done",
      number: i === null ? null : i + 1,
      total,
      targets,
      wrongWire,
    };
  };
  // Next is offered only on the panel step, so every step before it is met.
  if (nextPressed) return make(null, [], null);

  // A key matches any placed part of its type; targets use the first one.
  const placed = (key: string) =>
    d.parts.filter((p) => p.type === def.parts[key]);
  const byId = new Map(d.parts.map((p) => [p.id, p]));
  const matches = (end: PinEnd, ref: PinRef): boolean => {
    const part = byId.get(ref.part);
    if (!part || part.type !== def.parts[end.key]) return false;
    return end.pin === "ground"
      ? endPins(part, "ground").includes(ref.pin)
      : ref.pin === end.pin;
  };
  const joins = (p: Pair, a: PinRef, b: PinRef) =>
    (matches(p.pin, a) && matches(p.to, b)) ||
    (matches(p.pin, b) && matches(p.to, a));

  // A wire from a pair's strict `pin` end is wrong unless it joins some pair's two ends.
  const pairs = def.steps.flatMap((s) => (s.kind === "wire" ? s.pairs : []));
  let wrong: WrongWire | null = null;
  const spoiled = new Set<Pair>(); // pairs whose strict end has a wrong wire
  const joined = new Set<Pair>();
  for (const w of d.wires) {
    const fits = pairs.filter((p) => joins(p, w.a, w.b));
    fits.forEach((p) => joined.add(p));
    if (fits.length > 0) continue;
    for (const [mine, other] of [
      [w.a, w.b],
      [w.b, w.a],
    ] as const) {
      const strict = pairs.filter((p) => matches(p.pin, mine));
      if (strict.length === 0) continue;
      strict.forEach((p) => spoiled.add(p));
      wrong ??= {
        wireId: w.id,
        from: pinLabel(d, mine),
        to: pinLabel(d, other),
      };
    }
  }
  const unmet = (p: Pair) => !joined.has(p) || spoiled.has(p);
  const held = (s: { hold?: boolean }) => !!s.hold && warnings.length > 0;

  for (const [i, s] of def.steps.entries()) {
    switch (s.kind) {
      case "add": {
        const missing = s.keys.find((k) => placed(k).length === 0);
        if (missing === undefined) continue;
        return make(
          i,
          [{ kind: "parts-button" }, { kind: "tile", type: def.parts[missing]! }],
          null,
        );
      }
      case "wire": {
        const open = s.pairs.filter(unmet);
        if (open.length === 0 && !held(s)) continue;
        const targets = open.flatMap((p): TourTarget[] => {
          const mine = placed(p.pin.key)[0];
          const other = placed(p.to.key)[0];
          const to = other ? endPins(other, p.to.pin)[0] : undefined;
          return [
            ...(mine ? [{ kind: "pin", ref: { part: mine.id, pin: p.pin.pin } } as const] : []),
            ...(other && to ? [{ kind: "pin", ref: { part: other.id, pin: to } } as const] : []),
          ];
        });
        return make(i, s.hold ? [...targets, { kind: "warnings" }] : targets, wrong);
      }
      case "setting": {
        const part = placed(s.key)[0];
        const partDef = part && getPart(part.type);
        const value = part
          ? (part.settings[s.setting] ??
            (partDef ? defaultSettings(partDef)[s.setting] : undefined))
          : undefined;
        if (value === s.value && !held(s)) continue;
        return make(i, part ? [{ kind: "part", part: part.id }] : [], wrong);
      }
      case "panel":
        return make(
          i,
          [{ kind: s.panel === "power" ? "power-tab" : "pin-table" }],
          wrong,
        );
    }
  }
  return make(null, [], null);
}

/** What a step's copy can ask about the design. */
export type CopyCtx = {
  lang: Lang;
  touch: boolean;
  libraryShown: boolean;
  warnings: Warning[];
  /** The catalog name of a key's part type. */
  name(key: string): string;
  /** A key's pin label, in the chosen language. */
  label(key: string, pin: string): string;
  /** Some pair of this step is still unwired. */
  open: boolean;
  /** The live warning this step quotes, if the checks give it. */
  quoted(): Warning | undefined;
};
export type StepCopy = (s: TourState, c: CopyCtx) => { title: string; body: string };

function firstWiringCopy(s: TourState, c: CopyCtx) {
  const m = tutorialMessages[c.lang];
  const board = c.name("board");
  const sensor = c.name("sensor");
  const l = c.label;
  switch (s.step) {
    case "board":
      return {
        title: m.boardTitle,
        body: c.libraryShown ? m.boardBodyLibrary(board) : m.boardBody(board),
      };
    case "sensor":
      return {
        title: m.sensorTitle,
        body: c.libraryShown ? m.sensorBodyLibrary(sensor) : m.sensorBody(sensor),
      };
    case "power": {
      const pins = [sensor, l("sensor", "vcc"), board, l("board", "5v")] as const;
      return {
        title: m.powerTitle,
        body: c.touch ? m.powerBodyTouch(...pins) : m.powerBody(...pins),
      };
    }
    case "signals": {
      const pins = [
        l("sensor", "trig"),
        l("board", "d9"),
        l("sensor", "echo"),
        l("board", "d10"),
      ] as const;
      return {
        title: m.signalsTitle,
        body: c.touch ? m.signalsBodyTouch(...pins) : m.signalsBody(...pins),
      };
    }
    case "ground": {
      if (c.open) {
        const w = c.quoted();
        const found = w
          ? m.quote(w.what, w.fix)
          : m.gndMissing(sensor, l("sensor", "gnd"));
        return { title: m.groundTitle, body: m.noticed(found) };
      }
      const w = c.warnings[0];
      return {
        title: m.groundTitle,
        body: w ? m.oneMore(m.quote(w.what, w.fix)) : m.noticedPlain,
      };
    }
    case "pins":
      return { title: m.pinsTitle, body: m.pinsBody };
    default:
      return { title: m.doneTitle, body: m.doneBody };
  }
}

const COPY: Partial<Record<TutorialId, StepCopy>> = {
  "first-wiring": firstWiringCopy,
  ...Object.fromEntries(
    (Object.keys(tutorialTexts) as TutorialTextId[]).map((id) => [id, genericCopy(id)]),
  ),
};

/** The card's text for a step: part names from the catalog, pin labels in the chosen language. */
export function stepCopy(
  def: TutorialDef,
  s: TourState,
  d: Design,
  warnings: Warning[],
  opts?: { libraryShown?: boolean; touch?: boolean; lang?: Lang },
): TourCopy {
  const copy = COPY[def.id];
  if (!copy) throw new Error(`No copy for tutorial ${def.id}`);
  const lang = opts?.lang ?? "en";
  const first = (key: string) =>
    d.parts.find((p) => p.type === def.parts[key]);
  const step = def.steps.find((x) => x.id === s.step);
  const c: CopyCtx = {
    lang,
    touch: !!opts?.touch,
    libraryShown: !!opts?.libraryShown,
    warnings,
    name: (key) => getPart(def.parts[key]!)?.name ?? def.parts[key]!,
    label: (key, pin) => {
      const type = def.parts[key]!;
      const placed = first(key);
      const partDef = getPart(type);
      const pins = placed ? pinsOf(placed) : partDef ? resolvePins(partDef, {}) : [];
      return pinLabelText(lang, pins.find((p) => p.id === pin)?.label ?? pin);
    },
    open: s.targets.some((t) => t.kind === "pin"),
    quoted: () => {
      if (step?.kind !== "wire" || !step.quote) return undefined;
      const { rule, key } = step.quote;
      const id = first(key)?.id ?? "";
      return warnings.find((w) => w.rule === rule && w.parts.includes(id));
    },
  };
  const { title, body } = copy(s, c);
  if (s.kind === "done") return { title, body, hint: null };
  const m = tutorialMessages[lang];
  const hint = s.wrongWire
    ? m.wrongWire(pinLabelText(lang, s.wrongWire.from), pinLabelText(lang, s.wrongWire.to))
    : null;
  return { title, body, hint };
}

/** The first tutorial's state; kept for the code and tests written before there were more. */
export function tourState(
  d: Design,
  warnings: Warning[],
  nextPressed: boolean,
): TourState {
  return stepState(FIRST_WIRING, d, warnings, nextPressed);
}

export function tourCopy(
  s: TourState,
  d: Design,
  warnings: Warning[],
  opts?: { libraryShown?: boolean; touch?: boolean; lang?: Lang },
): TourCopy {
  return stepCopy(FIRST_WIRING, s, d, warnings, opts);
}
