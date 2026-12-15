// The console's device badges over the diagram: one per simulated part,
// screen only.

import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { obstacleCar } from "../examples/obstacleCar";
import { diagramSvg } from "../export/diagramSvg";
import { LangProvider } from "../i18n/LangProvider";
import type { SimVisual } from "../sim/types";
import { Diagram } from "./Diagram";
import { glowColor } from "./glow";
import { PING_HOLD_MS, SimLayer } from "./SimLayer";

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
  { kind: "led", brightness: 0.4 },
  { kind: "buzzer", hz: 2000 },
  { kind: "pixels", colours: [[255, 0, 0], [0, 0, 255]] },
  { kind: "tof", distanceMm: 300 },
  { kind: "motion", detected: true },
  { kind: "gps", fix: true, lat: 51.4779, lon: 0 },
  { kind: "stick", x: 50, y: -50, pressed: false },
  { kind: "knob", turn: 40 },
  { kind: "encoder", position: 3, pressed: false },
  { kind: "hdmi", width: 1920, height: 1080, lines: ["Speed 12 km/h"] },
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

  it("draws an HDMI display's test picture with at most three of its lines and its size (R201)", () => {
    const d = obstacleCar();
    const lines = ["one", "a line much longer than the badge has room for", "three", "four"];
    const { container } = render(
      <svg>
        <SimLayer design={d} visuals={new Map<string, SimVisual>([[d.parts[0].id, { kind: "hdmi", width: 1920, height: 1080, lines }]])} />
      </svg>,
    );
    const g = container.querySelector("[data-sim-hdmi]")!;
    expect(g.getAttribute("data-sim-hdmi")).toBe("1920x1080");
    expect(g.getAttribute("data-sim-lines")).toBe("4");
    expect([...g.querySelectorAll("text")].map((t) => t.textContent)).toEqual(["one", "a line much longer than ", "three", "HDMI 1920×1080"]);
    expect(g.querySelectorAll("rect").length).toBe(1 + 7); // the frame and seven colour bars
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

  it("draws the LED badge: a lamp whose fill follows the brightness, and its word", () => {
    const d = obstacleCar();
    const draw = (brightness: number) =>
      render(
        <svg>
          <SimLayer design={d} visuals={new Map([[d.parts[0].id, { kind: "led", brightness }]])} />
        </svg>,
      );
    const word = (c: HTMLElement) => c.querySelector("text")!.textContent;
    const fill = (c: HTMLElement) => c.querySelector("[data-sim-brightness]")!.getAttribute("fill-opacity");
    let r = draw(0);
    expect(word(r.container)).toBe("off");
    expect(fill(r.container)).toBe("0");
    r.unmount();
    r = draw(1);
    expect(word(r.container)).toBe("on");
    expect(fill(r.container)).toBe("1");
    r.unmount();
    r = draw(0.4);
    expect(word(r.container)).toBe("40%");
    expect(fill(r.container)).toBe("0.4");
    r.unmount();
    r = draw(7); // out of range is clamped, never drawn beyond full
    expect(word(r.container)).toBe("on");
    expect(fill(r.container)).toBe("1");
    r.unmount();
    // The widest word ends inside the badge.
    r = draw(0.5);
    const text = r.container.querySelector("text")!;
    const badgeWidth = Number(r.container.querySelector("rect")!.getAttribute("width"));
    expect(Number(text.getAttribute("x")) + 3 * 6 + 26).toBeLessThanOrEqual(badgeWidth);
    r.unmount();
  });

  it("draws the buzzer badge: a speaker, sound arcs only while it sounds, the frequency inside the badge", () => {
    const d = obstacleCar();
    const draw = (hz: number | null) =>
      render(
        <svg>
          <SimLayer design={d} visuals={new Map([[d.parts[0].id, { kind: "buzzer", hz }]])} />
        </svg>,
      );
    let r = draw(null);
    expect(r.container.querySelector("text")!.textContent).toBe("—");
    expect(r.container.querySelectorAll(".sim-ping")).toHaveLength(0);
    r.unmount();
    r = draw(2000);
    expect(r.container.querySelector("text")!.textContent).toBe("2000 Hz");
    // The arcs use the sonar's ripple class, which the reduced-motion rule stops.
    expect(r.container.querySelectorAll(".sim-ping")).toHaveLength(2);
    r.unmount();
    r = draw(20000);
    const text = r.container.querySelector("text")!;
    expect(text.textContent).toBe("20000 Hz");
    const badgeWidth = Number(r.container.querySelector("rect")!.getAttribute("width"));
    expect(Number(text.getAttribute("x")) + 8 * 6 + 26).toBeLessThanOrEqual(badgeWidth);
    r.unmount();
  });

  it("draws the strip badge: a square per LED in its colour, the first 16 with a +N mark, inside the badge", () => {
    const d = obstacleCar();
    const draw = (n: number) =>
      render(
        <svg>
          <SimLayer
            design={d}
            visuals={new Map([[d.parts[0].id, { kind: "pixels", colours: Array.from({ length: n }, (_, i) => [i, 255 - i, 7] as [number, number, number]) }]])}
          />
        </svg>,
      );
    let r = draw(3);
    let squares = [...r.container.querySelectorAll("[data-sim-pixel]")];
    expect(squares.map((e) => e.getAttribute("fill"))).toEqual(["rgb(0,255,7)", "rgb(1,254,7)", "rgb(2,253,7)"]);
    expect(r.container.querySelector("text")).toBeNull();
    r.unmount();
    r = draw(16);
    expect(r.container.querySelectorAll("[data-sim-pixel]")).toHaveLength(16);
    expect(r.container.querySelector("text")).toBeNull();
    r.unmount();
    r = draw(60);
    squares = [...r.container.querySelectorAll("[data-sim-pixel]")];
    expect(squares).toHaveLength(16);
    expect(r.container.querySelector("text")!.textContent).toBe("+44");
    // Every square sits inside the badge rect (both are centred on the badge's origin).
    const badge = r.container.querySelector("rect")!;
    const half = Number(badge.getAttribute("width")) / 2;
    for (const e of squares) {
      const x = Number(e.getAttribute("x"));
      expect(x).toBeGreaterThanOrEqual(-half);
      expect(x + Number(e.getAttribute("width"))).toBeLessThanOrEqual(half);
    }
    const y = Number(squares[0].getAttribute("y"));
    expect(y).toBeGreaterThanOrEqual(Number(badge.getAttribute("y")));
    expect(y + Number(squares[0].getAttribute("height"))).toBeLessThanOrEqual(Number(badge.getAttribute("y")) + Number(badge.getAttribute("height")));
    r.unmount();
    r = draw(1);
    expect(r.container.querySelectorAll("[data-sim-pixel]")).toHaveLength(1);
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

describe("SimLayer badges of the sensors and inputs", () => {
  const d = obstacleCar();
  const draw = (v: SimVisual) =>
    render(
      <svg>
        <SimLayer design={d} visuals={new Map([[d.parts[0].id, v]])} />
      </svg>,
    );
  const texts = (c: HTMLElement) => [...c.querySelectorAll("text")].map((t) => t.textContent);
  /** Every text ends inside the badge: the group sits 26 px right of the badge's left edge, 6 px a character. */
  const fits = (c: HTMLElement) => {
    const badge = Number(c.querySelector("rect")!.getAttribute("width"));
    for (const t of c.querySelectorAll("text")) {
      const end = 26 + Number(t.getAttribute("x")) + (t.textContent ?? "").length * 6;
      expect(end, t.textContent ?? "").toBeLessThanOrEqual(badge);
    }
  };

  it("the ranger shows its distance in mm, or a dash when nothing came back", () => {
    let r = draw({ kind: "tof", distanceMm: 2000 });
    expect(texts(r.container)).toEqual(["2000 mm"]);
    expect(r.container.querySelector('[data-sim-mm="2000"]')).not.toBeNull();
    fits(r.container);
    r.unmount();
    r = draw({ kind: "tof", distanceMm: 0 });
    expect(texts(r.container)).toEqual(["0 mm"]);
    r.unmount();
    r = draw({ kind: "tof", distanceMm: null });
    expect(texts(r.container)).toEqual(["—"]);
    r.unmount();
  });

  it("the motion sensor ripples only while it sees motion, and says so", () => {
    let r = draw({ kind: "motion", detected: true });
    expect(texts(r.container)).toEqual(["motion"]);
    expect(r.container.querySelectorAll(".sim-ping").length).toBe(2);
    fits(r.container);
    r.unmount();
    r = draw({ kind: "motion", detected: false });
    expect(texts(r.container)).toEqual(["still"]);
    expect(r.container.querySelector(".sim-ping")).toBeNull();
    expect(r.container.querySelector('[data-sim-motion="no"]')).not.toBeNull();
    r.unmount();
  });

  it("the GPS shows its position to two decimals, or no fix, inside the badge", () => {
    let r = draw({ kind: "gps", fix: true, lat: -90, lon: -180 });
    expect(texts(r.container)).toEqual(["-90.00 -180.00"]);
    fits(r.container);
    r.unmount();
    r = draw({ kind: "gps", fix: true, lat: 51.4779, lon: 0 });
    expect(texts(r.container)).toEqual(["51.48 0.00"]);
    r.unmount();
    r = draw({ kind: "gps", fix: false, lat: 10, lon: 20 });
    expect(texts(r.container)).toEqual(["no fix"]);
    expect(r.container.querySelector('[data-sim-fix="no"]')).not.toBeNull();
    fits(r.container);
    r.unmount();
  });

  it("the stick's cap moves with the axes and fills when pressed; the widest text fits", () => {
    let r = draw({ kind: "stick", x: -100, y: -100, pressed: true });
    expect(texts(r.container)).toEqual(["-100 -100"]);
    expect(r.container.querySelector('[data-sim-stick="-100,-100"]')).not.toBeNull();
    expect((r.container.querySelector("[data-sim-stick]") as SVGGElement).style.transform).toBe("translate(-5px, 5px)");
    expect(r.container.querySelector('[data-sim-pressed="yes"]')).not.toBeNull();
    fits(r.container);
    r.unmount();
    r = draw({ kind: "stick", x: 0, y: 100, pressed: false });
    expect((r.container.querySelector("[data-sim-stick]") as SVGGElement).style.transform).toBe("translate(0px, -5px)");
    r.unmount();
  });

  it("the potentiometer's pointer sweeps 270 degrees over 0 to 100 %", () => {
    for (const [turn, deg] of [[0, -135], [50, 0], [100, 135]] as const) {
      const r = draw({ kind: "knob", turn });
      expect((r.container.querySelector("[data-sim-turn]") as SVGGElement).style.transform).toBe(`rotate(${deg}deg)`);
      expect(texts(r.container)).toEqual([`${turn}%`]);
      fits(r.container);
      r.unmount();
    }
  });

  it("the encoder shows the detent count (even a long one fits) and its pressed centre", () => {
    let r = draw({ kind: "encoder", position: -1000, pressed: true });
    expect(texts(r.container)).toEqual(["-1000"]);
    expect(r.container.querySelector('[data-sim-position="-1000"]')).not.toBeNull();
    expect(r.container.querySelector('[data-sim-pressed="yes"]')).not.toBeNull();
    fits(r.container);
    r.unmount();
    r = draw({ kind: "encoder", position: 1, pressed: false });
    expect((r.container.querySelector("[data-sim-position]") as SVGGElement).style.transform).toBe("rotate(15deg)");
    r.unmount();
  });

  it("the weather badge takes a sensor with no pressure (the DHT22)", () => {
    const r = draw({ kind: "climate", celsius: -40, humidity: 100, hpa: null });
    expect(texts(r.container)).toEqual(["-40.0° 100%"]);
    fits(r.container);
    r.unmount();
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

// Badges that hold still (R195): a reading that wavers doesn't restart a turn, and a sonar read
// every few tenths ripples steadily instead of flickering with each 60 ms ping.
describe("steady badges", () => {
  const d = obstacleCar();
  const sonar = d.parts.find((p) => p.type === "hc-sr04")!.id;
  const motor = d.parts.find((p) => p.type === "tt-gear-motor")!.id;
  const layer = (v: Map<string, SimVisual>) => <svg><SimLayer design={d} visuals={v} /></svg>;

  it("a motor's wheel turns in steps of a tenth of full speed", () => {
    const at = (speed: number) => {
      const r = render(layer(new Map([[motor, { kind: "motor", speed }]])));
      const s = (r.container.querySelector(".sim-spin") as SVGGElement).style.animationDuration;
      r.unmount();
      return s;
    };
    expect(at(0.49)).toBe(at(0.52));
    expect(at(1)).toBe("1.6s");
    expect(at(-1)).toBe("1.6s");
  });

  it("a sonar's rings stay for a beat after its last ping, then go", () => {
    vi.useFakeTimers();
    try {
      const r = render(layer(new Map([[sonar, { kind: "sonar", pinging: true, distanceCm: 42 }]])));
      expect(r.container.querySelectorAll(".sim-ping")).toHaveLength(2);
      // Sampled between pings: still rippling.
      r.rerender(layer(new Map([[sonar, { kind: "sonar", pinging: false, distanceCm: 42 }]])));
      expect(r.container.querySelectorAll(".sim-ping")).toHaveLength(2);
      act(() => void vi.advanceTimersByTime(PING_HOLD_MS + 50));
      expect(r.container.querySelectorAll(".sim-ping")).toHaveLength(0);
      r.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("draws a colour screen's picture inside its badge, and only while the screen is lit (R198)", () => {
    const d = obstacleCar();
    const draw = (v: SimVisual) =>
      render(
        <svg>
          <SimLayer design={d} visuals={new Map([[d.parts[0].id, v]])} />
        </svg>,
      );
    const pixels = new Uint16Array(240 * 320).fill(0x001f);
    let r = draw({ kind: "screen", width: 240, height: 320, round: false, light: 1, pixels, version: 3 });
    const g = r.container.querySelector('[data-sim-screen="240x320"]')!;
    expect(g.getAttribute("data-sim-version")).toBe("3");
    const image = g.querySelector("image")!;
    expect(image.getAttribute("href")).toMatch(/^data:image\/bmp;base64,/);
    // 96 samples on the long side, drawn at half: 36 x 48, inside the badge's 58 x 54.
    expect([image.getAttribute("width"), image.getAttribute("height")]).toEqual(["36", "48"]);
    const badge = r.container.querySelector("[data-sim] > rect")!;
    expect(Number(badge.getAttribute("height"))).toBeGreaterThan(48);
    expect(Number(badge.getAttribute("width"))).toBeGreaterThan(36);
    r.unmount();
    r = draw({ kind: "screen", width: 240, height: 240, round: true, light: 0, pixels: new Uint16Array(240 * 240), version: 0 });
    expect(r.container.querySelector('[data-sim-light="0"]')).not.toBeNull();
    expect(r.container.querySelector("image")).toBeNull();
    r.unmount();
  });
});
