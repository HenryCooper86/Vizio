// Dark mode on the diagram: the screen takes the active palette, the exports
// never do. useTheme is mocked so a test can switch the theme under a render.

import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { addCable, addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { diagramSvg } from "../export/diagramSvg";
import { summaryHtml } from "../export/summary";
import { CATALOG } from "../parts/catalog";
import { cableTypeFor } from "../parts/ports";
import type { SaveResult } from "../storage/store";
import { CableLabel } from "./CableView";
import { Diagram } from "./Diagram";
import { PinTable } from "./PinTable";
import { DARK, LIGHT, STUDIO } from "./palette";
import type { Theme } from "./theme";

const theme = vi.hoisted(() => ({ current: "light" as Theme }));
vi.mock("./ThemeProvider", async (importOriginal) => {
  const real = await importOriginal<typeof import("./ThemeProvider")>();
  return {
    ...real,
    useTheme: () => ({ choice: theme.current, theme: theme.current, setChoice: () => {} }),
  };
});

afterEach(() => {
  theme.current = "light";
  delete document.documentElement.dataset.theme;
});

/** Two parts joined by the first cable the catalog allows. */
function cabled(): Design {
  const ported = CATALOG.filter((p) => p.ports?.length);
  for (const a of ported)
    for (const b of ported) {
      if (a === b) continue;
      for (const pa of a.ports!)
        for (const pb of b.ports!) {
          if (!cableTypeFor(pa.type, pb.type)) continue;
          let d = addPart(newDesign("C"), a.id, { x: 0, y: 0 }).design;
          d = addPart(d, b.id, { x: 500, y: 0 }).design;
          return addCable(d, { part: d.parts[0].id, port: pa.id }, { part: d.parts[1].id, port: pb.id }).design;
        }
    }
  throw new Error("no cable pair in the catalog");
}

function diagram(design: Design) {
  const r = render(
    <Diagram design={design} warnings={[]} selection={null} highlight={null} readOnly={false}
      onSelect={vi.fn()} onPreview={vi.fn()} onCommit={vi.fn()} onApply={vi.fn()} />,
  );
  return r.container;
}

describe("exports stay light", () => {
  it("renders the same SVG, byte for byte, whatever the app's theme", () => {
    const designs = [obstacleCar(), cabled(), newDesign("Empty")];
    const light = designs.map((d) => [diagramSvg(d), diagramSvg(d, "zh"), summaryHtml(d)]);
    theme.current = "dark";
    document.documentElement.dataset.theme = "dark";
    const dark = designs.map((d) => [diagramSvg(d), diagramSvg(d, "zh"), summaryHtml(d)]);
    expect(dark).toEqual(light);
    for (const [svg] of dark) {
      expect(svg).not.toContain(DARK.partFill);
      expect(svg).not.toContain(DARK.wire.ground.color);
    }
  });
});

describe("the diagram on screen", () => {
  it("draws ground wires in the dark ground colour, with the same dashes", () => {
    theme.current = "dark";
    const c = diagram(obstacleCar());
    const grounds = c.querySelectorAll('[data-type="ground"]');
    expect(grounds.length).toBeGreaterThan(0);
    for (const g of grounds) {
      expect(g.getAttribute("stroke")).toBe(DARK.wire.ground.color);
      expect(g.getAttribute("stroke-dasharray")).toBe(LIGHT.wire.ground.dash);
    }
  });

  it("draws the studio palette in light: LIGHT's wires and part body, its own kind colours", () => {
    const c = diagram(obstacleCar());
    expect(c.querySelector('[data-type="ground"]')!.getAttribute("stroke")).toBe(LIGHT.wire.ground.color);
    expect(c.querySelector("[data-body]")!.getAttribute("fill")).toBe(LIGHT.partFill);
    expect(STUDIO.wire).toEqual(LIGHT.wire);
    expect(c.innerHTML).toContain(STUDIO.kind.Drivers.color);
  });

  it("draws dark part bodies with light text and the dark kind colours", () => {
    theme.current = "dark";
    const design = obstacleCar();
    const c = diagram(design);
    const driver = c.querySelector(`[data-part="${design.parts.find((p) => p.type === "l298n")!.id}"]`)!;
    expect(driver.querySelector("[data-body]")!.getAttribute("fill")).toBe(DARK.partFill);
    expect(driver.querySelector("[data-body]")!.getAttribute("stroke")).toBe(DARK.partBorder);
    expect(driver.querySelector("[data-kind-edge]")!.getAttribute("fill")).toBe(DARK.kind.Drivers.color);
    expect(driver.querySelector("[data-icon-tile]")!.getAttribute("fill")).toBe(DARK.kind.Drivers.tint);
    expect(driver.querySelector("text")!.getAttribute("fill")).toBe(DARK.text);
  });

  it("draws reserved pin labels in reservedText, their dots still muted", () => {
    for (const [name, palette] of [["dark", DARK], ["light", STUDIO]] as const) {
      theme.current = name;
      const c = diagram(addPart(newDesign("R"), "arduino-uno-r3", { x: 0, y: 0 }).design);
      const reserved = [...c.querySelectorAll('[data-reserved="true"]')];
      expect(reserved.length, name).toBeGreaterThan(0);
      for (const pin of reserved) {
        expect(pin.querySelector("text")!.getAttribute("fill"), name).toBe(palette.reservedText);
        expect(pin.querySelector("circle[r='3.5']")!.getAttribute("stroke"), name).toBe(palette.muted);
      }
      const plain = c.querySelector("[data-pin]:not([data-reserved]) text")!;
      expect(plain.getAttribute("fill"), name).toBe(palette.text);
      cleanup();
    }
  });

  it("draws a cable in its port kind's dark colour", () => {
    theme.current = "dark";
    const c = diagram(cabled());
    const strokes = [...c.querySelectorAll("[data-cable] path:not([data-hit])")].map((p) => p.getAttribute("stroke"));
    const dark = Object.values(DARK.kind).map((k) => k.color);
    expect(strokes.length).toBeGreaterThan(0);
    for (const s of strokes) expect(dark).toContain(s);
  });

  it("backs a cable label with the panel colour in dark", () => {
    const html = renderToStaticMarkup(
      <svg><CableLabel id="c" from={{ x: 0, y: 0 }} to={{ x: 100, y: 0 }} name="USB-C" palette={DARK} /></svg>,
    );
    expect(html).toContain(`fill="${DARK.labelPill}"`);
    expect(html).toContain(`fill="${DARK.labelText}"`);
  });
});

describe("around the diagram", () => {
  const okStore = () => ({ saveDesign: vi.fn((_d: Design): SaveResult => ({ ok: true })) });

  it("tints library tiles with the dark kind colours", () => {
    theme.current = "dark";
    render(<App initial={newDesign("T")} store={okStore()} />);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    const tile = within(lib).getByRole("button", { name: "L298N motor driver" });
    expect(tile.style.getPropertyValue("--tint")).toBe(DARK.kind.Drivers.tint);
    expect(tile.style.getPropertyValue("--ink")).toBe(DARK.kind.Drivers.color);
    const board = within(lib).getByRole("button", { name: "RDK X3" });
    expect(board.querySelector("img")).toHaveAttribute("src", expect.stringContaining("rdk-x3.webp"));
  });

  it("draws the pin table's wire samples in the dark wire colours", () => {
    theme.current = "dark";
    const { container } = render(<PinTable design={obstacleCar()} selection={null} onSelect={vi.fn()} />);
    const strokes = new Set([...container.querySelectorAll(".swatch line")].map((l) => l.getAttribute("stroke")));
    expect(strokes.size).toBeGreaterThan(0);
    for (const s of strokes) expect(Object.values(DARK.wire).map((w) => w.color)).toContain(s);
  });
});
