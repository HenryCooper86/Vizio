import { describe, expect, it } from "vitest";
import { createHistory, record, redo, undo } from "./history";
import { newDesign } from "./schema";

describe("history", () => {
  it("undo/redo restores", () => {
    const a = newDesign("a"), b = newDesign("b");
    let h = record(createHistory(a), b);
    expect(h.present).toBe(b);
    h = undo(h);
    expect(h.present).toBe(a);
    h = redo(h);
    expect(h.present).toBe(b);
    expect(undo(createHistory(a)).present).toBe(a);
    expect(redo(h)).toBe(h);
  });
  it("record with the same object is a no-op", () => {
    const h = createHistory(newDesign());
    expect(record(h, h.present)).toBe(h);
  });
  it("caps past at 100", () => {
    let h = createHistory(newDesign());
    for (let i = 0; i < 150; i++) h = record(h, newDesign(String(i)));
    expect(h.past).toHaveLength(100);
  });
});
