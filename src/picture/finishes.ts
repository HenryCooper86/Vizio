// The Picture view's part colours (R182): each finish of src/parts/shapes.ts as
// one flat colour, the bench's hues made a little lighter for a drawing seen
// from above. A finish is a look, not a figure, and it is the same on screen
// in either theme and in every export: a green board is green.

import type { Finish } from "../parts/shapes";

export const FINISH: Readonly<Record<Finish, string>> = {
  "pcb-navy": "#1c2c4a",
  "pcb-teal": "#13798b",
  "pcb-blue": "#1d4f9c",
  "pcb-green": "#25793a",
  "pcb-black": "#24262c",
  "pcb-red": "#b22a22",
  "pcb-purple": "#5a2d8a",
  graphite: "#3f4650",
  black: "#26272c",
  white: "#f4f4f0",
  grey: "#9097a0",
  metal: "#cdd2d8",
  gold: "#d9b24a",
  copper: "#c07d3f",
  yellow: "#f0bd22",
  orange: "#e8873a",
  red: "#cf3030",
  blue: "#2a69c8",
  green: "#34a853",
  beige: "#e6dabb",
  clear: "#dcecf8",
};

/** An LED's lit colour as drawn (an RGB LED is drawn white). */
export const LED: Readonly<Record<"red" | "green" | "yellow" | "blue" | "white" | "orange" | "rgb", string>> = {
  red: "#ff5a5a",
  green: "#44d873",
  yellow: "#ffd23f",
  blue: "#4aa3ff",
  white: "#fbfbf6",
  orange: "#ff9a3c",
  rgb: "#fbfbf6",
};

/** The fixed colours of things that have no finish. */
export const INK = {
  /** A chip's moulded body, a header's housing. */
  body: "#23242a",
  housing: "#1b1c20",
  /** A header pin, a plated hole's ring, solder. */
  pin: "#d9b24a",
  tin: "#d2d6da",
  /** A display's dark glass. */
  screen: "#0d1830",
  /** Silkscreen and a board's printed text. */
  silk: "#f3f3ec",
  /** Text on a light block. */
  dark: "#30343a",
  /** The darkest part of a drilled hole seen from above, when nothing shows through. */
  hole: "#15161a",
};

/**
 * Jumper colours for the signal wires (R186), each net the next one, so a wire
 * can be followed across the picture. Never red or black: those are power's
 * and ground's, which keep the palette's. Bright enough to be told from a
 * board under them; the dark edge every wire has does the rest.
 */
export const JUMPER = ["#2f9e4f", "#e3a008", "#3080e8", "#ea7a1f", "#9355d1", "#14a3a3", "#d8559f", "#9a7553"] as const;

/** `a` mixed toward `b` by `t` (0..1), both #rrggbb. */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** A finish's outline: the same colour, darker. */
export const edgeOf = (c: string) => mix(c, "#000000", 0.38);

/** Whether text on this colour should be dark. */
export function isLight(c: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55;
}

/** The breadboard's look (R187): white plastic, dark holes, a red and a blue line along the rails. */
export const BREAD = {
  body: "#f3f1ea",
  edge: "#d6d2c6",
  groove: "#dedad0",
  hole: "#4a4a48",
  text: "#8b8f96",
  plus: "#d2342b",
  minus: "#2b5fd2",
  /** A strip that joins pins the design keeps apart. */
  join: "#e0241b",
} as const;
