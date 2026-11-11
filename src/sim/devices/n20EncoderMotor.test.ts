import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext } from "../types";
import { COUNTS_PER_SECOND, n20EncoderMotor } from "./n20EncoderMotor";
import { QUADRATURE_REST, QUADRATURE_STEPS } from "./quadratureMath";

const driver = (levels: Record<string, number>) => ({ terminal: (pin: string) => levels[pin] ?? 0 }) as unknown as Device;

function motor(levels: Record<string, number>, volts: number | null = 5) {
  const d = driver(levels);
  const ctx: DeviceContext = {
    partId: "m",
    part: { id: "m", type: "n20-encoder-motor", name: "", x: 0, y: 0, settings: {} },
    def: getPart("n20-encoder-motor")!,
    random: () => 0,
    fixedLevel: () => null,
    neighbour: (pin) => (pin === "m1" ? { device: d, pin: "out1" } : pin === "m2" ? { device: d, pin: "out2" } : null),
    netVolts: () => volts,
  };
  return n20EncoderMotor(ctx);
}
const ab = (m: Device, t: number) => [m.read("enc_a", t), m.read("enc_b", t)];
/** Run for a while in small steps, noting each new A/B state. */
function states(m: Device, from: number, ms: number) {
  const seen: number[][] = [];
  for (let t = from; t <= from + ms; t += 1) {
    m.tick(1, t);
    const s = ab(m, t) as number[];
    if (!seen.length || seen[seen.length - 1].join() !== s.join()) seen.push(s);
  }
  return seen;
}

describe("N20 gear motor with encoder", () => {
  it("the motor leads follow the driver as the TT motor does", () => {
    const levels = { out1: 1, out2: 0 };
    const m = motor(levels);
    expect(m.visual(0)).toEqual({ kind: "motor", speed: 1 });
    levels.out1 = 0;
    levels.out2 = 0.5;
    expect(m.visual(0)).toEqual({ kind: "motor", speed: -0.5 });
    levels.out2 = 0;
    expect(m.visual(0)).toEqual({ kind: "motor", speed: 0 });
  });

  it("stopped: no counts and both lines at rest, however long it waits", () => {
    const m = motor({});
    m.tick(0, 0);
    m.tick(5000, 5000);
    expect(m.encoderCount!()).toBe(0);
    expect(ab(m, 5000)).toEqual([1, 1]);
  });

  it("forward counts up at a rate proportional to speed, in the KY-040's clockwise order", () => {
    const levels = { out1: 1, out2: 0 };
    const m = motor(levels);
    m.tick(0, 0);
    const seen = states(m, 1, Math.ceil(1000 / COUNTS_PER_SECOND)); // a little more than one count at full speed
    const fwd = QUADRATURE_STEPS[1].map((q) => [q.clk, q.dt]);
    expect(seen.slice(0, 5)).toEqual([[1, 1], ...fwd.slice(0, 3), [1, 1]]);
    expect(m.encoderCount!()).toBe(1);
    m.tick(1000, 2000);
    // half speed for one second is half as many counts as full speed
    const half = motor({ out1: 0.5, out2: 0 });
    half.tick(0, 0);
    half.tick(1000, 1000);
    expect(half.encoderCount!()).toBe(Math.trunc(COUNTS_PER_SECOND / 2));
    const full = motor({ out1: 1, out2: 0 });
    full.tick(0, 0);
    full.tick(1000, 1000);
    expect(full.encoderCount!()).toBe(COUNTS_PER_SECOND);
  });

  it("reverse counts down, with B leading", () => {
    const m = motor({ out1: 0, out2: 1 });
    m.tick(0, 0);
    expect(ab(m, 0)).toEqual([1, 1]);
    const seen = states(m, 1, Math.ceil(1000 / COUNTS_PER_SECOND));
    const rev = QUADRATURE_STEPS[-1].map((q) => [q.clk, q.dt]);
    expect(seen.slice(0, 4)).toEqual([...rev.slice(0, 3), [1, 1]]);
    expect(m.encoderCount!()).toBe(-1);
    m.tick(1000, 3000);
    expect(m.encoderCount!()).toBeLessThan(-1);
  });

  it("the count falls back when the direction flips", () => {
    const levels = { out1: 1, out2: 0 };
    const m = motor(levels);
    m.tick(0, 0);
    m.tick(1000, 1000);
    const up = m.encoderCount!();
    expect(up).toBeGreaterThan(5);
    levels.out1 = 0;
    levels.out2 = 1;
    m.tick(500, 1500);
    expect(m.encoderCount!()).toBeLessThan(up);
  });

  it("the lines at rest are the KY-040's rest state", () => {
    expect(QUADRATURE_REST).toEqual({ clk: 1, dt: 1 });
  });

  it("encoder unpowered: the outputs float and nothing is counted, the motor still turns", () => {
    const m = motor({ out1: 1, out2: 0 }, null);
    m.tick(0, 0);
    m.tick(1000, 1000);
    expect(m.encoderCount!()).toBe(0);
    expect(m.read("enc_a", 1000)).toBeNull();
    expect(m.read("enc_b", 1000)).toBeNull();
    expect(m.visual(1000)).toEqual({ kind: "motor", speed: 1 });
  });
});
