import { beforeEach, describe, expect, it } from "vitest";
import { PLACES_DESIGNS_MAX, PLACES_KEY, loadPlaces, savePlaces } from "./places";

beforeEach(() => localStorage.clear());

describe("the bench's arrangement (R173)", () => {
  it("is kept per design, for the parts the design still has", () => {
    savePlaces("d1", new Map([["a", { x: 12.5, y: -30, turn: 1 }], ["gone", { x: 5, y: 5, turn: 0 }]]));
    expect(loadPlaces("d1", ["a", "b"])).toEqual(new Map([["a", { x: 12.5, y: -30, turn: 1 }]]));
    expect(loadPlaces("d2", ["a"]).size).toBe(0);
  });

  it("forgets a design tidied back, and keeps at most the newest designs", () => {
    savePlaces("d1", new Map([["a", { x: 1, y: 2, turn: 0 }]]));
    savePlaces("d1", new Map());
    expect(JSON.parse(localStorage.getItem(PLACES_KEY)!)).toEqual({});
    for (let i = 0; i < PLACES_DESIGNS_MAX + 3; i++) savePlaces(`d${i}`, new Map([["a", { x: 1, y: 0, turn: 0 }]]));
    const kept = Object.keys(JSON.parse(localStorage.getItem(PLACES_KEY)!));
    expect(kept).toHaveLength(PLACES_DESIGNS_MAX);
    expect(kept).not.toContain("d0");
  });

  it("drops what makes no sense: a damaged record, a far-off place, a turn that isn't a quarter", () => {
    localStorage.setItem(PLACES_KEY, "{not json");
    expect(loadPlaces("d1", ["a"]).size).toBe(0);
    localStorage.setItem(PLACES_KEY, JSON.stringify({ d1: { a: [1e9, 0, 0], b: [1, 1, 7], c: "x", d: [3, 4, 2] } }));
    expect(loadPlaces("d1", ["a", "b", "c", "d"])).toEqual(new Map([["d", { x: 3, y: 4, turn: 2 }]]));
  });
});
