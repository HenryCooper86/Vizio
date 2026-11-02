import { describe, expect, it } from "vitest";
import { CATALOG } from "../parts/catalog";
import { CATEGORY_ORDER } from "./Library";
import { ICON_NODES, PART_ICON_NAMES } from "./partIcons";
import { KIND_LOOK, partLook } from "./partLook";

/** WCAG contrast ratio between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("part look", () => {
  it("gives every catalog part its own icon", () => {
    for (const p of CATALOG) {
      expect(PART_ICON_NAMES[p.id], p.id).toBeDefined();
      expect(ICON_NODES[PART_ICON_NAMES[p.id]], p.id).toBeDefined();
    }
    const used = CATALOG.map((p) => PART_ICON_NAMES[p.id]);
    expect(new Set(used).size).toBe(used.length);
  });

  it("gives every kind a colour that reads as small text on white and on its tint", () => {
    for (const c of CATEGORY_ORDER) {
      const { color, tint } = KIND_LOOK[c];
      expect(contrast(color, "#FFFFFF"), c).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color, tint), c).toBeGreaterThanOrEqual(3);
    }
  });

  it("gives each kind a different colour, never the selection indigo or the warning orange", () => {
    const colors = CATEGORY_ORDER.map((c) => KIND_LOOK[c].color.toUpperCase());
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors).not.toContain("#4A3FBF");
    expect(colors).not.toContain("#D9731A");
  });

  it("looks a part up by type, with a plain box for an unknown type", () => {
    expect(partLook("l298n")).toMatchObject(KIND_LOOK.Drivers);
    expect(partLook("l298n").icon).toBe(ICON_NODES["circuit-board"]);
    expect(partLook("no-such-part").icon).toBe(ICON_NODES.box);
  });
});
