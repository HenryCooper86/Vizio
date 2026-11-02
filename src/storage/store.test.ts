import { describe, expect, it } from "vitest";
import { newDesign } from "../design/schema";
import { deleteDesign, listDesigns, loadDesign, saveDesign, lastOpenedId, setLastOpened } from "./store";

function memory(seed: Record<string, string> = {}): Storage & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    data,
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

describe("storage", () => {
  it("saves and lists", async () => {
    const s = memory();
    const a = newDesign("A");
    const b = newDesign("B");
    expect(saveDesign(a, s)).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 5));
    expect(saveDesign(b, s)).toEqual({ ok: true });
    expect(listDesigns(s).map((x) => x.name)).toEqual(["B", "A"]);
    expect(loadDesign(a.id, s)?.name).toBe("A");
    setLastOpened(a.id, s);
    expect(lastOpenedId(s)).toBe(a.id);
    deleteDesign(a.id, s);
    expect(loadDesign(a.id, s)).toBeNull();
    expect(listDesigns(s).map((x) => x.name)).toEqual(["B"]);
  });

  it("skips a corrupted record without throwing and leaves it in place", () => {
    const s = memory();
    const a = newDesign("A");
    const b = newDesign("B");
    saveDesign(a, s);
    saveDesign(b, s);
    s.setItem(`vizio-maker-v1:design:${a.id}`, "{not json");
    expect(listDesigns(s).map((x) => x.name)).toEqual(["B"]);
    expect(loadDesign(a.id, s)).toBeNull();
    expect(s.getItem(`vizio-maker-v1:design:${a.id}`)).toBe("{not json");
  });

  it("survives a corrupted index without overwriting it", () => {
    const s = memory({ "vizio-maker-v1:index": "garbage" });
    expect(listDesigns(s)).toEqual([]);
    expect(s.getItem("vizio-maker-v1:index")).toBe("garbage");
  });

  it("reports failure when storage throws", () => {
    const s = memory();
    s.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    expect(saveDesign(newDesign(), s)).toEqual({
      ok: false,
      message: "Couldn't save on this device. Export a JSON backup to keep your work.",
    });
  });

  it("never touches keys outside the prefix", () => {
    const s = memory({ "old-app:thing": "1", "other": "2", "c": "3" });
    const d = newDesign();
    saveDesign(d, s);
    setLastOpened(d.id, s);
    listDesigns(s);
    deleteDesign(d.id, s);
    expect(s.getItem("old-app:thing")).toBe("1");
    expect(s.getItem("other")).toBe("2");
    expect(s.getItem("c")).toBe("3");
    for (const k of s.data.keys()) {
      if (!k.startsWith("vizio-maker-v1:")) expect(["old-app:thing", "other", "c"]).toContain(k);
    }
  });
});
