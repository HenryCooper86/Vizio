import { describe, expect, it } from "vitest";
import { addUsage, emptyUsage, estimateCost, PRICES } from "./usage";

describe("usage", () => {
  it("adds counters and treats missing ones as zero", () => {
    expect(addUsage({ input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }, { output: 5 })).toEqual({ input: 1, output: 7, cacheRead: 3, cacheWrite: 4 });
    expect(addUsage(emptyUsage(), {})).toEqual(emptyUsage());
  });
  it("prices a request per million tokens", () => {
    const u = { input: 1_000_000, output: 500_000, cacheRead: 2_000_000, cacheWrite: 1_000_000 };
    expect(estimateCost("claude-opus-5-5", u)).toBeCloseTo(4 + 10 + 0.4 + 5);
    expect(estimateCost("claude-haiku-5-5", { ...emptyUsage(), output: 1_000_000 })).toBeCloseTo(0.5);
  });
  it("has the table, with cache writes at 1.25 x input", () => {
    for (const p of Object.values(PRICES)) expect(p.cacheWrite).toBeCloseTo(p.input * 1.25);
    expect(PRICES["claude-fable-5-2"]).toEqual({ input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 });
  });
  it("has no estimate for an unknown model", () => {
    expect(estimateCost("gpt-4o", emptyUsage())).toBeNull();
    expect(estimateCost("constructor", emptyUsage())).toBeNull();
  });
});
