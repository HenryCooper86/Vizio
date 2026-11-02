// I7: two tabs on one design. A tab never overwrites a newer save from
// another tab, and picks up the other tab's save when it has nothing pending.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { addPart, renameDesign } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { deleteDesign, designStorageKey, listDesigns, loadDesign, saveDesign } from "../storage/store";
import { SAVE_DEBOUNCE_MS, useDesign } from "./useDesign";

const CONFLICT = "This design was changed in another tab. Your edits here are kept until you close this tab.";
const DELETED = "This design was deleted in another tab.";

const later = () => act(() => vi.advanceTimersByTime(SAVE_DEBOUNCE_MS * 3));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

function twoTabs() {
  const stored = obstacleCar();
  saveDesign(stored);
  const first = loadDesign(stored.id)!;
  const a = renderHook(() => useDesign(loadDesign(stored.id)!));
  const b = renderHook(() => useDesign(loadDesign(stored.id)!));
  return { a, b, id: stored.id, first };
}

/** What the browser does in the other tabs after a save. */
function storageEvent(id: string) {
  act(() => {
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: designStorageKey(id),
        newValue: localStorage.getItem(designStorageKey(id)),
      }),
    );
  });
}

describe("two tabs on one design", () => {
  it("doesn't overwrite a newer save from another tab", () => {
    const { a, b, id } = twoTabs();
    act(() => b.result.current.apply(renameDesign(b.result.current.design, "From B")));
    later();
    expect(loadDesign(id)!.name).toBe("From B");

    act(() => a.result.current.apply(renameDesign(a.result.current.design, "From A")));
    later();
    expect(loadDesign(id)!.name).toBe("From B");
    expect(a.result.current.saveState).toBe("error");
    expect(a.result.current.saveMessage).toBe(CONFLICT);
    // A's edits are kept in memory.
    expect(a.result.current.design.name).toBe("From A");
  });

  it("loads the other tab's save when this tab has nothing pending", () => {
    const { a, b, id } = twoTabs();
    act(() => b.result.current.apply(renameDesign(b.result.current.design, "From B")));
    later();
    storageEvent(id);
    expect(a.result.current.design.name).toBe("From B");
    expect(a.result.current.history.past).toHaveLength(0);
    expect(a.result.current.saveState).toBe("saved");
    // And A can carry on editing and saving.
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "Then A")));
    later();
    expect(a.result.current.saveState).toBe("saved");
    expect(loadDesign(id)!.name).toBe("Then A");
  });

  it("keeps pending edits when another tab saves", () => {
    const { a, b, id } = twoTabs();
    act(() => b.result.current.apply(renameDesign(b.result.current.design, "From B")));
    later();
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "From A")));
    storageEvent(id);
    expect(a.result.current.design.name).toBe("From A");
    later();
    expect(a.result.current.saveMessage).toBe(CONFLICT);
    expect(loadDesign(id)!.name).toBe("From B");
  });

  it("ignores storage events for other keys", () => {
    const { a } = twoTabs();
    const other = newDesign("Other");
    saveDesign(other);
    storageEvent(other.id);
    expect(a.result.current.design.name).toBe("Obstacle-avoiding car");
  });

  it("a design saved by the app right after opening isn't a conflict", () => {
    // First visit: the example is shown, then stored by the app.
    const car = obstacleCar();
    const a = renderHook(() => useDesign(car));
    act(() => vi.advanceTimersByTime(5));
    saveDesign(car);
    act(() => a.result.current.rebase());
    act(() => a.result.current.apply(addPart(a.result.current.design, "sg90", { x: 0, y: 0 }).design));
    later();
    expect(a.result.current.saveState).toBe("saved");
    expect(loadDesign(car.id)!.parts).toHaveLength(car.parts.length + 1);
  });

  it("a design stored just before load isn't a conflict", () => {
    const a = renderHook(() => useDesign(newDesign("Start")));
    const copy: Design = { ...obstacleCar(), name: "Copy" };
    act(() => vi.advanceTimersByTime(5));
    saveDesign(copy);
    act(() => a.result.current.load(copy));
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "Copy 2")));
    later();
    expect(a.result.current.saveState).toBe("saved");
    expect(loadDesign(copy.id)!.name).toBe("Copy 2");
  });

  it("keeps edits and history after a conflict when the other tab saves again (review probe)", () => {
    const { a, b, id } = twoTabs();
    // A has a pending rename.
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "From A")));
    // B saves first.
    act(() => vi.advanceTimersByTime(10));
    act(() => b.result.current.apply(renameDesign(b.result.current.design, "From B")));
    act(() => b.result.current.flush());
    // A's save hits the conflict.
    later();
    expect(a.result.current.saveState).toBe("error");
    expect(a.result.current.design.name).toBe("From A");
    expect(loadDesign(id)!.name).toBe("From B");
    // B saves again and the storage event fires.
    act(() => b.result.current.apply(renameDesign(b.result.current.design, "From B2")));
    later();
    expect(loadDesign(id)!.name).toBe("From B2");
    storageEvent(id);
    // A keeps its edits, its undo history and the conflict status.
    expect(a.result.current.design.name).toBe("From A");
    expect(a.result.current.history.past).toHaveLength(1);
    expect(a.result.current.saveState).toBe("error");
    expect(a.result.current.saveMessage).toBe(CONFLICT);
    expect(a.result.current.conflict).toBe("changed");
    // Later edits and a page hide still never overwrite the newer save.
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "From A again")));
    later();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(loadDesign(id)!.name).toBe("From B2");
    expect(a.result.current.saveMessage).toBe(CONFLICT);
    expect(a.result.current.history.past).toHaveLength(2);
  });

  it("goes into conflict as soon as another tab saves over pending edits", () => {
    const { a, b, id } = twoTabs();
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "From A")));
    act(() => vi.advanceTimersByTime(10));
    act(() => b.result.current.apply(renameDesign(b.result.current.design, "From B")));
    act(() => b.result.current.flush());
    storageEvent(id);
    expect(a.result.current.conflict).toBe("changed");
    expect(a.result.current.saveMessage).toBe(CONFLICT);
    expect(a.result.current.design.name).toBe("From A");
  });

  it("a design deleted in another tab isn't brought back by this tab's next save", () => {
    const { a, id } = twoTabs();
    deleteDesign(id);
    deletedEvent(id);
    expect(a.result.current.conflict).toBe("deleted");
    expect(a.result.current.saveState).toBe("error");
    expect(a.result.current.saveMessage).toBe(DELETED);
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "Still here")));
    later();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(loadDesign(id)).toBeNull();
    expect(listDesigns().map((x) => x.id)).not.toContain(id);
    expect(a.result.current.design.name).toBe("Still here");
    expect(a.result.current.saveMessage).toBe(DELETED);
  });

  it("a delete in another tab with edits pending doesn't bring the design back", () => {
    const { a, id } = twoTabs();
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "Pending")));
    deleteDesign(id);
    deletedEvent(id);
    later();
    expect(loadDesign(id)).toBeNull();
    expect(a.result.current.design.name).toBe("Pending");
    expect(a.result.current.saveMessage).toBe(DELETED);
  });

  it("loading a design leaves the conflict behind", () => {
    const { a, b, id } = twoTabs();
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "From A")));
    act(() => vi.advanceTimersByTime(10));
    act(() => b.result.current.apply(renameDesign(b.result.current.design, "From B")));
    act(() => b.result.current.flush());
    later();
    expect(a.result.current.conflict).toBe("changed");
    act(() => a.result.current.load(loadDesign(id)!, { discardPending: true }));
    expect(a.result.current.conflict).toBeNull();
    expect(a.result.current.saveState).toBe("saved");
    act(() => a.result.current.apply(renameDesign(a.result.current.design, "Then A")));
    later();
    expect(loadDesign(id)!.name).toBe("Then A");
  });
});

/** What the browser does in the other tabs after a delete. */
function deletedEvent(id: string) {
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: designStorageKey(id), newValue: null }));
  });
}
