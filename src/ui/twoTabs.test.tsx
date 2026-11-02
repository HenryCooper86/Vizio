// I7: two tabs on one design. A tab never overwrites a newer save from
// another tab, and picks up the other tab's save when it has nothing pending.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { addPart, renameDesign } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { designStorageKey, loadDesign, saveDesign } from "../storage/store";
import { SAVE_DEBOUNCE_MS, useDesign } from "./useDesign";

const CONFLICT =
  "This design was changed in another tab. Reload to see the latest — your edits here are kept until you close this tab.";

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
});
