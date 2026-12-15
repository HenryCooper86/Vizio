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

import type { PartAccent } from "../parts/accents";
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
  /** The colours a maker may give a part (src/parts/accents.ts), each a readable ink and its tint, as `kind`. */
  partAccent: Record<PartAccent, { color: string; tint: string }>;
  /** The ready glow's hues (src/ui/glow.ts picks one per part): deep on the light canvas, bright on the dark one. */
  glow: Record<GlowHue, string>;
  /**
   * Live wires while the console runs (R166; screen only, exports never draw them): a level driven high,
   * low, a bus line, and the glow round a live ground. A live supply glows in its own wire colour.
   */
  live: { high: string; low: string; bus: string; ground: string };
};

export type GlowHue = "teal" | "sky" | "violet" | "amber" | "pink" | "ice" | "bluetooth" | "lime" | "green";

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
    // Displays (R196) wear the Helpers colours, so a screen moved out of Helpers draws and exports as before.
    Displays: { color: "#64538A", tint: "#EEEBF3" },
    Helpers: { color: "#64538A", tint: "#EEEBF3" },
  },
  // The maker's colours: each ink reads as small text on the part body (≥ 4.5:1 on white).
  partAccent: {
    blue: { color: "#1F68B4", tint: "#E3EEFA" },
    cyan: { color: "#0E7490", tint: "#E0F4F8" },
    teal: { color: "#0F766E", tint: "#DFF3F0" },
    green: { color: "#1E7F4A", tint: "#E3F4EA" },
    lime: { color: "#4D7C0F", tint: "#EDF5DC" },
    amber: { color: "#8A5A00", tint: "#FBF0D9" },
    orange: { color: "#B5501A", tint: "#FCEADF" },
    red: { color: "#B8334A", tint: "#FBE6E9" },
    pink: { color: "#BE2A78", tint: "#FBE5F1" },
    violet: { color: "#6B46C1", tint: "#EEE9FA" },
    slate: { color: "#475569", tint: "#E8ECF1" },
  },
  // Each ≥ 3:1 against the light canvas (#E8EBEE), so a band reads as a colour, not a tint.
  glow: {
    teal: "#0D9488",
    sky: "#0284C7",
    violet: "#7C3AED",
    amber: "#7D6A00",
    pink: "#DB2777",
    ice: "#475569",
    bluetooth: "#2563EB",
    lime: "#4D7C0F",
    green: "#15803D",
  },
  // Live wires (R166): amber for high, as a lit LED; a dim slate for low; violet for a bus; blue round ground.
  live: { high: "#D97706", low: "#7C8794", bus: "#7C3AED", ground: "#2563EB" },
});

/**
 * The light theme's diagram on screen (rulings R155): LIGHT with the studio
 * look's canvas, ink and accent, and each kind's colour turned up. LIGHT
 * itself stays as it was, because every export draws with it.
 */
export const STUDIO = deepFreeze<Palette>({
  ...LIGHT,
  canvas: "#eef1f8", // --canvas
  partBorder: "#b4bcd6", // --line-strong
  boardHeader: "#1A2250",
  text: "#0f1736", // --text
  sub: "#56608a", // --muted
  pin: "#4A5480",
  accent: "#5b3df5", // --accent
  labelText: "#0f1736",
  // The wires keep LIGHT's colours: what a wire's colour means never changes.
  // Each kind colour ≥ 4.5:1 as small text on the white part body.
  kind: {
    Boards: { color: "#33407A", tint: "#E7EAF7" },
    Motors: { color: "#1668D6", tint: "#E2EEFD" },
    Drivers: { color: "#D0305A", tint: "#FDE6EC" },
    Sensors: { color: "#0B7F8B", tint: "#DDF5F6" },
    Power: { color: "#12803F", tint: "#E0F6E9" },
    // Displays (R196) wear the Helpers colours, so a screen moved out of Helpers draws and exports as before.
    Displays: { color: "#7A4BC9", tint: "#F0E9FB" },
    Helpers: { color: "#7A4BC9", tint: "#F0E9FB" },
  },
  partAccent: { ...LIGHT.partAccent },
  glow: { ...LIGHT.glow },
});

export const DARK = deepFreeze<Palette>({
  canvas: "#0a0e22",
  partFill: "#131a3a", // --panel: parts are dark panels with lighter borders
  partBorder: "#6570a6", // --line-strong
  boardHeader: "#2E3A7A", // clear of the part body, with onBoard and the Boards colour readable on it
  onBoard: "#EEF0FF",
  onWarning: "#0a0e22",
  text: "#e9ecff",
  sub: "#a3acd3", // --muted
  pin: "#8D9CA9",
  muted: "#66737F",
  reservedText: "#7E8B97", // 4.5:1 on the part body
  reserved: "#283163", // --line
  accent: "#a99bff",
  warning: "#f0923f",
  halo: "#131a3a",
  labelPill: "#131a3a",
  labelText: "#e9ecff",
  wire: {
    power: { color: "#EF5350" },
    ground: { color: "#CFD8DC", dash: "10 4" },
    signal: { color: "#66BB6A", dash: "3 3" },
  },
  // The same hues, lightened; each reads as small text on the part body
  // and stays ≥ 3:1 on its dark tint.
  kind: {
    Boards: { color: "#B9C3F0", tint: "#232B5C" },
    Motors: { color: "#6FAEFF", tint: "#14284D" },
    Drivers: { color: "#FF8AA5", tint: "#40192A" },
    Sensors: { color: "#4FD3DC", tint: "#0E3038" },
    Power: { color: "#5FDB93", tint: "#113322" },
    // Displays (R196) wear the Helpers colours, so a screen moved out of Helpers draws and exports as before.
    Displays: { color: "#C3A6F5", tint: "#2C2152" },
    Helpers: { color: "#C3A6F5", tint: "#2C2152" },
  },
  // The maker's colours, lightened as the kinds are.
  partAccent: {
    blue: { color: "#6FA8EA", tint: "#17283B" },
    cyan: { color: "#56C7E0", tint: "#102D36" },
    teal: { color: "#4FD1C0", tint: "#11302C" },
    green: { color: "#5FCF8A", tint: "#15301F" },
    lime: { color: "#A6D85B", tint: "#243212" },
    amber: { color: "#E9B949", tint: "#372B10" },
    orange: { color: "#F29B63", tint: "#3A2414" },
    red: { color: "#F0808F", tint: "#3A1D24" },
    pink: { color: "#F27DB7", tint: "#3A1B2C" },
    violet: { color: "#B9A1F5", tint: "#2A2244" },
    slate: { color: "#A9B6C4", tint: "#27313A" },
  },
  // The same hues, bright: each ≥ 4.5:1 against the dark canvas (#12171c).
  glow: {
    teal: "#14B8A6",
    sky: "#38BDF8",
    violet: "#A78BFA",
    amber: "#FACC15",
    pink: "#F472B6",
    ice: "#BAE6FD",
    bluetooth: "#3B82F6",
    lime: "#A3E635",
    green: "#22C55E",
  },
  // Bright on the dark canvas.
  live: { high: "#FCD34D", low: "#5B6578", bus: "#A78BFA", ground: "#60A5FA" },
});

/** The palette for a theme. */
/** The palette the screen draws with. Exports never ask: they pass LIGHT. */
export const paletteFor = (theme: "light" | "dark"): Palette => (theme === "dark" ? DARK : STUDIO);
