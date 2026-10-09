import { expect, it } from "vitest";
import { createTemplate } from "./templates";
import { parseProject } from "./schema";
import { assetDefinition } from "../assets/catalog";

it.each([
  ["horizonmono", "horizonmono6"],
  ["horizonsuperdrive", "horizonjourney6p"],
] as const)(
  "creates an importable %s solution with honest sensor attribution",
  (id, primary) => {
    const p = createTemplate(id);
    const components = p.items.filter((item) => item.kind === "component");
    expect(components.some((item) => item.asset === primary)).toBe(true);
    expect(
      components.filter(
        (item) => assetDefinition(item.asset).collection === "horizon",
      ),
    ).toHaveLength(1);
    expect(
      components
        .filter((item) => item.asset === "camera")
        .every((item) => item.label.startsWith("Generic ")),
    ).toBe(true);
    expect(
      p.items.some(
        (item) =>
          item.kind === "note" && item.text.includes("not an official BOM"),
      ),
    ).toBe(true);
    expect(
      p.connections.every(
        (edge) =>
          components.some((item) => item.id === edge.source) &&
          components.some(
            (item) => item.id === edge.target && item.asset === primary,
          ),
      ),
    ).toBe(true);
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
  },
);
