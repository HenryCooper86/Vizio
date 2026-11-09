// The console's device badges over the diagram: one per simulated part,
// screen only.

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { obstacleCar } from "../examples/obstacleCar";
import { diagramSvg } from "../export/diagramSvg";
import { LangProvider } from "../i18n/LangProvider";
import type { SimVisual } from "../sim/types";
import { Diagram } from "./Diagram";
import { glowColor } from "./glow";
import { SimLayer } from "./SimLayer";

const ALL: SimVisual[] = [
  { kind: "servo", angle: 90 },
  { kind: "motor", speed: -0.78 },
  { kind: "stepper", angle: 400 },
  { kind: "relay", on: true },
  { kind: "oled", lines: ["hello", "world is a long line indeed"] },
  { kind: "lidar", sweeping: true, angle: 10 },
  { kind: "sonar", pinging: true, distanceCm: 42 },
  { kind: "button", pressed: true },
  { kind: "line", dark: true },
  { kind: "imu", pitch: 10, roll: -20 },
  { kind: "driver", channels: [0.5, -1] },
  { kind: "none" },
];

describe("SimLayer", () => {
  it("draws one badge per visual kind, none for `none`, in the part's glow colour", () => {
    const d = obstacleCar();
    const ids = d.parts.map((p) => p.id);
    const visuals = new Map<string, SimVisual>();
    ALL.slice(0, ids.length).forEach((v, i) => visuals.set(ids[i], v));
    const { container } = render(
      <svg>
        <SimLayer design={d} visuals={visuals} />
      </svg>,
    );
    const layer = container.querySelector('[data-layer="sim"]')!;
    expect(layer.getAttribute("pointer-events")).toBe("none");
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    for (let i = 0; i < ids.length; i++) {
      const badge = container.querySelector(`[data-sim="${ids[i]}"]`)!;
      expect(badge.getAttribute("data-sim-kind")).toBe(ALL[i].kind);
      expect(badge.querySelector("rect")!.getAttribute("stroke")).toBe(glowColor(d.parts[i].type));
    }
  });

  it("renders every kind without error and cuts OLED text to 16 characters", () => {
    const d = obstacleCar();
    for (const v of ALL) {
      const visuals = new Map([[d.parts[0].id, v]]);
      const { container, unmount } = render(
        <svg>
          <SimLayer design={d} visuals={visuals} />
        </svg>,
      );
      if (v.kind === "none") expect(container.querySelector("[data-sim]")).toBeNull();
      else expect(container.querySelector(`[data-sim-kind="${v.kind}"]`)).not.toBeNull();
      if (v.kind === "oled") {
        const texts = [...container.querySelectorAll("text")].map((t) => t.textContent);
        expect(texts).toEqual(["hello", "world is a long "]);
      }
      if (v.kind === "motor") {
        const spin = container.querySelector(".sim-spin") as SVGGElement;
        expect(spin.style.animationDirection).toBe("reverse");
        expect(spin.getAttribute("data-sim-speed")).toBe("-0.78");
      }
      unmount();
    }
  });

  it("a stopped motor has no spin class", () => {
    const d = obstacleCar();
    const { container } = render(
      <svg>
        <SimLayer design={d} visuals={new Map([[d.parts[0].id, { kind: "motor", speed: 0 }]])} />
      </svg>,
    );
    expect(container.querySelector(".sim-spin")).toBeNull();
  });
});

describe("Diagram with sim", () => {
  const draw = (sim?: ReadonlyMap<string, SimVisual>, d = obstacleCar()) => {
    return render(
      <LangProvider initial="en">
        <Diagram design={d} warnings={runChecks(d)} selection={null} highlight={null} readOnly={false}
          onSelect={() => {}} onPreview={() => {}} onCommit={() => {}} onApply={() => {}} sim={sim} />
      </LangProvider>,
    );
  };
  it("draws the layer only when visuals are given", () => {
    const d = obstacleCar();
    expect(draw().container.querySelector('[data-layer="sim"]')).toBeNull();
    expect(draw(new Map()).container.querySelector('[data-layer="sim"]')).toBeNull();
    const { container } = draw(new Map([[d.parts[2].id, { kind: "sonar", pinging: false, distanceCm: 42 }]]), d);
    expect(container.querySelector('[data-layer="sim"] [data-sim-kind="sonar"]')).not.toBeNull();
  });
  it("the SVG export has no sim layer", () => {
    expect(diagramSvg(obstacleCar())).not.toContain('data-layer="sim"');
  });
});
