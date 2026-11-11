// The maker's own parts on this device (rulings R151): saved, listed, edited
// and deleted under one key; a full or missing storage is a result, never a
// throw; a damaged record gives back what is valid in it and keeps the raw
// text, and the designs beside it are never touched.

import { describe, expect, it } from "vitest";
import { CUSTOM_LIBRARY_MAX, type CustomPartSpec } from "../parts/custom";
import { i2c, motor, sensor } from "../parts/customTesting";
import { newDesign } from "../design/schema";
import { CUSTOM_PARTS_KEY, PART_LIBRARY_FULL, PART_SAVE_FAILED, deleteCustomPart, listCustomParts, saveCustomPart } from "./customParts";
import { listDesigns, saveDesign, storeFor } from "./store";

class MemoryStorage implements Storage {
  data = new Map<string, string>();
  full = false;
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  setItem(k: string, v: string) {
    if (this.full) throw new DOMException("full", "QuotaExceededError");
    this.data.set(k, String(v));
  }
}

const many = (n: number): CustomPartSpec[] =>
  Array.from({ length: n }, (_, i) => ({ ...sensor(), id: `custom-00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}` }));

describe("the library on this device", () => {
  it("saves, lists in the order made, edits in place and deletes", () => {
    const s = new MemoryStorage();
    expect(listCustomParts(s)).toEqual([]);
    expect(saveCustomPart(sensor(), s)).toEqual({ ok: true });
    expect(saveCustomPart(i2c(), s)).toEqual({ ok: true });
    expect(listCustomParts(s).map((p) => p.name)).toEqual(["Soil probe", "Light meter"]);
    expect(saveCustomPart({ ...sensor(), name: "Soil probe v2" }, s)).toEqual({ ok: true });
    expect(listCustomParts(s).map((p) => p.name)).toEqual(["Soil probe v2", "Light meter"]);
    expect(deleteCustomPart(sensor().id, s)).toEqual({ ok: true });
    expect(listCustomParts(s).map((p) => p.name)).toEqual(["Light meter"]);
    expect(JSON.parse(s.getItem(CUSTOM_PARTS_KEY)!)).toEqual({ v: 1, parts: [i2c()] });
  });

  it("goes through the store the app uses", () => {
    const store = storeFor(new MemoryStorage());
    store.saveCustomPart(motor());
    expect(store.listCustomParts()).toEqual([motor()]);
    store.deleteCustomPart(motor().id);
    expect(store.listCustomParts()).toEqual([]);
  });

  it("reports a full storage instead of throwing, and keeps what it had", () => {
    const s = new MemoryStorage();
    saveCustomPart(sensor(), s);
    s.full = true;
    expect(saveCustomPart(i2c(), s)).toEqual({ ok: false, message: PART_SAVE_FAILED, code: "part-save-failed" });
    expect(deleteCustomPart(sensor().id, s)).toEqual({ ok: false, message: PART_SAVE_FAILED, code: "part-save-failed" });
    expect(listCustomParts(s)).toEqual([sensor()]);
  });

  it("reports a storage that can't be reached at all", () => {
    const blocked = {
      getItem() {
        throw new DOMException("denied", "SecurityError");
      },
      setItem() {
        throw new DOMException("denied", "SecurityError");
      },
    } as unknown as Storage;
    expect(listCustomParts(blocked)).toEqual([]);
    expect(saveCustomPart(sensor(), blocked)).toMatchObject({ ok: false, code: "part-save-failed" });
    expect(deleteCustomPart(sensor().id, blocked)).toMatchObject({ ok: false, code: "part-save-failed" });
  });

  it(`holds at most ${CUSTOM_LIBRARY_MAX} parts, saying so, and still edits one it has`, () => {
    const s = new MemoryStorage();
    for (const p of many(CUSTOM_LIBRARY_MAX)) expect(saveCustomPart(p, s).ok).toBe(true);
    const over = { ...sensor(), id: "custom-00000000-0000-4000-8000-999999999999" };
    expect(saveCustomPart(over, s)).toEqual({ ok: false, message: PART_LIBRARY_FULL, code: "part-library-full", params: { max: String(CUSTOM_LIBRARY_MAX) } });
    expect(saveCustomPart({ ...many(1)[0], name: "Edited" }, s)).toEqual({ ok: true });
  });

  it("recovers a damaged record: keeps the valid parts, backs up the raw text once, and leaves designs alone", () => {
    const s = new MemoryStorage();
    const design = newDesign("Keep me");
    saveDesign(design, s);
    const raw = JSON.stringify({ v: 1, parts: [sensor(), { ...i2c(), pins: "lots" }, { hacked: true }, motor()] });
    s.setItem(CUSTOM_PARTS_KEY, raw);
    expect(listCustomParts(s)).toEqual([sensor(), motor()]);
    expect(saveCustomPart(i2c(), s)).toEqual({ ok: true });
    expect(listCustomParts(s)).toEqual([sensor(), motor(), i2c()]);
    expect(s.getItem(`${CUSTOM_PARTS_KEY}.corrupt`)).toBe(raw);
    expect(listDesigns(s).map((x) => x.name)).toEqual(["Keep me"]);
  });

  it("reads a record that isn't JSON as empty, and saving over it keeps the text", () => {
    const s = new MemoryStorage();
    s.setItem(CUSTOM_PARTS_KEY, "{not json");
    expect(listCustomParts(s)).toEqual([]);
    expect(saveCustomPart(sensor(), s)).toEqual({ ok: true });
    expect(s.getItem(`${CUSTOM_PARTS_KEY}.corrupt`)).toBe("{not json");
    expect(listCustomParts(s)).toEqual([sensor()]);
  });

  it("never lets a stored copy carry a duplicate id", () => {
    const s = new MemoryStorage();
    s.setItem(CUSTOM_PARTS_KEY, JSON.stringify({ v: 1, parts: [sensor(), { ...sensor(), name: "Twin" }] }));
    expect(listCustomParts(s).map((p) => p.name)).toEqual(["Soil probe"]);
  });
});
