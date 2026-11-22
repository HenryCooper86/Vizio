// The physical boards (R165): each enclosable board's outline, mounting holes,
// edge connectors, buttons, on-board LEDs and heights, in millimetres, for the
// 3D bench and the printable case. Every feature carries the maker's document
// it was read from (one of the part's `sources`), or `estimate: true` with a
// comment saying why; `bodies.test.ts` holds both. Only the boards listed here
// can be enclosed; every other part is drawn on the bench as a stand-in.
//
// Frame: the board flat, component side up, seen from above; x along the
// longer edge, y along the shorter, origin at the outline's lower-left corner.
// An edge connector's `at` is its centre along that edge (x on the top and
// bottom edges, y on the left and right), its height is above the PCB's top
// (below its bottom for one that hangs `under` the board, R177), and its
// overhang is how far it reaches past the edge.

import { BODY_DATA } from "./bodyData";

/**
 * `estimate`: some number of the feature is not printed in its source (read
 * off a drawing's scale, or a typical figure). `placeSourced`: its position is
 * the document's even so (a button whose centre a DXF gives but whose height
 * none does). The case cuts the lid only where a position is sourced.
 */
export type Sourced = { source: string; estimate?: boolean; placeSourced?: boolean };
export type Edge = "left" | "right" | "top" | "bottom";
export type ConnectorKind = "usb-b" | "usb-mini" | "usb-micro" | "usb-c" | "dc-jack" | "micro-hdmi" | "audio-jack" | "usb-a-stack" | "ethernet" | "microsd";
export type LedColour = "green" | "yellow" | "orange" | "red" | "blue" | "white" | "rgb";

export type BoardBody = {
  /** Length (x) and width (y); `points` when the outline is not a plain rectangle (counter-clockwise). */
  outline: Sourced & { length: number; width: number; points?: [number, number][] };
  thickness: Sourced & { mm: number };
  holes: (Sourced & { x: number; y: number; d: number })[];
  /** `under`: it hangs below the PCB (the Pi 4's microSD socket), its height measured down from the PCB's bottom. */
  connectors: (Sourced & { id: string; kind: ConnectorKind; edge: Edge; at: number; width: number; height: number; overhang: number; under?: boolean })[];
  buttons: (Sourced & { id: string; label: string; x: number; y: number; size: number })[];
  /** `pin`: the board pin id that lights it (high = on), or "power" for one lit while the board is powered. */
  leds: (Sourced & { id: string; label: string; x: number; y: number; colour: LedColour; pin: string })[];
  /** What reaches past an edge without being a connector (the ESP32-DevKitC's module antenna), from `from` to `to` along it. */
  beyond: (Sourced & { edge: Edge; mm: number; from: number; to: number })[];
  /** The tallest part on the top side, above the PCB's top. */
  above: Sourced & { mm: number };
  /** What reaches below the PCB's bottom (leads, soldered pin headers). */
  below: Sourced & { mm: number };
  /** The PCB's colour on the bench. A look, not a figure. */
  pcb: string;
};

/** The boards with a body, by part type. */
export const BODIES: Readonly<Record<string, BoardBody>> = BODY_DATA;

export function bodyOf(type: string): BoardBody | null {
  return BODIES[type] ?? null;
}

/** Every sourced feature of a body, for the source checks. */
export function bodyFeatures(b: BoardBody): Sourced[] {
  return [b.outline, b.thickness, ...b.holes, ...b.connectors, ...b.buttons, ...b.leds, ...b.beyond, b.above, b.below];
}

/** Whether a feature's position is the document's: only then does the case cut the lid over it. */
export function placeIsSourced(f: Sourced): boolean {
  return !f.estimate || f.placeSourced === true;
}
