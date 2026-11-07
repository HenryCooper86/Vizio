import { describe, expect, it } from "vitest";
import { contenders, pickNearest } from "./touchPick";

const at = { x: 0, y: 0 };
const c = (item: string, d: number) => ({ item, x: d, y: 0 });

describe("pickNearest", () => {
  it("picks a lone candidate within reach", () => {
    expect(pickNearest([c("a", 5)], at)).toEqual({ kind: "pick", item: "a" });
  });
  it("picks when the runner-up is at least 8 px farther", () => {
    expect(pickNearest([c("a", 4), c("b", 12)], at)).toEqual({ kind: "pick", item: "a" });
  });
  it("is ambiguous when the runner-up is under 8 px farther", () => {
    expect(pickNearest([c("a", 4), c("b", 11)], at)).toEqual({ kind: "ambiguous" });
  });
  it("is none when nothing is within 22 px", () => {
    expect(pickNearest([c("a", 23), c("b", 40)], at)).toEqual({ kind: "none" });
    expect(pickNearest([], at)).toEqual({ kind: "none" });
  });
  it("picks at 12 px spacing when tapped 2 px from one", () => {
    const row = [0, 12, 24, 36].map((x, i) => ({ item: `p${i}`, x, y: 0 }));
    expect(pickNearest(row, { x: 2, y: 0 })).toEqual({ kind: "pick", item: "p0" });
  });
  it("zooming in 2x turns an ambiguous tap into a pick", () => {
    const row = (s: number) => [0, 12 * s].map((x, i) => ({ item: `p${i}`, x, y: 0 }));
    expect(pickNearest(row(1), { x: 4, y: 0 })).toEqual({ kind: "ambiguous" });
    expect(pickNearest(row(2), { x: 4, y: 0 })).toEqual({ kind: "pick", item: "p0" });
  });
});

describe("contenders", () => {
  it("is the nearest alone when it clearly wins", () => {
    expect(contenders([c("a", 4), c("b", 12)], at)).toEqual(["a"]);
  });
  it("is the nearest and every candidate under 8 px farther when it is ambiguous", () => {
    expect(contenders([c("c", 20), c("a", 4), c("b", 11)], at)).toEqual(["a", "b"]);
  });
  it("is empty when nothing is within 22 px", () => {
    expect(contenders([c("a", 23)], at)).toEqual([]);
    expect(contenders([], at)).toEqual([]);
  });
});
