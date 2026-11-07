import { describe, expect, it, vi } from "vitest";
import { openNewDesign } from "./openNewDesign";

const okStore = () => ({
  saveDesign: vi.fn(() => ({ ok: true as const })),
  deleteDesign: vi.fn(),
});

describe("openNewDesign", () => {
  it("saves then opens", () => {
    const store = okStore();
    const order: string[] = [];
    store.saveDesign.mockImplementation(() => {
      order.push("save");
      return { ok: true as const };
    });
    const open = vi.fn(() => {
      order.push("open");
      return { ok: true as const };
    });
    const r = openNewDesign(store, "My first robot", open);
    expect(order).toEqual(["save", "open"]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.design.name).toBe("My first robot");
      expect(open).toHaveBeenCalledWith(r.design);
      expect(store.saveDesign).toHaveBeenCalledWith(r.design);
    }
  });

  it("store failure returns its message and never opens", () => {
    const store = okStore();
    store.saveDesign.mockReturnValue({ ok: false as never, message: "Storage is full" } as never);
    const open = vi.fn(() => ({ ok: true as const }));
    const r = openNewDesign(store, undefined, open);
    expect(r).toEqual({ ok: false, reason: "store", message: "Storage is full" });
    expect(open).not.toHaveBeenCalled();
    expect(store.deleteDesign).not.toHaveBeenCalled();
  });

  it("refused open deletes the new design and returns the reason", () => {
    const store = okStore();
    const open = vi.fn(() => ({ ok: false as const, reason: "conflict" as const }));
    const r = openNewDesign(store, undefined, open);
    expect(r.ok).toBe(false);
    if (!r.ok && r.reason !== "store") {
      expect(r.reason).toBe("conflict");
      expect(store.deleteDesign).toHaveBeenCalledWith(r.design.id);
    } else throw new Error("expected a refusal");
  });
});
