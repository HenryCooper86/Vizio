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
  { kind: "busServo", angle: 180, id: 3 },
  { kind: "bluetooth", paired: true, toPhone: "hello from the board", fromPhone: "go" },
  { kind: "camera", frame: { width: 640, height: 480, light: 80, distanceCm: 42, counter: 12 } },
  { kind: "power", volts: 7.4, amps: 0.18, charge: 60 },
  { kind: "none" },
  { kind: "climate", celsius: 22, humidity: 45, hpa: 1013 },
  { kind: "pwm", channels: [0.075, 0, 1, ...Array<number>(13).fill(0)], freqHz: 50.03 },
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

  it("draws the four new kinds' contents", () => {
    const d = obstacleCar();
    const draw = (v: SimVisual) =>
      render(
        <svg>
          <SimLayer design={d} visuals={new Map([[d.parts[0].id, v]])} />
        </svg>,
      );
    const texts = (c: HTMLElement) => [...c.querySelectorAll("text")].map((t) => t.textContent);

    let r = draw({ kind: "busServo", angle: 180, id: 3 });
    expect(texts(r.container)).toEqual(["#3 180°"]);
    r.unmount();

    r = draw({ kind: "bluetooth", paired: true, toPhone: "hello from the board", fromPhone: "go" });
    expect(texts(r.container)).toEqual(["paired", "> hello fro", "< go"]);
    expect(r.container.querySelector('[data-sim-paired="yes"]')).not.toBeNull();
    r.unmount();
    r = draw({ kind: "bluetooth", paired: false, toPhone: "", fromPhone: "" });
    expect(r.container.querySelector('[data-sim-paired="no"]')).not.toBeNull();
    r.unmount();

    r = draw({ kind: "camera", frame: { width: 640, height: 480, light: 80, distanceCm: 42, counter: 12 } });
    expect(texts(r.container)).toEqual(["#12 80%"]);
    // The thumbnail is rects, merged along rows: far fewer than 48 x 32, and covering the full width of every row.
    const rects = r.container.querySelectorAll("[data-sim-thumb] rect");
    expect(rects.length).toBeGreaterThanOrEqual(32);
    expect(rects.length).toBeLessThan(48 * 32 / 4);
    r.unmount();
    // A different light level changes the drawing.
    const dark = draw({ kind: "camera", frame: { width: 640, height: 480, light: 10, distanceCm: 42, counter: 12 } });
    const fills = (c: HTMLElement) => [...c.querySelectorAll("[data-sim-thumb] rect")].map((e) => e.getAttribute("fill")).join();
    r = draw({ kind: "camera", frame: { width: 640, height: 480, light: 80, distanceCm: 42, counter: 12 } });
    expect(fills(r.container)).not.toBe(fills(dark.container));
    dark.unmount();
    r.unmount();

    r = draw({ kind: "power", volts: 7.4, amps: 0.18, charge: 60 });
    expect(texts(r.container)).toEqual(["7.4 V", "0.18 A"]);
    expect(r.container.querySelector('[data-sim-charge="60"]')).not.toBeNull();
    r.unmount();
    r = draw({ kind: "power", volts: 12, amps: 1.5, charge: null }); // a supply has no battery bar
    expect(r.container.querySelector("[data-sim-charge]")).toBeNull();
    r.unmount();
  });

  it("draws the weather badge: a thermometer and the temperature and humidity, inside the badge", () => {
    const d = obstacleCar();
    const draw = (celsius: number, humidity: number) =>
      render(
        <svg>
          <SimLayer design={d} visuals={new Map([[d.parts[0].id, { kind: "climate", celsius, humidity, hpa: 1013 }]])} />
        </svg>,
      );
    let r = draw(22, 45);
    expect([...r.container.querySelectorAll("text")].map((t) => t.textContent)).toEqual(["22.0° 45%"]);
    // The mercury rises with the temperature: -40 degC is empty, 85 degC is full.
    expect(r.container.querySelector('[data-sim-level="50"]')).not.toBeNull();
    r.unmount();
    r = draw(-40, 100);
    expect(r.container.querySelector('[data-sim-level="0"]')).not.toBeNull();
    // The widest text, 11 characters at 6 px, ends inside the badge (the group sits 26 px right of its left edge).
    const rect = r.container.querySelector("rect")!;
    const badgeWidth = Number(rect.getAttribute("width"));
    const text = r.container.querySelector("text")!;
    expect(text.textContent).toBe("-40.0° 100%");
    expect(Number(text.getAttribute("x")) + 11 * 6 + 26).toBeLessThanOrEqual(badgeWidth);
    r.unmount();
    r = draw(85, 0);
    expect(r.container.querySelector('[data-sim-level="100"]')).not.toBeNull();
    r.unmount();
  });

  it("draws the PWM driver's badge: sixteen bars and the frequency, inside the badge", () => {
    const d = obstacleCar();
    const draw = (v: SimVisual) =>
      render(
        <svg>
          <SimLayer design={d} visuals={new Map([[d.parts[0].id, v]])} />
        </svg>,
      );
    let r = draw({ kind: "pwm", channels: [0.075, ...Array<number>(15).fill(0)], freqHz: 1525.88 });
    const bars = r.container.querySelectorAll(".sim-turn");
    expect(bars).toHaveLength(16);
    expect(Number(bars[0].getAttribute("height"))).toBeGreaterThan(Number(bars[1].getAttribute("height")));
    const text = r.container.querySelector("text")!;
    expect(text.textContent).toBe("1526 Hz");
    const badgeWidth = Number(r.container.querySelector("rect")!.getAttribute("width"));
    expect(Number(text.getAttribute("x")) + 7 * 6 + 26).toBeLessThanOrEqual(badgeWidth);
    // The last bar's right edge stays inside the badge's left part too.
    expect(Number(bars[15].getAttribute("x")) + 26).toBeLessThan(Number(text.getAttribute("x")) + 26);
    r.unmount();
    r = draw({ kind: "pwm", channels: Array<number>(16).fill(0), freqHz: null });
    expect(r.container.querySelector("text")!.textContent).toBe("—");
    r.unmount();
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
