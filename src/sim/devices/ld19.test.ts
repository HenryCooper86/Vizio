import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { DeviceContext } from "../types";
import { ld19, wallDistanceMm } from "./ld19";

const ctx = (seed = "d"): DeviceContext => ({
  partId: "l",
  part: { id: "l", type: "ld19-lidar", name: "", x: 0, y: 0, settings: {} },
  def: getPart("ld19-lidar")!,
  random: noiseFor(seed, "l"),
  fixedLevel: () => null,
  neighbour: () => null,
});

describe("LD19", () => {
  it("sends at 230400 baud on Tx", () => {
    const l = ld19(ctx());
    expect(l.uart!.baud).toBe(230400);
    expect(l.uart!.txPin).toBe("tx");
  });

  it("the room: 2000 mm ahead and behind, 1500 mm to the sides, the corner at 2500 mm", () => {
    expect(wallDistanceMm(0)).toBeCloseTo(2000);
    expect(wallDistanceMm(90)).toBeCloseTo(1500);
    expect(wallDistanceMm(180)).toBeCloseTo(2000);
    expect(wallDistanceMm(270)).toBeCloseTo(1500);
    expect(wallDistanceMm((Math.atan2(1500, 2000) * 180) / Math.PI)).toBeCloseTo(2500);
  });

  it("frames sweep one degree a point with ±5 mm noise, and carry on where they stopped", () => {
    const l = ld19(ctx());
    const first = l.uart!.records(12, 0);
    expect(first.map((r) => r.angle)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const all = [...first, ...l.uart!.records(360, 0)];
    expect(all[12].angle).toBe(12);
    expect(all.at(-1)!.angle).toBe(11); // wrapped past 359
    for (const r of all) {
      expect(Math.abs(r.distanceMm - wallDistanceMm(r.angle))).toBeLessThanOrEqual(5.5);
      expect(r.intensity).toBeGreaterThanOrEqual(190);
      expect(r.intensity).toBeLessThanOrEqual(210);
    }
  });

  it("the same seed sends the same frames", () => {
    expect(ld19(ctx("s")).uart!.records(24, 0)).toEqual(ld19(ctx("s")).uart!.records(24, 0));
  });

  it("sweeps at 3600°/s", () => {
    const l = ld19(ctx());
    expect(l.visual(0)).toEqual({ kind: "lidar", sweeping: true, angle: 0 });
    l.tick(25, 25);
    expect(l.visual(25)).toEqual({ kind: "lidar", sweeping: true, angle: 90 });
    l.tick(100, 125);
    expect(l.visual(125)).toEqual({ kind: "lidar", sweeping: true, angle: 90 });
  });
});
