// The bench's jumper wires (R194): every wire of the design, and every cable,
// drawn between the parts on the desk, coloured as the Picture view colours
// them (power, ground, a jumper colour per signal net), and what each carries
// while the console runs. Pure: where each end is, the way each wire takes and
// how a live state looks are worked out here; benchStage.ts only draws them.
//
// Frames, millimetres, z up: a part's shape frame (src/parts/shapes.ts); the
// layout's desk frame, where `benchLayout` puts each part (its shape frame
// moved by `origin` and raised by `lift`); and the desk as the maker arranged
// it, each part moved and turned about its footprint's centre by its
// `BenchPlace` (R173).
//
// An end is on a pin's real place only where the shape's data gives one
// (`pinSpots`); every other end is on a pad of the part's plate (plates.ts).

import type { Flow } from "../checks/flow";
import type { Design } from "../design/types";
import { partText, pinLabelText } from "../i18n/partText";
import type { Lang } from "../i18n/lang";
import { getPart } from "../parts/catalog";
import { headerSpot, type PartShape } from "../parts/shapes";
import { resolvePins } from "../parts/types";
import { wireNets, type WireNet } from "../picture/nets";
import type { LiveWire } from "../sim/liveWires";
import type { BenchPlace } from "./benchStage";
import type { BenchItem } from "./layout";
import { PLATE, type PlateRow } from "./plates";

export type Vec3 = [number, number, number];
/** Where a plug meets its pin: the plug's foot, and the way the plug (and the wire out of it) points. */
export type End = { x: number; y: number; z: number; dir: Vec3 };

/** A jumper's plug (a Dupont housing), mm: its side and length. A cable's plug is larger. */
export const PLUG = { side: 2.5, length: 14 } as const;
export const CABLE_PLUG = { side: 5, length: 9 } as const;
/** The wire's and the cable's radius, mm (a look: a 24 AWG jumper's insulation, a servo lead). */
export const WIRE_R = 0.65;
export const CABLE_R = 1.5;

const UP: Vec3 = [0, 0, 1];

/**
 * Every pin a shape places (R182), in the shape's frame, where a jumper's
 * plug meets it: over a male pin standing up (the plug slides down to the
 * header's plastic), on a socket's mouth, on the short end of a pin soldered
 * from below, along a right-angle pin, or on a plated hole's pad. Positions
 * are the shape's own `headerSpot`s, so `pinSpots` and this never disagree
 * (wires.test.ts holds them together).
 */
export function pinEnds(shape: PartShape): Map<string, End> {
  const out = new Map<string, End>();
  for (const f of shape.features) {
    if (f.kind === "header" && f.pinIds) {
      f.pinIds.forEach((id, k) => {
        if (id === null || k >= f.pins * f.rows) return;
        const [x, y] = headerSpot(f, k);
        // The heights are the renderer's (shapeMesh.ts): plastic 2.5 mm, pins and sockets 8.5 mm, a pin
        // soldered from below showing 1 mm over the board, a right-angle pin 6 mm out at 1.25 mm up.
        if (f.style === "female") out.set(id, { x, y, z: f.z + 8.5, dir: UP });
        else if (f.style === "male-up") out.set(id, { x, y, z: f.z + 2.5, dir: UP });
        else if (f.style === "male-down") out.set(id, { x, y, z: f.z + 1, dir: UP });
        else if (f.along === "y") out.set(id, { x: x + f.pitch / 2, y, z: f.z + 1.25, dir: [1, 0, 0] });
        else out.set(id, { x, y: y - f.pitch / 2, z: f.z + 1.25, dir: [0, -1, 0] });
      });
    } else if (f.kind === "pcb" && f.plated && f.platedIds) {
      f.platedIds.forEach((id, k) => {
        const hole = f.plated?.[k];
        if (id === null || !hole) return;
        out.set(id, { x: f.x + hole[0], y: f.y + hole[1], z: f.t, dir: UP });
      });
    }
  }
  return out;
}

/** One end of a wire on the bench: its part, its pin (or socket), whether it is on the part's plate, and where, in the layout's desk frame. */
export type WireEnd = { part: string; pin: string; onPlate: boolean; at: End };
export type BenchWire = {
  id: string;
  kind: "wire" | "cable";
  /** A wire's colour family (as the Picture view's); null for a cable, which takes its socket's colour. */
  net: WireNet | null;
  a: WireEnd;
  b: WireEnd;
  /** Its place among the wires between the same two parts, centred on 0: they fan out side by side. */
  spread: number;
};

/** The ends of a part's pins in the layout's desk frame: a placed pin's own end, else its plate's pad. */
function endOf(item: BenchItem, ends: Map<string, End> | null, row: PlateRow): WireEnd | null {
  const own = row.kind === "pin" ? ends?.get(row.id) : undefined;
  if (own) return { part: item.part.id, pin: row.id, onPlate: false, at: { ...own, x: own.x + item.origin[0], y: own.y + item.origin[1], z: own.z + item.lift } };
  const pad = item.plate?.pads.find((p) => p.kind === row.kind && p.id === row.id);
  if (!pad || !item.plate) return null;
  return { part: item.part.id, pin: row.id, onPlate: true, at: { x: item.plate.x + pad.x, y: item.plate.y + pad.y, z: PLATE.t, dir: UP } };
}

/** Every wire and cable of the design with both its ends on the bench. */
export function benchWires(design: Design, items: BenchItem[]): BenchWire[] {
  const byId = new Map(items.map((i) => [i.part.id, i]));
  const ends = new Map(items.map((i) => [i.part.id, i.shape ? pinEnds(i.shape) : null]));
  const nets = wireNets(design);
  const out: BenchWire[] = [];
  const add = (id: string, kind: BenchWire["kind"], net: WireNet | null, a: { part: string; pin: string; k: PlateRow["kind"] }, b: typeof a) => {
    const [ia, ib] = [byId.get(a.part), byId.get(b.part)];
    if (!ia || !ib) return;
    const ea = endOf(ia, ends.get(a.part) ?? null, { kind: a.k, id: a.pin });
    const eb = endOf(ib, ends.get(b.part) ?? null, { kind: b.k, id: b.pin });
    if (ea && eb) out.push({ id, kind, net, a: ea, b: eb, spread: 0 });
  };
  for (const w of design.wires) add(w.id, "wire", nets.get(w.id) ?? { type: "signal", net: 0 }, { part: w.a.part, pin: w.a.pin, k: "pin" }, { part: w.b.part, pin: w.b.pin, k: "pin" });
  for (const c of design.cables) add(c.id, "cable", null, { part: c.a.part, pin: c.a.port, k: "port" }, { part: c.b.part, pin: c.b.port, k: "port" });
  // Wires between the same two parts fan out side by side, in the design's order.
  const pairs = new Map<string, BenchWire[]>();
  for (const w of out) {
    const key = [w.a.part, w.b.part].sort().join("\0");
    pairs.set(key, [...(pairs.get(key) ?? []), w]);
  }
  for (const group of pairs.values()) group.forEach((w, i) => (w.spread = i - (group.length - 1) / 2));
  return out;
}

/** The printed label of each pad of a part's plate, in the maker's language: a pin's label, a socket's name. */
export function plateLabels(design: Design, item: BenchItem, lang: Lang): string[] {
  const def = getPart(item.part.type);
  const pins = def ? resolvePins(def, item.part.settings) : [];
  return (item.plate?.pads ?? []).map((p) => {
    if (p.kind === "port") return partText(lang, item.part.type).port(p.id);
    const pin = pins.find((x) => x.id === p.id);
    return pin ? pinLabelText(lang, pin.label) : p.id;
  });
}

/** A point of the layout's desk frame where the maker has put the part: moved by `place` and turned about its footprint's centre. */
export function toDesk(item: BenchItem, place: BenchPlace | undefined, p: Vec3): Vec3 {
  const cx = item.x + item.size[0] / 2, cy = item.y + item.size[1] / 2;
  const [c, s] = turnBy(place?.turn ?? 0);
  const [dx, dy] = [p[0] - cx, p[1] - cy];
  return [cx + (place?.x ?? 0) + c * dx - s * dy, cy + (place?.y ?? 0) + s * dx + c * dy, p[2]];
}

/** A direction turned with the part. */
export function turnDir(place: BenchPlace | undefined, d: Vec3): Vec3 {
  const [c, s] = turnBy(place?.turn ?? 0);
  return [c * d[0] - s * d[1] + 0, s * d[0] + c * d[1] + 0, d[2]];
}

/** cos and sin of quarter turns, exactly. */
function turnBy(turn: number): [number, number] {
  const q = ((Math.round(turn) % 4) + 4) % 4;
  return [[1, 0], [0, 1], [-1, 0], [0, -1]][q] as [number, number];
}

/** An end where the maker has put its part. */
export function endOnDesk(item: BenchItem, place: BenchPlace | undefined, e: End): End {
  const [x, y, z] = toDesk(item, place, [e.x, e.y, e.z]);
  return { x, y, z, dir: turnDir(place, e.dir) };
}

/** What a wire keeps clear of: each part's footprint on the desk and its height. */
export type Block = { x0: number; y0: number; x1: number; y1: number; h: number };

/** Each part's footprint where the maker has put it, turned with it. */
export function blocks(items: BenchItem[], places: ReadonlyMap<string, BenchPlace>, raise: ReadonlyMap<string, number> = new Map()): Block[] {
  return items.map((i) => {
    const p = places.get(i.part.id);
    const a = toDesk(i, p, [i.x, i.y, 0]), b = toDesk(i, p, [i.x + i.size[0], i.y + i.size[1], 0]);
    return { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]), h: i.size[2] + (raise.get(i.part.id) ?? 0) };
  });
}

/** Where along the segment a→b (0..1) it is inside the rectangle, or null. */
function crossing(ax: number, ay: number, bx: number, by: number, r: Block): [number, number] | null {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - r.x0], [dx, r.x1 - ax], [-dy, ay - r.y0], [dy, r.y1 - ay]] as const) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/** How far over what it crosses a wire's arc stays, mm. */
export const CLEAR = 5;

/**
 * The points a wire's curve runs through, from the top of one plug to the
 * top of the other: out of each plug the way it points, up to the arc's
 * shoulders, and over the middle with a little sag, high enough to clear
 * every part the straight line between its ends crosses. `spread` fans
 * wires between the same two parts out side by side. `plug` is the plug's length.
 */
export function wirePath(a: End, b: End, under: Block[], spread = 0, plug: number = PLUG.length): Vec3[] {
  const top = (e: End): Vec3 => [e.x + e.dir[0] * plug, e.y + e.dir[1] * plug, e.z + e.dir[2] * plug];
  const pa = top(a), pb = top(b);
  // A short way out of the plug, the way it points, and then a little up if it points sideways.
  const lead = (p: Vec3, e: End): Vec3 => [p[0] + e.dir[0] * 3, p[1] + e.dir[1] * 3, p[2] + e.dir[2] * 3 + (e.dir[2] < 0.5 ? 2 : 0)];
  const la = lead(pa, a), lb = lead(pb, b);
  const dist = Math.hypot(lb[0] - la[0], lb[1] - la[1]);
  // Over everything the straight line between the ends crosses (the ends' own parts too).
  let over = 0;
  for (const r of under) if (crossing(la[0], la[1], lb[0], lb[1], r)) over = Math.max(over, r.h);
  const sag = Math.min(8, dist * 0.06);
  const h = Math.max(la[2], lb[2]) + 3 + Math.min(14, dist * 0.05);
  const peak = Math.max(h, over + CLEAR + sag) + Math.abs(spread) * 1.2;
  // Sideways, across the way from a to b: the fan.
  const [nx, ny] = dist > 0.01 ? [-(lb[1] - la[1]) / dist, (lb[0] - la[0]) / dist] : [1, 0];
  const side = spread * 2.4;
  const at = (t: number, z: number, s: number): Vec3 => [la[0] + (lb[0] - la[0]) * t + nx * side * s, la[1] + (lb[1] - la[1]) * t + ny * side * s, z];
  if (dist < 14) {
    // Two pins close together: one loop over them.
    return [pa, la, at(0.5, peak, 1), lb, pb];
  }
  const s = Math.min(0.25, 16 / dist);
  return [pa, la, at(s, peak, 0.6), at(0.5, peak - sag, 1), at(1 - s, peak, 0.6), lb, pb];
}

/** How a wire looks while the console runs: its glow, and the pattern that moves along it (mm/s, + from a to b). */
export type WireLook = { glow: number; pattern: "none" | "steady" | "pulse" | "dots"; speed: number; spacing: number };

const STILL: WireLook = { glow: 0, pattern: "none", speed: 0, spacing: 0 };

/**
 * A live state (src/sim/liveWires.ts) as the bench draws it: a supply a
 * steady tint, a level driven high a steady glow, a PWM pulses whose pace
 * follows its duty, a bus sparse dots, an analog level a glow as strong as
 * it is. Low, floating, ground and nothing running: no glow. A pattern moves
 * only along a wire whose way `flow` gives (R68, R166), never a guessed way;
 * with reduced motion nothing moves and a steady tint stands for it.
 */
export function wireLook(live: LiveWire | undefined, flow: Flow | undefined, reduced: boolean): WireLook {
  if (!live || live.idle) return STILL;
  // The live wire's own way (a wave's, a motor current's) where it gives one, else the static flow map's.
  const dir = live.flow ?? flow;
  const way = dir === "forward" ? 1 : dir === "backward" ? -1 : 0;
  const moving = way !== 0 && !reduced;
  // A driven motor's wire (R195): its current, at a speed and brightness from the share of the supply across the motor.
  if (live.drive !== undefined) {
    const drive = Math.max(0, Math.min(1, live.drive));
    return moving ? { glow: 0.5 + 0.5 * drive, pattern: "pulse", speed: way * (18 + 60 * drive), spacing: 24 } : { glow: 0.3 + 0.5 * drive, pattern: "steady", speed: 0, spacing: 0 };
  }
  switch (live.state) {
    case "power":
      return { glow: 0.25, pattern: "steady", speed: 0, spacing: 0 };
    case "high":
      return moving ? { glow: 0.9, pattern: "pulse", speed: way * 22, spacing: 36 } : { glow: 0.6, pattern: "steady", speed: 0, spacing: 0 };
    case "pwm": {
      const duty = Math.max(0, Math.min(1, live.amount ?? 0.5));
      return moving ? { glow: 0.5 + 0.6 * duty, pattern: "pulse", speed: way * (18 + 70 * duty), spacing: 24 } : { glow: 0.25 + 0.45 * duty, pattern: "steady", speed: 0, spacing: 0 };
    }
    case "analog": {
      const level = Math.max(0, Math.min(1, live.amount ?? 0));
      return level > 0 ? { glow: 0.15 + 0.5 * level, pattern: "steady", speed: 0, spacing: 0 } : STILL;
    }
    case "bus":
      // Whether a bus carries traffic now isn't known (R195), so its dots stand still.
      return reduced ? { glow: 0.35, pattern: "steady", speed: 0, spacing: 0 } : { glow: 0.6, pattern: "dots", speed: 0, spacing: 14 };
    default:
      return STILL;
  }
}
