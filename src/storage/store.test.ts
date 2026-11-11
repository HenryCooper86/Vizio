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
    expect(saveDesign(a, s)).toMatchObject({ ok: true });
    await new Promise((r) => setTimeout(r, 5));
    expect(saveDesign(b, s)).toMatchObject({ ok: true });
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
      code: "save-failed",
    });
  });

  // A43: the record is written before the index; an index write that fails
  // must not leave a record behind that a failed save reported as unsaved.
  describe("an index write that fails", () => {
    const failIndex = (s: ReturnType<typeof memory>) => {
      const set = s.setItem;
      s.setItem = (k: string, v: string) => {
        if (k === "vizio-maker-v1:index") throw new DOMException("full", "QuotaExceededError");
        set(k, v);
      };
    };

    it("puts the previous record back", () => {
      const s = memory();
      const a = newDesign("A");
      saveDesign(a, s);
      const before = s.getItem(`vizio-maker-v1:design:${a.id}`);
      failIndex(s);
      expect(saveDesign({ ...a, name: "A, edited" }, s)).toMatchObject({ ok: false });
      expect(s.getItem(`vizio-maker-v1:design:${a.id}`)).toBe(before);
    });

    it("removes a new record", () => {
      const s = memory();
      failIndex(s);
      const a = newDesign("A");
      expect(saveDesign(a, s)).toMatchObject({ ok: false });
      expect(s.getItem(`vizio-maker-v1:design:${a.id}`)).toBeNull();
    });
  });

  it("never touches keys outside the prefix", () => {
    const originals: Record<string, string> = { "old-app:thing": "1", "other": "2", "c": "3" };
    const s = memory({ ...originals });
    const d = newDesign();
    saveDesign(d, s);
    setLastOpened(d.id, s);
    listDesigns(s);
    deleteDesign(d.id, s);
    // Every key outside the prefix is one of the originals, with its value.
    for (const [k, v] of s.data.entries()) {
      if (!k.startsWith("vizio-maker-v1:")) expect(originals[k], k).toBe(v);
    }
    for (const [k, v] of Object.entries(originals)) expect(s.getItem(k)).toBe(v);
  });

  describe("unreadable index", () => {
    function seeded() {
      const s = memory();
      const a = newDesign("A");
      const b = newDesign("B");
      saveDesign(a, s);
      saveDesign(b, s);
      s.setItem("vizio-maker-v1:index", "{broken");
      return { s, a, b };
    }

    it("rebuilds the list by scanning, without writing", () => {
      const { s, a, b } = seeded();
      const before = [...s.data.entries()];
      expect(listDesigns(s).map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
      expect([...s.data.entries()]).toEqual(before);
    });

    it("a missing index is rebuilt too: stored designs stay listed, and a save keeps them", () => {
      const { s, a, b } = seeded();
      s.removeItem("vizio-maker-v1:index");
      expect(listDesigns(s).map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
      const c = newDesign("C");
      expect(saveDesign(c, s)).toMatchObject({ ok: true });
      expect(listDesigns(s).map((x) => x.id).sort()).toEqual([a.id, b.id, c.id].sort());
      expect(s.getItem("vizio-maker-v1:index.corrupt")).toBeNull();
    });

    it("keeps every design listed after a save, and backs up the corrupt value", () => {
      const { s, a, b } = seeded();
      const c = newDesign("C");
      expect(saveDesign(c, s)).toMatchObject({ ok: true });
      expect(listDesigns(s).map((x) => x.id).sort()).toEqual([a.id, b.id, c.id].sort());
      expect(s.getItem("vizio-maker-v1:index.corrupt")).toBe("{broken");
    });

    it("keeps the first backup and rebuilds on delete", () => {
      const { s, a, b } = seeded();
      s.setItem("vizio-maker-v1:index.corrupt", "first");
      deleteDesign(a.id, s);
      expect(s.getItem("vizio-maker-v1:index.corrupt")).toBe("first");
      expect(listDesigns(s).map((x) => x.id)).toEqual([b.id]);
    });

    it("scan ignores foreign keys and corrupt records", () => {
      const { s, a, b } = seeded();
      s.setItem("old-app:design:x", JSON.stringify(newDesign("Foreign")));
      s.setItem("vizio-maker-v1:design:bad", "{nope");
      expect(listDesigns(s).map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    });
  });
});
