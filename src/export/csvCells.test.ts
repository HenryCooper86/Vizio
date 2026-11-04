import { describe, expect, it, vi } from "vitest";
import { newDesign } from "../design/schema";
import type { PinRow } from "../tables/pinTable";
import { pinTableCsv } from "./csv";

// A50: the wire type is an enum today, but it reaches the CSV like any other
// cell, so it goes through the same formula and quoting guard.
vi.mock("../tables/pinTable", async (orig) => ({
  ...(await orig<typeof import("../tables/pinTable")>()),
  pinTable: (): PinRow[] => [{ wireId: "w", kind: "wire", from: "A", to: "B", type: "=cmd" as Extract<PinRow, { kind: "wire" }>["type"] }],
}));

describe("pin table CSV", () => {
  it("guards the type cell like the others", () => {
    expect(pinTableCsv(newDesign()).split("\r\n")[1]).toBe(`A,B,"'=cmd"`);
  });
});
