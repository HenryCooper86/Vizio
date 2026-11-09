import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext } from "../types";
import { ttMotor } from "./ttMotor";

const driver = (levels: Record<string, number>) =>
  ({ terminal: (pin: string) => levels[pin] ?? 0 }) as unknown as Device;

const ctx = (neighbours: Record<string, { device: Device; pin: string }>): DeviceContext => ({
  partId: "m",
  part: { id: "m", type: "tt-gear-motor", name: "", x: 0, y: 0, settings: {} },
  def: getPart("tt-gear-motor")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: (pin) => neighbours[pin] ?? null,
});

describe("TT motor", () => {
  it("speed is M+'s terminal less M−'s", () => {
    const levels = { out1: 1, out2: 0 };
    const d = driver(levels);
    const m = ttMotor(ctx({ m1: { device: d, pin: "out1" }, m2: { device: d, pin: "out2" } }));
    expect(m.visual(0)).toEqual({ kind: "motor", speed: 1 });
    levels.out1 = 0;
    levels.out2 = 0.5;
    expect(m.visual(0)).toEqual({ kind: "motor", speed: -0.5 });
    levels.out1 = 1;
    levels.out2 = 1;
    expect(m.visual(0)).toEqual({ kind: "motor", speed: 0 });
  });

  it("a terminal with no driver counts as 0", () => {
    expect(ttMotor(ctx({})).visual(0)).toEqual({ kind: "motor", speed: 0 });
    const m = ttMotor(ctx({ m2: { device: driver({ x: 1 }), pin: "x" } }));
    expect(m.visual(0)).toEqual({ kind: "motor", speed: -1 });
  });
});
