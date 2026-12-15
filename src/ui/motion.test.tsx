// The diagram's motion language (R195): one look at a time, only what happens moves,
// nothing marches far out or in a busy diagram, and reduced motion stops everything.

import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { wireFlow } from "../checks/flow";
import { obstacleCar } from "../examples/obstacleCar";
import { diagramSvg } from "../export/diagramSvg";
import { liveWires } from "../sim/liveWires";
import { simModel } from "../sim/model";
import type { SimVisual } from "../sim/types";
import { Diagram } from "./Diagram";
import { BUSY_WIRES, movingWires } from "./motion";

const css = readFileSync("src/styles.css", "utf8");

function draw(sim?: ReadonlyMap<string, SimVisual>, d = obstacleCar(), showFlow = true) {
  const r = render(
    <Diagram design={d} warnings={runChecks(d)} selection={null} highlight={null} readOnly={false} showFlow={showFlow} sim={sim}
      onSelect={() => {}} onPreview={() => {}} onCommit={() => {}} onApply={() => {}} />,
  );
  return { d, ...r, view: r.container.querySelector(".diagram-view")! };
}

/** The car's console at rest, and with the left motor driven forward. */
function carConsole(drive: boolean) {
  const d = obstacleCar();
  const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!.id;
  const board = simModel(d, runChecks(d), uno);
  if (drive) board.write("d4", { kind: "level", level: 1 });
  return { d, visuals: board.visuals() };
}

describe("one look at a time", () => {
  it("Show flow alone: beads on the flowing wires, no live marks, the glow breathes", () => {
    const { d, container, view } = draw();
    expect(container.querySelectorAll("[data-flow]").length).toBe(wireFlow(d).size);
    expect(container.querySelector("[data-live]")).toBeNull();
    expect(view.className).not.toMatch(/is-live/);
  });

  it("while the console runs, the live wires replace Show flow: no beads, and the glow holds still", () => {
    const { d, visuals } = carConsole(false);
    const { container, view } = draw(visuals, d);
    expect(container.querySelector("[data-flow]")).toBeNull();
    expect(container.querySelector("[data-flow-arrow]")).toBeNull();
    expect(container.querySelector("[data-live]")).not.toBeNull();
    expect(view.className).toMatch(/\bis-live\b/);
    expect(css).toMatch(/\.diagram-view\.is-live \.part-glow \{ animation: part-glow-in [^,;]*; \}/);
  });

  it("the car at rest moves nothing: no wire marches, no icon turns", () => {
    const { d, visuals } = carConsole(false);
    const { container } = draw(visuals, d);
    expect(container.querySelector(".wire-live-march")).toBeNull();
    expect(container.querySelector("[data-icon-motion]")).toBeNull();
    // The motors' wires are quiet, and the key says so.
    expect(container.querySelectorAll('[data-wire][data-live="off"]')).toHaveLength(4);
    expect(container.querySelector('[data-live-row="off"]')).not.toBeNull();
    expect(container.querySelector('[data-live-row="drive"]')).toBeNull();
  });

  it("driving the left motor marches exactly its two wires and turns its icon, and the key names it", () => {
    const { d, visuals } = carConsole(true);
    const { container } = draw(visuals, d);
    const marching = [...container.querySelectorAll(".wire-live-march")].map((el) => el.closest("[data-wire]")!.getAttribute("data-wire"));
    const drv = d.parts.find((p) => p.type === "l298n")!.id;
    const left = d.wires.filter((w) => w.a.part === drv && (w.a.pin === "out1" || w.a.pin === "out2")).map((w) => w.id);
    expect(marching.sort()).toEqual(left.sort());
    expect(container.querySelectorAll("[data-icon-motion]")).toHaveLength(1);
    expect(container.querySelector('[data-live-row="drive"]')).not.toBeNull();
  });
});

describe("density", () => {
  it("counts Show flow's beads, or the live waves and currents that march", () => {
    const { d, visuals } = carConsole(true);
    expect(movingWires(wireFlow(d), null)).toBe(wireFlow(d).size);
    expect(movingWires(null, liveWires(d, visuals))).toBe(2);
    expect(movingWires(null, null)).toBe(0);
  });

  it("a busy diagram stands still: past the limit the view is marked busy, and busy stops the beads and the marching", () => {
    expect(BUSY_WIRES).toBeGreaterThan(wireFlow(obstacleCar()).size);
    const { view } = draw();
    expect(view.className).not.toMatch(/is-busy/);
    for (const mode of ["is-far", "is-busy"]) {
      expect(css).toMatch(new RegExp(`\\.diagram-view\\.${mode} \\.wire-flow[,\\s][^{]*\\{ display: none; \\}`));
      expect(css).toMatch(new RegExp(`\\.diagram-view\\.${mode} \\.wire-flow-arrow[,\\s][^{]*\\{ display: inline; \\}`));
      expect(css).toMatch(new RegExp(`\\.diagram-view\\.${mode} \\.wire-live-march[,\\s][^{]*\\{ animation: none; \\}`));
    }
  });
});

describe("reduced motion", () => {
  /** Every class the stylesheet animates, from its rules that start an animation. */
  const animated = () => {
    const out = new Set<string>();
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const [, selector, body] = m;
      if (selector.trim().startsWith("@") || selector.includes("%") || /^\s*(from|to)\s*$/.test(selector)) continue;
      const anim = /animation(?:-name|-duration)?:\s*([^;]+)/.exec(body);
      if (!anim || /^none/.test(anim[1].trim())) continue;
      // A way class (wire-flow-forward) only names the keyframes of its wire's base class.
      for (const c of selector.matchAll(/\.((?:wire|part|sim)-[a-z-]+)/g)) out.add(c[1].replace(/-(forward|backward)$/, ""));
    }
    return out;
  };
  const reduced = () =>
    [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");

  it("stops every animation the diagram has: no marching, pulsing or turning, only steady colour", () => {
    const classes = animated();
    // The ones this language has: Show flow's beads, the live march, the glow, a turning icon, the badges.
    for (const c of ["wire-flow", "wire-live-march", "part-glow", "part-icon-spin", "sim-spin", "sim-sweep", "sim-ping"]) expect(classes).toContain(c);
    const rm = reduced();
    for (const c of classes) {
      const rule = new RegExp(`\\.${c}\\b[^{]*\\{[^}]*animation: none !important`);
      expect(rm, c).toMatch(rule);
    }
    // Show flow's way is then a still arrowhead.
    expect(rm).toMatch(/\.wire-flow-arrow \{ display: inline; \}/);
  });

  it("only the classes above move: the old pulsing bus, swaying servo, blinking sensor and breathing board are gone", () => {
    for (const c of ["wire-live-pulse", "part-icon-sway", "part-icon-blink", "part-icon-breathe"]) expect(css).not.toContain(c);
  });
});

describe("exports", () => {
  it("the SVG export draws none of it", () => {
    const { d, visuals } = carConsole(true);
    void visuals;
    const svg = diagramSvg(d);
    for (const mark of ["data-flow", "data-live", "wire-live", "part-glow", "data-icon-motion", "is-live"]) expect(svg).not.toContain(mark);
  });
});
