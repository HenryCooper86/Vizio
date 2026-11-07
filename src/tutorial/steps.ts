import type { Warning } from "../checks/types";
import type { Design, PinRef, PlacedPart } from "../design/types";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import type { Lang } from "../i18n/lang";
import { pinLabelText } from "../i18n/partText";
import { tutorialMessages } from "../i18n/tutorial";

export const TOUR_BOARD = "arduino-uno-r3";
export const TOUR_SENSOR = "hc-sr04";

export type StepId =
  "board" | "sensor" | "power" | "signals" | "ground" | "pins" | "done";
export const TOUR_STEPS = 6; // "Step N of 6"

export type TourTarget =
  | { kind: "parts-button" }
  | { kind: "tile"; type: string }
  | { kind: "pin"; ref: PinRef }
  | { kind: "warnings" }
  | { kind: "pin-table" };

export type WrongWire = { wireId: string; from: string; to: string }; // pin labels, e.g. "Trig", "D8"
export type TourState = {
  step: StepId;
  number: number | null;
  targets: TourTarget[];
  wrongWire: WrongWire | null;
};
export type TourCopy = { title: string; body: string; hint: string | null };

const NUMBERS: Record<StepId, number | null> = {
  board: 1,
  sensor: 2,
  power: 3,
  signals: 4,
  ground: 5,
  pins: 6,
  done: null,
};

// Sensor pin -> the board pin it goes to. "ground" means any board ground pin.
const TARGET: Record<string, string> = {
  vcc: "5v",
  trig: "d9",
  echo: "d10",
  gnd: "ground",
};

function pinsOf(p: PlacedPart) {
  const def = getPart(p.type);
  return def ? resolvePins(def, p.settings ?? {}) : [];
}

function boardTargets(board: PlacedPart, want: string): string[] {
  const pins = pinsOf(board);
  if (want === "ground")
    return pins.filter((p) => p.kind === "ground").map((p) => p.id);
  return pins.some((p) => p.id === want) ? [want] : [];
}

function pinLabel(d: Design, ref: PinRef): string {
  const part = d.parts.find((p) => p.id === ref.part);
  return (
    pinsOf(part ?? ({ type: "", settings: {} } as PlacedPart)).find(
      (p) => p.id === ref.pin,
    )?.label ?? ref.pin
  );
}

export function tourState(
  d: Design,
  warnings: Warning[],
  nextPressed: boolean,
): TourState {
  const make = (
    step: StepId,
    targets: TourTarget[],
    wrongWire: WrongWire | null,
  ): TourState => ({
    step,
    number: NUMBERS[step],
    targets,
    wrongWire,
  });
  if (nextPressed) return make("done", [], null);

  const boards = d.parts.filter((p) => p.type === TOUR_BOARD);
  const sensors = d.parts.filter((p) => p.type === TOUR_SENSOR);
  if (boards.length === 0) {
    return make(
      "board",
      [{ kind: "parts-button" }, { kind: "tile", type: TOUR_BOARD }],
      null,
    );
  }
  if (sensors.length === 0) {
    return make(
      "sensor",
      [{ kind: "parts-button" }, { kind: "tile", type: TOUR_SENSOR }],
      null,
    );
  }
  const boardIds = new Set(boards.map((p) => p.id));
  const sensorIds = new Set(sensors.map((p) => p.id));
  const byId = new Map(d.parts.map((p) => [p.id, p]));

  // Does the other end of a wire from this sensor pin land on its target?
  const isTarget = (sensorPin: string, other: PinRef): boolean => {
    if (!boardIds.has(other.part)) return false;
    const board = byId.get(other.part)!;
    return boardTargets(board, TARGET[sensorPin]!).includes(other.pin);
  };

  let wrong: WrongWire | null = null;
  const wrongPins = new Set<string>(); // sensor pin ids with a wrong wire
  const met = new Set<string>(); // sensor pin ids with a right wire
  for (const w of d.wires) {
    for (const [mine, other] of [
      [w.a, w.b],
      [w.b, w.a],
    ] as const) {
      if (!sensorIds.has(mine.part) || !(mine.pin in TARGET)) continue;
      if (isTarget(mine.pin, other)) {
        met.add(mine.pin);
      } else {
        wrongPins.add(mine.pin);
        wrong ??= {
          wireId: w.id,
          from: pinLabel(d, mine),
          to: pinLabel(d, other),
        };
      }
    }
  }

  const unmet = (pin: string) => !met.has(pin) || wrongPins.has(pin);
  const board = boards[0]!;
  const sensor = sensors[0]!;
  const pairTargets = (pins: string[]): TourTarget[] =>
    pins.filter(unmet).flatMap((pin) => {
      const b = boardTargets(board, TARGET[pin]!)[0];
      return [
        { kind: "pin", ref: { part: sensor.id, pin } } as TourTarget,
        ...(b
          ? [{ kind: "pin", ref: { part: board.id, pin: b } } as TourTarget]
          : []),
      ];
    });

  if (unmet("vcc")) return make("power", pairTargets(["vcc"]), wrong);
  if (unmet("trig") || unmet("echo"))
    return make("signals", pairTargets(["trig", "echo"]), wrong);
  if (unmet("gnd") || warnings.length > 0) {
    return make(
      "ground",
      [...pairTargets(["gnd"]), { kind: "warnings" }],
      wrong,
    );
  }
  return make("pins", [{ kind: "pin-table" }], wrong);
}

function nameOf(type: string): string {
  return getPart(type)?.name ?? type;
}

function labelOf(d: Design, type: string, pin: string): string {
  const placed = d.parts.find((p) => p.type === type);
  const def = getPart(type);
  const pins = placed ? pinsOf(placed) : def ? resolvePins(def, {}) : [];
  return pins.find((p) => p.id === pin)?.label ?? pin;
}

export function tourCopy(
  s: TourState,
  d: Design,
  warnings: Warning[],
  opts?: { libraryShown?: boolean; touch?: boolean; lang?: Lang },
): TourCopy {
  const lang = opts?.lang ?? "en";
  const m = tutorialMessages[lang];
  const board = nameOf(TOUR_BOARD);
  const sensor = nameOf(TOUR_SENSOR);
  const l = (type: string, pin: string) => pinLabelText(lang, labelOf(d, type, pin));
  const hint = s.wrongWire
    ? m.wrongWire(pinLabelText(lang, s.wrongWire.from), pinLabelText(lang, s.wrongWire.to))
    : null;
  const withHint = (title: string, body: string): TourCopy => ({
    title,
    body,
    hint,
  });

  switch (s.step) {
    case "board":
      return withHint(
        m.boardTitle,
        opts?.libraryShown ? m.boardBodyLibrary(board) : m.boardBody(board),
      );
    case "sensor":
      return withHint(
        m.sensorTitle,
        opts?.libraryShown ? m.sensorBodyLibrary(sensor) : m.sensorBody(sensor),
      );
    case "power": {
      const pins = [sensor, l(TOUR_SENSOR, "vcc"), board, l(TOUR_BOARD, "5v")] as const;
      return withHint(
        m.powerTitle,
        opts?.touch ? m.powerBodyTouch(...pins) : m.powerBody(...pins),
      );
    }
    case "signals": {
      const pins = [
        l(TOUR_SENSOR, "trig"),
        l(TOUR_BOARD, "d9"),
        l(TOUR_SENSOR, "echo"),
        l(TOUR_BOARD, "d10"),
      ] as const;
      return withHint(
        m.signalsTitle,
        opts?.touch ? m.signalsBodyTouch(...pins) : m.signalsBody(...pins),
      );
    }
    case "ground": {
      const gndOpen = s.targets.some((t) => t.kind === "pin");
      if (gndOpen) {
        // The first pin target is the sensor's own GND.
        const first = s.targets.find((t) => t.kind === "pin");
        const sensorId = first?.kind === "pin" ? first.ref.part : "";
        const w = warnings.find(
          (x) => x.rule === "unfinished" && x.parts.includes(sensorId),
        );
        const found = w
          ? m.quote(w.what, w.fix)
          : m.gndMissing(sensor, l(TOUR_SENSOR, "gnd"));
        return withHint(m.groundTitle, m.noticed(found));
      }
      const w = warnings[0];
      return withHint(
        m.groundTitle,
        w ? m.oneMore(m.quote(w.what, w.fix)) : m.noticedPlain,
      );
    }
    case "pins":
      return withHint(m.pinsTitle, m.pinsBody);
    case "done":
      return {
        title: m.doneTitle,
        body: m.doneBody,
        hint: null,
      };
  }
}
