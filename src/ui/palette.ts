// The diagram's colours, one palette per theme. The diagram is SVG with
// inline attributes (so an exported file needs no stylesheet), so its
// colours live here rather than in styles.css. The screen draws with the
// active theme's palette; the SVG/PNG exports and the summary always draw
// with LIGHT, which is exactly the diagram's look before dark mode.
//
// Wire meaning never changes with the theme: power is red and solid, ground
// is the neutral one with long dashes, signal is green with short dashes.
// DARK lightens the same hues; ground turns from near-black to a light grey.
// Where a value matches a CSS token, it is that token's value (palette.test).

import type { Category } from "../parts/types";
import type { WireType } from "../tables/pinTable";

export type KindKey = Category;

export type Palette = {
  canvas: string; // the diagram's background (the --canvas token)
  partFill: string; // a part's body
  partBorder: string;
  boardHeader: string; // a board's silkscreen band, so a board reads as a board at any zoom
  onBoard: string; // text and icon on the board band
  onWarning: string; // the "!" on a part's warning triangle
  text: string;
  sub: string;
  pin: string;
  muted: string; // a reserved pin's dot outline and empty ports: drawn faint on purpose
  reservedText: string; // a reserved pin's label: faint, but still readable as text
  reserved: string; // a reserved pin's dot
  accent: string; // selection, focus, the wire being drawn
  warning: string;
  halo: string; // the outline round a flow arrow
  labelPill: string; // a cable label's backing
  labelText: string;
  wire: Record<WireType, { color: string; dash?: string }>;
  kind: Record<KindKey, { color: string; tint: string }>;
  /** The ready glow's hues (src/ui/glow.ts picks one per part): deep on the light canvas, bright on the dark one. */
  glow: Record<GlowHue, string>;
};

export type GlowHue = "teal" | "sky" | "violet" | "amber" | "pink" | "ice" | "bluetooth" | "orange" | "ember" | "green";

/** Freezes a palette and everything in it: screen code can never change the colours an export draws with. */
function deepFreeze<T extends object>(o: T): T {
  for (const v of Object.values(o)) if (v && typeof v === "object") deepFreeze(v);
  return Object.freeze(o);
}

export const LIGHT = deepFreeze<Palette>({
  canvas: "#E8EBEE",
  partFill: "#FFFFFF",
  partBorder: "#B7C0C8",
  boardHeader: "#2E3D4B",
  onBoard: "#FFFFFF",
  onWarning: "#FFFFFF",
  text: "#16222C",
  sub: "#5E6D7A",
  pin: "#4C5B68",
  muted: "#A3AEB7",
  reservedText: "#A3AEB7", // muted's value, so exports stay byte-identical
  reserved: "#ECEFF1",
  accent: "#4A3FBF",
  warning: "#D9731A",
  halo: "#fff",
  labelPill: "#FFFFFF",
  labelText: "#263238",
  wire: {
    power: { color: "#C62828" },
    ground: { color: "#263238", dash: "10 4" },
    signal: { color: "#2E7D32", dash: "3 3" },
  },
  // Each kind colour reads as small text on white (≥ 4.5:1) and avoids the
  // selection indigo and the warning orange.
  kind: {
    Boards: { color: "#2E3D4B", tint: "#E6EAEE" },
    Motors: { color: "#1F68B4", tint: "#E3EEFA" },
    Drivers: { color: "#B8334A", tint: "#FBE6E9" },
    Sensors: { color: "#0E7A84", tint: "#E0F3F4" },
    Power: { color: "#1E7F4A", tint: "#E3F4EA" },
    Helpers: { color: "#64538A", tint: "#EEEBF3" },
  },
  // Each ≥ 3:1 against the light canvas (#E8EBEE), so a band reads as a colour, not a tint.
  glow: {
    teal: "#0D9488",
    sky: "#0284C7",
    violet: "#7C3AED",
    amber: "#A16207",
    pink: "#DB2777",
    ice: "#475569",
    bluetooth: "#2563EB",
    orange: "#B45309",
    ember: "#C2410C",
    green: "#15803D",
  },
});

export const DARK = deepFreeze<Palette>({
  canvas: "#12171c",
  partFill: "#1b2229", // --panel: parts are dark panels with lighter borders
  partBorder: "#687886", // --line-strong
  boardHeader: "#3D5266", // clear of the part body, with onBoard and the Boards colour readable on it
  onBoard: "#E6EBEF",
  onWarning: "#12171c",
  text: "#e6ebef",
  sub: "#9fadb9", // --muted
  pin: "#8D9CA9",
  muted: "#66737F",
  reservedText: "#7E8B97", // 4.5:1 on the part body
  reserved: "#2F3A44", // --line
  accent: "#a39bf2",
  warning: "#f0923f",
  halo: "#1b2229",
  labelPill: "#1b2229",
  labelText: "#e6ebef",
  wire: {
    power: { color: "#EF5350" },
    ground: { color: "#CFD8DC", dash: "10 4" },
    signal: { color: "#66BB6A", dash: "3 3" },
  },
  // The same hues, lightened; each reads as small text on the part body
  // and stays ≥ 3:1 on its dark tint.
  kind: {
    Boards: { color: "#B4C2CE", tint: "#27313A" },
    Motors: { color: "#6FA8EA", tint: "#17283B" },
    Drivers: { color: "#F0808F", tint: "#3A1D24" },
    Sensors: { color: "#4FC3CC", tint: "#122E30" },
    Power: { color: "#5FCF8A", tint: "#15301F" },
    Helpers: { color: "#B9A6D9", tint: "#2A2438" },
  },
  // The same hues, bright: each ≥ 4.5:1 against the dark canvas (#12171c).
  glow: {
    teal: "#14B8A6",
    sky: "#38BDF8",
    violet: "#A78BFA",
    amber: "#F59E0B",
    pink: "#F472B6",
    ice: "#BAE6FD",
    bluetooth: "#3B82F6",
    orange: "#FB923C",
    ember: "#EF4444",
    green: "#22C55E",
  },
});

/** The palette for a theme. */
export const paletteFor = (theme: "light" | "dark"): Palette => (theme === "dark" ? DARK : LIGHT);
