// Hands on the bench's parts (R215): which control of a part lies under a
// point on the desk, wherever the maker moved or turned the part (R173); how
// a drag there reads in the part's own frame, as the Picture view's controls
// read it (src/picture/controls.ts, R214); which of the part's features move
// with each control and how far, for the stage to move them; and what the
// bench's root says of its screens and pressed controls for tests. Pure.

import { controlsOf, controlState, DETENT_DEG, POT_TRAVEL, type ControlKind, type Held, type Hit, type PartControl } from "../picture/controls";
import { screensOf } from "../picture/liveLook";
import type { Feature, PartShape } from "../parts/shapes";
import type { SimVisual } from "../sim/types";
import type { BenchPlace } from "./benchStage";
import type { BenchItem } from "./layout";

type Cyl = Extract<Feature, { kind: "cylinder" }>;
type Box = Extract<Feature, { kind: "box" }>;

/** cos and sin of quarter turns, exactly. */
function turnBy(turn: number): [number, number] {
  const q = ((Math.round(turn) % 4) + 4) % 4;
  return [[1, 0], [0, 1], [-1, 0], [0, -1]][q] as [number, number];
}

/** A point of the part's shape (its own frame, mm) on the desk, where the maker put the part. */
export function shapeToDesk(item: BenchItem, place: BenchPlace | undefined, [sx, sy]: readonly [number, number]): [number, number] {
  const cx = item.x + item.size[0] / 2, cy = item.y + item.size[1] / 2;
  const [c, s] = turnBy(place?.turn ?? 0);
  const dx = item.origin[0] + sx - cx, dy = item.origin[1] + sy - cy;
  return [cx + (place?.x ?? 0) + c * dx - s * dy, cy + (place?.y ?? 0) + s * dx + c * dy];
}

/** A point on the desk in the part's shape's own frame: `shapeToDesk` undone. */
export function deskToShape(item: BenchItem, place: BenchPlace | undefined, [x, y]: readonly [number, number]): [number, number] {
  const cx = item.x + item.size[0] / 2, cy = item.y + item.size[1] / 2;
  const [c, s] = turnBy(place?.turn ?? 0);
  const dx = x - cx - (place?.x ?? 0), dy = y - cy - (place?.y ?? 0);
  // Turned back: the transpose of the turn.
  return [cx + c * dx + s * dy - item.origin[0] + 0, cy - s * dx + c * dy - item.origin[1] + 0];
}

/** Whether a point of the shape's frame is inside a control's hit area. */
export function inHit(h: Hit, x: number, y: number): boolean {
  return h.kind === "circle" ? Math.hypot(x - h.x, y - h.y) <= h.r : x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.d;
}

/** A control's reach from its middle: its circle's radius, or half its box's longer side. */
export const reachOf = (h: Hit): number => (h.kind === "circle" ? h.r : Math.max(h.w, h.d) / 2) || 1;

/** The bench's controls on a part: the Picture view's, from the same shape. */
export const benchControls = (item: BenchItem): PartControl[] => controlsOf(item.part.type, item.shape);

/** The control of a part under a point on the desk, or null. */
export function controlAt(item: BenchItem, place: BenchPlace | undefined, desk: readonly [number, number]): PartControl | null {
  const controls = benchControls(item);
  if (!controls.length) return null;
  const [x, y] = deskToShape(item, place, desk);
  return controls.find((c) => inHit(c.hit, x, y)) ?? null;
}

/**
 * A point of a drag on the desk as a control event's point: from the
 * control's middle, in its reaches, x right and y down as the part's own
 * unturned frame is seen from above (the Picture view's way, with no turn
 * left to undo).
 */
export function handPoint(item: BenchItem, place: BenchPlace | undefined, c: PartControl, desk: readonly [number, number]): { x: number; y: number } {
  const [x, y] = deskToShape(item, place, desk);
  const r = reachOf(c.hit);
  return { x: (x - c.centre.x) / r + 0, y: -(y - c.centre.y) / r + 0 };
}

/**
 * Where a control and its part's own axes show on the screen, in client
 * pixels (y down): the control's middle, and how far one millimetre along the
 * part's +x and +y goes.
 */
export type HandFrame = { c: readonly [number, number]; ex: readonly [number, number]; ey: readonly [number, number] };

/** Below this the part's two axes are too nearly one line on the screen to tell apart (a side-on view). */
const EDGE_ON = 0.3;

/**
 * A pointer on the screen as `handPoint` gives a point on the desk: in the
 * part's own frame, from the control's middle, in its reaches, y down. Read
 * in screen pixels, so a drag works from any side: where the part's two
 * axes show apart (any view from above or below) the pointer is undone
 * through them exactly; side-on (the Front and Side views, a grazing angle),
 * the axis that still shows gives one direction and the screen's own
 * upward the other, at that axis's scale.
 */
export function screenHand(f: HandFrame, [px, py]: readonly [number, number], reach: number): { x: number; y: number } {
  const dx = px - f.c[0], dy = py - f.c[1];
  const [ax, ay] = f.ex, [bx, by] = f.ey;
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  const det = ax * by - ay * bx;
  let u: number, v: number;
  if (la > 0 && lb > 0 && Math.abs(det) >= EDGE_ON * la * lb) {
    u = (dx * by - dy * bx) / det;
    v = (ax * dy - ay * dx) / det;
  } else if (la >= lb && la > 0) {
    // +x shows: +y is a quarter turn from it, upward on the screen when +x points right.
    u = (dx * ax + dy * ay) / (la * la);
    v = (dx * ay - dy * ax) / (la * la);
  } else if (lb > 0) {
    // +y shows: +x is a quarter turn the other way from it.
    u = (-dx * by + dy * bx) / (lb * lb);
    v = (dx * bx + dy * by) / (lb * lb);
  } else return { x: 0, y: 0 };
  return { x: u / reach + 0, y: -v / reach + 0 };
}

// ---- what moves

/**
 * How a control's pieces move: `press` down by `travel` mm, `lever` turned
 * down about its hinge by `angle` radians about `axis`, `tilt` (a stick,
 * also pressed down), `turn` about its upright axis (an encoder also
 * pressed down).
 */
export type Motion = "press" | "lever" | "tilt" | "turn";
export type Rig = {
  control: string;
  kind: ControlKind;
  motion: Motion;
  /** The features that move, by index. */
  pieces: number[];
  /** What they move about, in the shape's frame (mm). */
  pivot: [number, number, number];
  /** How far a press takes it down, mm; a lever's turn when pressed and at rest (radians, signed about `axis`). */
  travel: number;
  angle: number;
  rest: number;
  axis: "x" | "y";
  /** The top of a turning shaft: where its mark is drawn (a knob's slot), and its radius. */
  top?: { z: number; r: number };
};

/** How far a stick leans at full travel, radians (a look: a KY-023's stick leans about 25°). */
export const STICK_LEAN = (22 * Math.PI) / 180;
/** How far a limit switch's lever stands up off its case at rest, radians (a look: the drawing's lever lies flat). */
export const LEVER_REST = (7 * Math.PI) / 180;
/** How far a tactile switch's plunger goes down, mm (a look: they travel about a quarter of a millimetre, drawn a little more). */
export const PRESS_MM = 0.4;

const standing = (shape: PartShape) =>
  shape.features.map((f, i) => ({ f, i })).filter((x): x is { f: Cyl; i: number } => x.f.kind === "cylinder" && x.f.axis === "z");
const highest = (shape: PartShape) => standing(shape).reduce<{ f: Cyl; i: number } | undefined>((a, b) => (!a || b.f.z + b.f.h > a.f.z + a.f.h ? b : a), undefined);

/** Which features move with a control, and how: from the same shape the Picture view reads. Null where none can (no such feature). */
export function controlRig(shape: PartShape, c: PartControl): Rig | null {
  const f = shape.features;
  const base = { control: c.id, kind: c.kind, travel: 0, angle: 0, rest: 0, axis: "x" as const };
  switch (c.kind) {
    case "button": {
      const cap = highest(shape);
      return cap ? { ...base, motion: "press", pieces: [cap.i], pivot: [cap.f.x, cap.f.y, cap.f.z], travel: PRESS_MM } : null;
    }
    case "lever": {
      // The lever (the highest box) and its roller turn down about the lever's far end from the roller.
      const boxes = f.map((x, i) => ({ x, i })).filter((b): b is { x: Box; i: number } => b.x.kind === "box");
      const lever = boxes.reduce<{ x: Box; i: number } | undefined>((a, b) => (!a || b.x.z > a.x.z ? b : a), undefined);
      if (!lever) return null;
      const roller = f.findIndex((x) => x.kind === "cylinder" && x.axis !== "z");
      const r = roller >= 0 ? (f[roller] as Cyl) : null;
      const L = lever.x;
      // What it comes down onto: the highest box under it.
      const below = Math.max(0, ...boxes.filter((b) => b.i !== lever.i).map((b) => b.x.z + b.x.h));
      const drop = Math.max(0.3, L.z - below);
      const alongX = L.w >= L.d;
      const span = alongX ? L.w : L.d;
      const rollerAt = r ? (alongX ? r.x : r.y) : alongX ? L.x + L.w : L.y + L.d;
      const mid = alongX ? L.x + L.w / 2 : L.y + L.d / 2;
      // The hinge is the end away from the roller.
      const far = rollerAt >= mid ? 1 : -1;
      const hinge: [number, number, number] = alongX ? [far > 0 ? L.x : L.x + L.w, L.y + L.d / 2, L.z] : [L.x + L.w / 2, far > 0 ? L.y : L.y + L.d, L.z];
      const lean = Math.atan2(drop, span);
      // Down at the roller's end: about y, +x goes down for a positive turn; about x, +y goes down for a negative one.
      // At rest it stands up a little, so the press shows: up off the case, then down onto it.
      const down = alongX ? far : -far;
      return { ...base, motion: "lever", pieces: roller >= 0 ? [lever.i, roller] : [lever.i], pivot: hinge, angle: down * lean, rest: -down * LEVER_REST, axis: alongX ? "y" : "x" };
    }
    case "stick": {
      if (!c.moving.length) return null;
      const z = Math.min(...c.moving.map((i) => (f[i] as { z: number }).z));
      // It turns in its gimbal, inside the housing it stands on (the middle of its height), as a real stick does:
      // the cap swings over the module rather than dipping into what stands round it.
      const housing = f.find((b): b is Box => b.kind === "box" && Math.abs(b.z + b.h - z) < 0.01 && c.centre.x > b.x && c.centre.x < b.x + b.w && c.centre.y > b.y && c.centre.y < b.y + b.d);
      return { ...base, motion: "tilt", pieces: [...c.moving], pivot: [c.centre.x, c.centre.y, housing ? housing.z + housing.h / 2 : z], travel: 0.6 };
    }
    case "knob":
    case "encoder": {
      const shaft = highest(shape);
      if (!shaft) return null;
      const pieces = [shaft.i, ...c.moving.filter((i) => i !== shaft.i)];
      return {
        ...base, motion: "turn", pieces, pivot: [shaft.f.x, shaft.f.y, shaft.f.z], travel: c.kind === "encoder" ? 0.5 : 0,
        top: { z: shaft.f.z + shaft.f.h, r: shaft.f.diameter / 2 },
      };
    }
    case "reset":
    case "onboard": {
      // The button's own box, found by its label and place.
      const i = f.findIndex((b) => b.kind === "box" && b.label === c.label && Math.abs(b.x + b.w / 2 - c.centre.x) < 0.01 && Math.abs(b.y + b.d / 2 - c.centre.y) < 0.01);
      if (i < 0) return null;
      const b = f[i] as Box;
      return { ...base, motion: "press", pieces: [i], pivot: [c.centre.x, c.centre.y, b.z], travel: Math.min(PRESS_MM, b.h / 2) };
    }
  }
}

/** Where a control's pieces are now: down by `dz` mm, turned by `rx`, `ry`, `rz` radians about the pivot (anticlockwise from above for `rz`). */
export type Pose = { dz: number; rx: number; ry: number; rz: number };

/** A control's pose for what it reads (the console's, or where a hand holds it). */
export function controlPose(rig: Rig, state: Required<Held>): Pose {
  const pose: Pose = { dz: 0, rx: 0, ry: 0, rz: 0 };
  switch (rig.motion) {
    case "press":
      pose.dz = state.pressed ? -rig.travel : 0;
      break;
    case "lever":
      pose[rig.axis === "x" ? "rx" : "ry"] = state.pressed ? rig.angle : rig.rest;
      break;
    case "tilt":
      // Right leans the top to +x, up to +y (the Picture view's axes); a corner leans no further than a side, as in its round gate.
      const far = Math.max(1, Math.hypot(state.stick.x, state.stick.y) / 100);
      pose.ry = (state.stick.x / 100 / far) * STICK_LEAN + 0;
      pose.rx = -(state.stick.y / 100 / far) * STICK_LEAN + 0;
      pose.dz = state.pressed ? -rig.travel : 0;
      break;
    case "turn": {
      // As the Picture view turns them: a pot's slot from one end of its travel to the other, an encoder a detent a step; clockwise is negative.
      const deg = rig.kind === "knob" ? -((state.turn / 100) * POT_TRAVEL - POT_TRAVEL / 2) : -state.position * DETENT_DEG;
      pose.rz = (deg * Math.PI) / 180 + 0;
      pose.dz = rig.kind === "encoder" && state.pressed ? -rig.travel : 0;
      break;
    }
  }
  return pose;
}

/** Each control's state on the bench, by `part:control`: the console's visual, or where a hand holds it. */
export function controlStates(
  items: readonly BenchItem[],
  visuals: ReadonlyMap<string, SimVisual> | null,
  held: ReadonlyMap<string, ReadonlyMap<string, Held>>,
): Map<string, Required<Held>> {
  const out = new Map<string, Required<Held>>();
  for (const item of items) {
    const id = item.part.id;
    for (const c of benchControls(item)) out.set(`${id}:${c.id}`, controlState(c.kind, visuals?.get(id), held.get(id)?.get(c.id)));
  }
  return out;
}

/** What is pressed now, `part:control`, sorted: for the root's `data-pressed`. */
export function pressedNow(states: ReadonlyMap<string, Required<Held>>): string {
  return [...states].flatMap(([k, s]) => (s.pressed ? [k] : [])).sort().join(" ");
}

// ---- what the screens show

/** A visual's few words for a data attribute: its text, its lit LEDs, its digits, its picture's version, its refreshes. */
export function visualWords(v: SimVisual | undefined): string | null {
  switch (v?.kind) {
    case "oled":
    case "hdmi":
      return `${v.kind}:${v.lines.map((l) => l.trim()).filter(Boolean).join(" / ")}`;
    case "matrix":
      return `matrix:${v.rows.reduce((n, r) => n + [...Array(8).keys()].filter((b) => (r >> b) & 1).length, 0)}`;
    case "digits":
      return `digits:${v.cells.map((c) => c.toString(16)).join(",")}:${Math.round(v.level * 100)}`;
    case "epaper":
      return `epaper:${v.refreshes}${v.busy ? ":busy" : ""}`;
    case "screen":
      return `screen:${v.version}:${Math.round(v.light * 100)}`;
    default:
      return null;
  }
}

/** What each part's screen shows, `part=words`, in the desk's order: for the root's `data-screens`. */
export function screensNow(items: readonly BenchItem[], visuals: ReadonlyMap<string, SimVisual> | null): string {
  const out: string[] = [];
  for (const item of items) {
    if (!item.shape || !screensOf(item.shape).length) continue;
    const words = visualWords(visuals?.get(item.part.id));
    if (words) out.push(`${item.part.id}=${words}`);
  }
  return out.join(" | ");
}
