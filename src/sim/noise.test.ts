import { describe, expect, it } from "vitest";
import { mulberry32, noiseFor, seedOf } from "./noise";

describe("noise", () => {
  it("is deterministic per design and part", () => {
    const a = noiseFor("d1", "p1");
    const b = noiseFor("d1", "p1");
    const c = noiseFor("d1", "p2");
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect([c(), c(), c()]).not.toEqual(first);
  });
  it("stays in [0, 1) and spreads out", () => {
    const r = mulberry32(seedOf("spread"));
    const xs = Array.from({ length: 2000 }, r);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});
