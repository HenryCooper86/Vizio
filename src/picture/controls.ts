// The controls a maker works by hand in the Picture view (R214): where each
// is on its part, from the shape's own features, and what a press, a drag or
// a turn on it does to the console's scene knobs. Pure.
//
// A control is only what the part has and the console models: a push
// button's cap, a limit switch's lever, a joystick's cap, a potentiometer's
// shaft, a rotary encoder's knob, and a board's own buttons. A board's reset
// button (labelled RESET, RST, or EN on the ESP32-DevKitC, whose user guide
// calls EN its reset button) restarts the console's program; its other
// buttons (BOOT, BOOTSEL, the HC-05's) press and do nothing else.

import type { Feature, PartShape } from "../parts/shapes";
import type { SceneKnob, SceneValue, SimVisual } from "../sim/types";

export type ControlKind = "button" | "lever" | "stick" | "knob" | "encoder" | "reset" | "onboard";

/** A control's hit area in the shape's frame (y up): a circle, or a box from its lower-left corner. */
export type Hit = { kind: "circle"; x: number; y: number; r: number } | { kind: "box"; x: number; y: number; w: number; d: number };

export type PartControl = {
  /** Which of the part's controls: its kind, or a board button's printed label. */
  id: string;
  kind: ControlKind;
  /** A board button's printed label (RESET, BOOT, …). */
  label?: string;
  hit: Hit;
  /** The middle it turns or tilts about, in the shape's frame. */
  centre: { x: number; y: number };
  /** The features that move with it, by index: the live layer draws them, the still drawing leaves them out. */
  moving: number[];
};

type Cyl = Extract<Feature, { kind: "cylinder" }>;
type Box = Extract<Feature, { kind: "box" }>;

const standing = (shape: PartShape) =>
  shape.features.map((f, i) => ({ f, i })).filter((x): x is { f: Cyl; i: number } => x.f.kind === "cylinder" && x.f.axis === "z");
const top = (f: Cyl) => f.z + f.h;
const highest = <T extends { f: Cyl }>(list: T[]): T | undefined => list.reduce<T | undefined>((a, b) => (!a || top(b.f) > top(a.f) ? b : a), undefined);
const boxHit = (f: { x: number; y: number; w: number; d: number }): Hit => ({ kind: "box", x: f.x, y: f.y, w: f.w, d: f.d });

/** The board buttons by printed label: which restart the program. */
const RESETS = new Set(["RESET", "RST", "EN"]);
const ONBOARD = new Set(["BOOT", "BOOTSEL", "BUTTON"]);

function controlsOfShape(type: string, shape: PartShape): PartControl[] {
  const f = shape.features;
  switch (type) {
    case "push-button-6mm": {
      // The switch body's square, round its plunger: the cap is too small to find with a finger alone.
      const body = f.find((x): x is Box => x.kind === "box" && x.label === "switch body");
      const cap = highest(standing(shape));
      if (!body || !cap) return [];
      return [{ id: "button", kind: "button", hit: boxHit(body), centre: { x: cap.f.x, y: cap.f.y }, moving: [] }];
    }
    case "limit-switch": {
      // The hinge lever (the highest box) and its roller at the free end.
      const boxes = f.map((x, i) => ({ x, i })).filter((b): b is { x: Box; i: number } => b.x.kind === "box");
      const lever = boxes.reduce<{ x: Box; i: number } | undefined>((a, b) => (!a || b.x.z > a.x.z ? b : a), undefined);
      const roller = f.map((x, i) => ({ x, i })).find((c): c is { x: Cyl; i: number } => c.x.kind === "cylinder" && c.x.axis !== "z");
      if (!lever) return [];
      const r = roller?.x;
      const x0 = Math.min(lever.x.x, r ? r.x - r.diameter / 2 : Infinity), x1 = Math.max(lever.x.x + lever.x.w, r ? r.x + r.diameter / 2 : -Infinity);
      const y0 = Math.min(lever.x.y, r ? r.y : Infinity), y1 = Math.max(lever.x.y + lever.x.d, r ? r.y + r.h : -Infinity);
      return [{ id: "lever", kind: "lever", hit: { kind: "box", x: x0, y: y0, w: x1 - x0, d: y1 - y0 }, centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, moving: [] }];
    }
    case "joystick-ky023": {
      // The cap (the dome) and what stands under it on the same axis above the gimbal's housing tilt together.
      const dome = f.map((x, i) => ({ x, i })).find((d) => d.x.kind === "dome");
      if (!dome || dome.x.kind !== "dome") return [];
      const { x, y, diameter } = dome.x;
      const gimbal = Math.max(0, ...f.filter((b): b is Box => b.kind === "box" && b.finish === "metal").map((b) => b.z + b.h));
      const moving = f.flatMap((g, i) => ((g.kind === "cylinder" && g.axis === "z") || g.kind === "dome") && Math.hypot(g.x - x, g.y - y) < 0.01 && g.z >= gimbal ? [i] : []);
      return [{ id: "stick", kind: "stick", hit: { kind: "circle", x, y, r: diameter / 2 }, centre: { x, y }, moving }];
    }
    case "potentiometer-10k": {
      // The whole round body: a finger turns it by the shaft, which is small from above.
      const all = standing(shape);
      const shaft = highest(all);
      const widest = all.reduce<Cyl | undefined>((a, b) => (!a || b.f.diameter > a.diameter ? b.f : a), undefined);
      if (!shaft || !widest) return [];
      return [{ id: "knob", kind: "knob", hit: { kind: "circle", x: shaft.f.x, y: shaft.f.y, r: widest.diameter / 2 }, centre: { x: shaft.f.x, y: shaft.f.y }, moving: [] }];
    }
    case "rotary-encoder-ky040": {
      const all = standing(shape);
      const shaft = highest(all);
      if (!shaft) return [];
      const { x, y } = shaft.f;
      // Its square body round the shaft, and the flat's mark on the shaft's top, which turns with it.
      const body = f.find((b): b is Box => b.kind === "box" && b.finish === "metal" && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.d);
      const mark = f.findIndex((b) => b.kind === "box" && b.h < 0.2 && b.z >= top(shaft.f) - 0.01);
      const r = body ? Math.max(body.w, body.d) / 2 : shaft.f.diameter;
      return [{ id: "encoder", kind: "encoder", hit: { kind: "circle", x, y, r }, centre: { x, y }, moving: mark >= 0 ? [mark] : [] }];
    }
  }
  // A board's own buttons, by their printed labels; the reset first.
  const out: PartControl[] = [];
  for (const b of f) {
    if (b.kind !== "box" || !b.label) continue;
    const name = b.label.toUpperCase();
    const kind: ControlKind | null = RESETS.has(name) ? "reset" : ONBOARD.has(name) ? "onboard" : null;
    if (kind) out.push({ id: b.label, kind, label: b.label, hit: boxHit(b), centre: { x: b.x + b.w / 2, y: b.y + b.d / 2 }, moving: [] });
  }
  return out.sort((a, b) => (a.kind === "reset" ? 0 : 1) - (b.kind === "reset" ? 0 : 1));
}

const cache = new WeakMap<PartShape, Map<string, PartControl[]>>();
/** The controls on a part, reset first; none for a part without any. */
export function controlsOf(type: string, shape: PartShape | null): PartControl[] {
  if (!shape) return [];
  let byType = cache.get(shape);
  if (!byType) cache.set(shape, (byType = new Map()));
  let out = byType.get(type);
  if (!out) byType.set(type, (out = controlsOfShape(type, shape)));
  return out;
}

const skips = new WeakMap<PartShape, Map<string, readonly number[]>>();
/**
 * The features the live layer draws instead of the still drawing, by index:
 * what a control moves (a joystick's cap, an encoder's mark) and a servo's
 * horn. The same array for the same part, so the still drawing's memo holds.
 */
export function movingOf(type: string, shape: PartShape | null): readonly number[] {
  if (!shape) return [];
  let byType = skips.get(shape);
  if (!byType) skips.set(shape, (byType = new Map()));
  let out = byType.get(type);
  if (!out) {
    const horn = shape.features.flatMap((f, i) => (f.kind === "box" && f.servoHorn ? [i] : []));
    byType.set(type, (out = [...controlsOf(type, shape).flatMap((c) => c.moving), ...horn]));
  }
  return out;
}

// ---- what a hand does

/** A potentiometer's travel from end to end, degrees: a look (a common rotary pot turns about 300°). */
export const POT_TRAVEL = 300;
/** A drag round a rotary encoder this far is one detent. */
export const DETENT_DEG = 15;
/** A drag this far from the joystick's middle, in its cap's radii, is the stick fully over. */
export const STICK_REACH = 0.8;
/** How long a click (a press without a drag) holds a switch down, ms: long enough for a program's loop to see it. */
export const CLICK_MS = 200;
/** A notch of the wheel, or Page Up, turns a potentiometer this many per cent. */
export const KNOB_STEP = 5;

export type Held = { pressed?: boolean; stick?: { x: number; y: number }; turn?: number; position?: number };

/** What a control reads now: the console's visual, or where a hand left it. */
export function controlState(kind: ControlKind, v: SimVisual | undefined, held: Held | undefined): Required<Held> {
  const pressed = held?.pressed ?? (v?.kind === "button" || v?.kind === "stick" || v?.kind === "encoder" ? v.pressed : false);
  return {
    pressed: kind === "knob" ? false : pressed,
    stick: held?.stick ?? (v?.kind === "stick" ? { x: v.x, y: v.y } : { x: 0, y: 0 }),
    turn: held?.turn ?? (v?.kind === "knob" ? v.turn : 50),
    position: held?.position ?? (v?.kind === "encoder" ? v.position : 0),
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * A drag's point on the screen (from the control's middle, y down) in the
 * part's own unturned frame (y down): the part is drawn `turn` quarter turns
 * clockwise, so the point is turned back as many.
 */
export function unturn(x: number, y: number, turn: number): { x: number; y: number } {
  let p = { x, y };
  for (let k = 0; k < turn % 4; k++) p = { x: p.y, y: -p.x };
  return { x: p.x + 0, y: p.y + 0 };
}

/** The joystick's axes for a drag point in its own frame (y down): right and up are positive, whole per cent. */
export function stickAt(x: number, y: number): { x: number; y: number } {
  const axis = (v: number) => Math.round(clamp((v / STICK_REACH) * 100, -100, 100)) + 0;
  return { x: axis(x), y: axis(-y) };
}

/** The angle of a point about the middle, degrees, clockwise on the screen (y down). */
export const angleOf = (x: number, y: number): number => (Math.atan2(y, x) * 180) / Math.PI;

/** The way from one angle to the next, the short way round, degrees. */
export function sweep(from: number, to: number): number {
  let d = to - from;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/** A potentiometer turned `deg` clockwise from `turn` per cent, kept to its travel. */
export const turnBy = (turn: number, deg: number): number => Math.round(clamp(turn + (deg / POT_TRAVEL) * 100, 0, 100));

/** The scene knob each control sets, with its value. */
export type SceneSet = { id: SceneKnob["id"]; value: SceneValue };
