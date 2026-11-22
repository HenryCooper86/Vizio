// The printable case (R165): from a board's body and the maker's options, the
// numbers of a two-part box (base and lid) and its light pipes. Pure maths;
// `caseMesh.ts` turns the plan into solids and `stl.ts` into files.
//
// Case frame, millimetres: the cavity spans x 0..inner.length and
// y 0..inner.width, the floor's top is z = 0 and the walls rise to
// z = inner.height, where the lid sits. The board's own frame (bodies.ts) is
// placed at `board`, its PCB bottom on its supports.
//
// The case's own sizes (walls, gaps, margins, the pipe's diameter) are this
// project's choices for an FDM print, not figures about the board, and are
// named here once.

import { placeIsSourced, type BoardBody, type Edge } from "../parts/bodies";

export type CaseOptions = {
  /** Room above the tallest part, for jumper wires plugged into the headers. */
  wireRoom: number;
  /** A light pipe through the lid over each on-board LED. */
  lightPipes: boolean;
  /** A hole in the lid over each button, to press it with a pen. */
  buttonHoles: boolean;
  /** A slot in a wall for the wires to the other parts. */
  cableSlot: boolean;
  /** Holes in the lid for this many 5 mm LEDs (the design's LED parts). */
  ledHoles: number;
};

export const DEFAULT_CASE: CaseOptions = { wireRoom: 12, lightPipes: true, buttonHoles: true, cableSlot: true, ledHoles: 0 };
export const WIRE_ROOM_MAX = 40;

/** The print's own sizes, mm: this project's choices, not the board's. */
export const PRINT = {
  wall: 2,
  floor: 2,
  lid: 2,
  /** Between the board's edge and a wall. */
  gap: 0.5,
  /** Around a connector's opening, for the plug's body. */
  connectorMargin: 1,
  /** The least height under the board. */
  minStandoff: 3,
  /** Above what reaches below the board. */
  underRoom: 1,
  /** The lid's lip: how deep it reaches into the base, how thick, and its fit on each side. */
  lip: { depth: 3, thickness: 1.2, fit: 0.2 },
  /** A light pipe: its rod and the head that rests on the lid. */
  pipe: { d: 3, hole: 3.4, head: 5, headHeight: 0.8, aboveLed: 0.5 },
  /** A 5 mm LED pushed through the lid. */
  led: { hole: 5.3, spacing: 10, clear: 3 },
  buttonExtra: 1.5,
  slot: { width: 20, height: 8 },
  /** Corner posts for a board with no mounting holes. */
  post: 4,
} as const;

export type Box = { min: [number, number, number]; max: [number, number, number] };
export type Support =
  | { kind: "standoff"; x: number; y: number; d: number; pilot: number; height: number }
  | { kind: "post"; x: number; y: number; size: number; height: number };
export type LidHole = { x: number; y: number; d: number; why: "pipe" | "button" | "led" };
export type Pipe = { x: number; y: number; d: number; z0: number; z1: number; head: number; headHeight: number; led: string };

export type CasePlan = {
  inner: { length: number; width: number; height: number };
  /** The base's outside: x and y from −wall, z from −floor. */
  outer: { length: number; width: number; height: number };
  /** Where the board's origin sits (its PCB bottom). */
  board: { x: number; y: number; z: number };
  supports: Support[];
  /** Openings through the walls (connectors and the cable slot), as boxes that pass through. */
  cuts: (Box & { why: "connector" | "slot"; id: string })[];
  lidHoles: LidHole[];
  pipes: Pipe[];
  /** The 5 mm LED holes that didn't fit on the lid. */
  ledsLeftOut: number;
  /**
   * What the lid has no opening for, and why: its place isn't printed in the
   * board's documents (`place`), or a light pipe would crowd one already
   * there (`crowded`: the Uno's TX and RX sit 2.3 mm apart), or the opening
   * would run into a wall (`edge`: the Pi 4's two LEDs sit 1.1 mm from its
   * edge, R177).
   */
  leftOut: { kind: "led" | "button" | "hole"; id: string; why: "place" | "crowded" | "edge" }[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function planCase(body: BoardBody, options: CaseOptions = DEFAULT_CASE): CasePlan {
  const { wall, floor, lid, gap } = PRINT;
  const L = body.outline.length;
  const W = body.outline.width;
  const T = body.thickness.mm;

  // Each side's gap: a connector there comes forward to the wall's outer face.
  const off: Record<Edge, number> = { left: gap, right: gap, top: gap, bottom: gap };
  for (const c of body.connectors) off[c.edge] = Math.max(off[c.edge], c.overhang - wall);
  for (const b of body.beyond) off[b.edge] = Math.max(off[b.edge], b.mm + gap);
  const leftOut: CasePlan["leftOut"] = [];

  const standoff = Math.max(PRINT.minStandoff, body.below.mm + PRINT.underRoom);
  const top = standoff + T; // the PCB's top
  const height = r1(top + body.above.mm + Math.max(0, Math.min(WIRE_ROOM_MAX, options.wireRoom)));
  const inner = { length: r1(off.left + L + off.right), width: r1(off.bottom + W + off.top), height };
  const board = { x: off.left, y: off.bottom, z: standoff };

  // A standoff under each hole the documents place; a post (on the middle line, clear of the headers
  // along the long edges) under each end of the board that has none.
  const placed = body.holes.filter(placeIsSourced);
  for (const h of body.holes) if (!placeIsSourced(h)) leftOut.push({ kind: "hole", id: `${h.x},${h.y}`, why: "place" });
  const supports: Support[] = placed.map((h) => ({
    kind: "standoff" as const,
    x: board.x + h.x,
    y: board.y + h.y,
    d: r1(Math.max(5, h.d + 3.5)),
    pilot: r1(h.d * 0.8),
    height: standoff,
  }));
  for (const x of [PRINT.post / 2 + 1, L - PRINT.post / 2 - 1])
    if (!placed.some((h) => Math.abs(h.x - x) < L / 4)) supports.push({ kind: "post", x: board.x + x, y: board.y + W / 2, size: PRINT.post, height: standoff });

  const m = PRINT.connectorMargin;
  const through = (edge: Edge, from: number, to: number, z0: number, z1: number): Box => {
    switch (edge) {
      case "left":
        return { min: [-wall - 1, from, z0], max: [1, to, z1] };
      case "right":
        return { min: [inner.length - 1, from, z0], max: [inner.length + wall + 1, to, z1] };
      case "bottom":
        return { min: [from, -wall - 1, z0], max: [to, 1, z1] };
      case "top":
        return { min: [from, inner.width - 1, z0], max: [to, inner.width + wall + 1, z1] };
    }
  };
  const along = (edge: Edge, at: number) => (edge === "left" || edge === "right" ? board.y + at : board.x + at);
  const cuts: CasePlan["cuts"] = body.connectors.map((c) => {
    const mid = along(c.edge, c.at);
    // Above the board from its top, or (a socket under the board) below it from its bottom, never into the floor.
    const [z0, z1] = c.under ? [Math.max(0, board.z - c.height - m), board.z + m] : [top - m, top + c.height + m];
    return { ...through(c.edge, mid - c.width / 2 - m, mid + c.width / 2 + m, z0, z1), why: "connector", id: c.id };
  });

  if (options.cableSlot) {
    // On the side opposite the first connector (or the right), below the lid's lip.
    const used = new Set(body.connectors.map((c) => c.edge));
    const opposite: Record<Edge, Edge> = { left: "right", right: "left", top: "bottom", bottom: "top" };
    const order: Edge[] = [opposite[body.connectors[0]?.edge ?? "left"], "right", "top", "bottom", "left"];
    const edge = order.find((e) => !used.has(e));
    if (edge) {
      const span = edge === "left" || edge === "right" ? inner.width : inner.length;
      const w = Math.min(PRINT.slot.width, span - 8);
      const z1 = height - PRINT.lip.depth - 1;
      const z0 = Math.max(top, z1 - PRINT.slot.height);
      if (w > 4 && z1 - z0 > 3) cuts.push({ ...through(edge, span / 2 - w / 2, span / 2 + w / 2, z0, z1), why: "slot", id: "slot" });
    }
  }

  const lidHoles: LidHole[] = [];
  const pipes: Pipe[] = [];
  const clearOf = (x: number, y: number, d: number) => lidHoles.every((h) => Math.hypot(h.x - x, h.y - y) >= (h.d + d) / 2 + 1);
  // An opening stays inside the walls: it may notch the lid's lip, never reach a wall.
  const inside = (x: number, y: number, d: number) =>
    Math.min(x, inner.length - x, y, inner.width - y) - d / 2 >= PRINT.lip.fit;
  if (options.lightPipes) {
    // The code's LEDs first, then power, then the rest: where two would crowd, the first keeps its pipe.
    const rank = (pin: string) => (pin === "" ? 2 : pin === "power" ? 1 : 0);
    for (const led of [...body.leds].sort((a, b) => rank(a.pin) - rank(b.pin))) {
      const x = board.x + led.x;
      const y = board.y + led.y;
      if (!placeIsSourced(led)) leftOut.push({ kind: "led", id: led.id, why: "place" });
      else if (!inside(x, y, PRINT.pipe.hole)) leftOut.push({ kind: "led", id: led.id, why: "edge" });
      else if (!clearOf(x, y, PRINT.pipe.hole)) leftOut.push({ kind: "led", id: led.id, why: "crowded" });
      else {
        lidHoles.push({ x, y, d: PRINT.pipe.hole, why: "pipe" });
        pipes.push({ x, y, d: PRINT.pipe.d, z0: top + PRINT.pipe.aboveLed, z1: height + lid, head: PRINT.pipe.head, headHeight: PRINT.pipe.headHeight, led: led.id });
      }
    }
  }
  if (options.buttonHoles)
    for (const b of body.buttons) {
      const d = r1(b.size + PRINT.buttonExtra);
      const x = board.x + b.x;
      const y = board.y + b.y;
      if (!placeIsSourced(b)) leftOut.push({ kind: "button", id: b.id, why: "place" });
      else if (!inside(x, y, d)) leftOut.push({ kind: "button", id: b.id, why: "edge" });
      else if (!clearOf(x, y, d)) leftOut.push({ kind: "button", id: b.id, why: "crowded" });
      else lidHoles.push({ x, y, d, why: "button" });
    }

  // 5 mm LEDs: along rows across the lid, each clear of the walls' lip and of every other hole.
  let ledsLeftOut = 0;
  const inset = PRINT.lip.thickness + PRINT.lip.fit + PRINT.led.hole / 2 + 1;
  const fits = (x: number, y: number) => lidHoles.every((h) => Math.hypot(h.x - x, h.y - y) >= h.d / 2 + PRINT.led.hole / 2 + PRINT.led.clear);
  const wanted = Math.max(0, Math.floor(options.ledHoles));
  const rows = [0.5, 0.25, 0.75].map((f) => inner.width * f).filter((y) => y >= inset && y <= inner.width - inset);
  for (let n = 0; n < wanted; n++) {
    let spot: [number, number] | null = null;
    for (const y of rows) {
      for (let x = inset; x <= inner.length - inset && !spot; x += PRINT.led.spacing / 2) if (fits(x, y)) spot = [x, y];
      if (spot) break;
    }
    if (!spot) {
      ledsLeftOut = wanted - n;
      break;
    }
    lidHoles.push({ x: r1(spot[0]), y: r1(spot[1]), d: PRINT.led.hole, why: "led" });
  }

  return {
    inner,
    outer: { length: r1(inner.length + 2 * wall), width: r1(inner.width + 2 * wall), height: r1(height + floor) },
    board,
    supports,
    cuts,
    lidHoles,
    pipes,
    ledsLeftOut,
    leftOut,
  };
}
