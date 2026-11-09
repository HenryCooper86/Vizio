import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { DeviceContext } from "../types";
import { hcSr04 } from "./hcSr04";

const ctx = (seed = "d"): DeviceContext => ({
  partId: "s",
  part: { id: "s", type: "hc-sr04", name: "", x: 0, y: 0, settings: {} },
  def: getPart("hc-sr04")!,
  random: noiseFor(seed, "s"),
  fixedLevel: () => null,
  neighbour: () => null,
});

const ping = (d: ReturnType<typeof hcSr04>, t: number) => {
  d.write("trig", { kind: "level", level: 1 }, t);
  d.write("trig", { kind: "level", level: 0 }, t);
};

describe("HC-SR04", () => {
  it("echoes 42 cm × 58 µs = 2436 µs at the default distance, whatever the seed", () => {
    for (const seed of ["a", "b", "c", "d", "e"]) {
      const d = hcSr04(ctx(seed));
      expect(d.scene).toEqual([{ id: "distance", kind: "range", min: 2, max: 400, step: 1, value: 42, unit: "cm" }]);
      ping(d, 0);
      expect(d.pulse!("echo", 1)).toBe(2436);
    }
  });

  it("answers each ranging once; nothing before a trigger", () => {
    const d = hcSr04(ctx());
    expect(d.pulse!("echo", 0)).toBe(0);
    d.write("trig", { kind: "level", level: 1 }, 0);
    expect(d.pulse!("echo", 0)).toBe(0); // still high: no ranging yet
    d.write("trig", { kind: "level", level: 0 }, 1);
    expect(d.pulse!("echo", 2)).toBe(2436);
    expect(d.pulse!("echo", 3)).toBe(0);
  });

  it("follows the scene, and gives no echo past 400 cm", () => {
    const d = hcSr04(ctx());
    d.setScene("distance", 100);
    ping(d, 0);
    expect(d.pulse!("echo", 0)).toBe(5800);
    d.setScene("distance", 400);
    ping(d, 1);
    expect(d.pulse!("echo", 1)).toBe(23200);
    d.setScene("distance", 401);
    ping(d, 2);
    expect(d.pulse!("echo", 2)).toBe(0);
    expect(d.visual(2)).toEqual({ kind: "sonar", pinging: true, distanceCm: null });
  });

  it("noise stays within ±0.3 cm and is the same for the same seed", () => {
    const run = (seed: string) => {
      const d = hcSr04(ctx(seed));
      d.setScene("distance", 42.4);
      const out: number[] = [];
      for (let i = 0; i < 50; i++) {
        ping(d, i);
        out.push(d.pulse!("echo", i));
      }
      return out;
    };
    const a = run("x");
    expect(run("x")).toEqual(a);
    for (const us of a) expect([42 * 58, 43 * 58]).toContain(us);
    expect(new Set(a).size).toBe(2); // 42.4 ± 0.3 crosses 42.5 sometimes
  });

  it("pings for 60 ms after a trigger and shows the last distance", () => {
    const d = hcSr04(ctx());
    expect(d.visual(0)).toEqual({ kind: "sonar", pinging: false, distanceCm: null });
    ping(d, 100);
    expect(d.visual(159)).toEqual({ kind: "sonar", pinging: true, distanceCm: 42 });
    expect(d.visual(160)).toEqual({ kind: "sonar", pinging: false, distanceCm: 42 });
    expect(d.visual(0)).not.toBe(d.visual(0));
  });

  it("Echo idles low; Trig holds nothing", () => {
    const d = hcSr04(ctx());
    expect(d.read("echo", 0)).toBe(0);
    expect(d.read("trig", 0)).toBeNull();
  });
});
