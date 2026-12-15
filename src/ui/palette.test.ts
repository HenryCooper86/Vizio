import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast } from "../test/contrast";
import { CATEGORY_ORDER } from "./Library";
import { DARK, LIGHT, STUDIO, type Palette } from "./palette";

const WIRES = ["power", "ground", "signal"] as const;

describe("light palette", () => {
  it("is exactly the diagram's colours before dark mode, so light and every export stay the same", () => {
    const expected: Omit<Palette, "live"> = {
      canvas: "#E8EBEE", // the --canvas token
      partFill: "#FFFFFF",
      partBorder: "#B7C0C8",
      boardHeader: "#2E3D4B",
      onBoard: "#FFFFFF",
      onWarning: "#FFFFFF",
      text: "#16222C",
      sub: "#5E6D7A",
      pin: "#4C5B68",
      muted: "#A3AEB7",
      reservedText: "#A3AEB7", // today's muted, so exports stay byte-identical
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
      kind: {
        Boards: { color: "#2E3D4B", tint: "#E6EAEE" },
        Motors: { color: "#1F68B4", tint: "#E3EEFA" },
        Drivers: { color: "#B8334A", tint: "#FBE6E9" },
        Sensors: { color: "#0E7A84", tint: "#E0F3F4" },
        Power: { color: "#1E7F4A", tint: "#E3F4EA" },
        Displays: { color: "#64538A", tint: "#EEEBF3" }, // R196: the Helpers colours, so exports are unchanged
        Helpers: { color: "#64538A", tint: "#EEEBF3" },
      },
      partAccent: LIGHT.partAccent, // new with the maker's colours; no export drew them before
      // The ready glow (added after dark mode; screen only, so exports are unchanged).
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
    };
    // Live wires (R166): screen only, so exports are unchanged.
    expect(LIGHT).toEqual({ ...expected, live: LIGHT.live });
  });
});

describe("both palettes", () => {
  it("are frozen, deep: no screen code can change the colours an export draws with", () => {
    for (const [name, p] of Object.entries({ LIGHT, DARK })) {
      expect(Object.isFrozen(p), name).toBe(true);
      expect(Object.isFrozen(p.wire), `${name}.wire`).toBe(true);
      expect(Object.isFrozen(p.kind), `${name}.kind`).toBe(true);
      for (const t of WIRES) expect(Object.isFrozen(p.wire[t]), `${name}.wire.${t}`).toBe(true);
      for (const c of CATEGORY_ORDER) expect(Object.isFrozen(p.kind[c]), `${name}.kind.${c}`).toBe(true);
    }
  });
});

describe("dark palette", () => {
  const surfaces = { canvas: DARK.canvas, partFill: DARK.partFill };

  it("matches the dark CSS tokens where they overlap", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const block = css.slice(css.indexOf(':root[data-theme="dark"] {'));
    const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i").exec(block)![1].toLowerCase();
    expect(DARK.canvas.toLowerCase()).toBe(token("canvas"));
    expect(DARK.partFill.toLowerCase()).toBe(token("panel"));
    expect(DARK.halo.toLowerCase()).toBe(token("panel"));
    expect(DARK.labelPill.toLowerCase()).toBe(token("panel"));
    expect(DARK.text.toLowerCase()).toBe(token("text"));
    expect(DARK.labelText.toLowerCase()).toBe(token("text"));
    expect(DARK.sub.toLowerCase()).toBe(token("muted"));
    expect(DARK.partBorder.toLowerCase()).toBe(token("line-strong"));
    expect(DARK.accent.toLowerCase()).toBe(token("accent"));
    expect(DARK.warning.toLowerCase()).toBe(token("warning"));
  });

  it("has text and sub text at 4.5:1 or more on the part body and the canvas", () => {
    for (const [name, bg] of Object.entries(surfaces)) {
      expect(contrast(DARK.text, bg), `text on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(DARK.sub, bg), `sub on ${name}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(DARK.labelText, DARK.labelPill), "cable label").toBeGreaterThanOrEqual(4.5);
    expect(contrast(DARK.onBoard, DARK.boardHeader), "board header text").toBeGreaterThanOrEqual(4.5);
    expect(contrast(DARK.onWarning, DARK.warning), "warning mark").toBeGreaterThanOrEqual(4.5);
  });

  it("has reserved pin labels at 4.5:1 or more on the part body", () => {
    expect(DARK.reservedText).toBe("#7E8B97");
    expect(contrast(DARK.reservedText, DARK.partFill)).toBeGreaterThanOrEqual(4.5);
  });

  it("has a board band its text reads on (4.5:1, the faded type line too) and the Boards colour stands out from (3:1)", () => {
    expect(DARK.boardHeader).toBe("#2E3A7A");
    expect(contrast(DARK.onBoard, DARK.boardHeader), "name").toBeGreaterThanOrEqual(4.5);
    // The type line under a board's name is onBoard at 0.8 opacity over the band.
    const mix = (a: string, b: string, t: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, "0")).join("");
    expect(contrast(mix(DARK.onBoard, DARK.boardHeader, 0.8), DARK.boardHeader), "type line").toBeGreaterThanOrEqual(4.5);
    expect(contrast(DARK.kind.Boards.color, DARK.boardHeader), "Boards colour").toBeGreaterThanOrEqual(3);
  });

  it("has every wire, pin, border, accent and warning at 3:1 or more on the canvas and the part body", () => {
    const graphics: Record<string, string> = {
      pin: DARK.pin,
      partBorder: DARK.partBorder,
      accent: DARK.accent,
      warning: DARK.warning,
      ...Object.fromEntries(WIRES.map((t) => [`wire ${t}`, DARK.wire[t].color])),
    };
    for (const [name, color] of Object.entries(graphics)) {
      for (const [bg, fill] of Object.entries(surfaces)) {
        expect(contrast(color, fill), `${name} on ${bg}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("makes ground a light neutral grey, lighter than the canvas by far", () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(DARK.wire.ground.color.slice(i, i + 2), 16));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(24); // neutral
    expect(contrast(DARK.wire.ground.color, DARK.canvas)).toBeGreaterThanOrEqual(7);
  });

  it("gives each kind a colour at 3:1 on its tint, readable as sub text on the part body, and on the canvas for cables", () => {
    for (const c of CATEGORY_ORDER) {
      const { color, tint } = DARK.kind[c];
      expect(contrast(color, tint), c).toBeGreaterThanOrEqual(3);
      expect(contrast(color, DARK.partFill), c).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color, DARK.canvas), c).toBeGreaterThanOrEqual(3);
    }
  });

  it("draws Displays in the Helpers colours in every palette, so a screen looks and exports as before (R196)", () => {
    for (const p of [LIGHT, STUDIO, DARK]) expect(p.kind.Displays).toEqual(p.kind.Helpers);
  });

  it("gives each kind a different colour, never the accent or the warning", () => {
    const colors = CATEGORY_ORDER.filter((c) => c !== "Displays").map((c) => DARK.kind[c].color.toUpperCase());
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors).not.toContain(DARK.accent.toUpperCase());
    expect(colors).not.toContain(DARK.warning.toUpperCase());
  });

  it("keeps every wire's dash pattern, so type never depends on colour alone", () => {
    for (const t of WIRES) expect(DARK.wire[t].dash, t).toBe(LIGHT.wire[t].dash);
  });

  it("keeps every wire's hue family: red power, green signal", () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [pr, pg, pb] = rgb(DARK.wire.power.color);
    expect(pr).toBeGreaterThan(Math.max(pg, pb));
    const [sr, sg, sb] = rgb(DARK.wire.signal.color);
    expect(sg).toBeGreaterThan(Math.max(sr, sb));
  });
});
