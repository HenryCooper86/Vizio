import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { movePart, renameDesign } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import type { SaveResult } from "../storage/store";
import { SAVE_DEBOUNCE_MS, useDesign } from "./useDesign";

const okStore = () => ({ saveDesign: vi.fn((_d: Design): SaveResult => ({ ok: true })) });

function setup(initial: Design = obstacleCar()) {
  const store = okStore();
  const r = renderHook(() => useDesign(initial, { store }));
  return { ...r, store, initial };
}

const later = () => act(() => vi.advanceTimersByTime(SAVE_DEBOUNCE_MS * 3));
const moved = (d: Design, dx: number) => movePart(d, d.parts[0].id, { x: d.parts[0].x + dx, y: d.parts[0].y });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("flushing the pending save", () => {
  it("saves right away on pagehide", () => {
    const { result, store } = setup();
    const next = renameDesign(result.current.design, "Renamed");
    act(() => result.current.apply(next));
    expect(store.saveDesign).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(store.saveDesign.mock.lastCall![0]).toBe(next);
    later();
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe("saved");
  });

  it("does nothing on pagehide when nothing is pending", () => {
    const { store } = setup();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(store.saveDesign).not.toHaveBeenCalled();
  });

  it("saves right away on unmount", () => {
    const { result, store, unmount } = setup();
    const next = renameDesign(result.current.design, "Renamed");
    act(() => result.current.apply(next));
    unmount();
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(store.saveDesign.mock.lastCall![0]).toBe(next);
    later();
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
  });

  it("saves the previous design before loading another", () => {
    const { result, store } = setup();
    const next = renameDesign(result.current.design, "Renamed");
    act(() => result.current.apply(next));
    const other = newDesign("Other");
    act(() => result.current.load(other));
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(store.saveDesign.mock.lastCall![0]).toBe(next);
    later();
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(result.current.design).toBe(other);
  });
});

describe("saving around a drag", () => {
  it("preview cancels the pending save and commit reschedules it", () => {
    const { result, store } = setup();
    const renamed = renameDesign(result.current.design, "Renamed");
    act(() => result.current.apply(renamed));
    act(() => result.current.preview(moved(renamed, 10)));
    later();
    expect(store.saveDesign).not.toHaveBeenCalled(); // no save of a half-finished drag
    const final = moved(renamed, 30);
    act(() => result.current.preview(final));
    act(() => result.current.commit());
    expect(store.saveDesign).not.toHaveBeenCalled();
    later();
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(store.saveDesign.mock.lastCall![0]).toBe(final);
  });

  it("a cancelled drag still saves the change made before it", () => {
    const { result, store } = setup();
    const renamed = renameDesign(result.current.design, "Renamed");
    act(() => result.current.apply(renamed));
    act(() => result.current.preview(moved(renamed, 10)));
    act(() => result.current.preview(renamed)); // Escape: back to the start
    act(() => result.current.commit());
    expect(result.current.history.past).toHaveLength(1); // only the rename
    later();
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(store.saveDesign.mock.lastCall![0]).toBe(renamed);
  });

  it("a cancelled drag with nothing else pending doesn't save", () => {
    const { result, store, initial } = setup();
    act(() => result.current.preview(moved(initial, 10)));
    act(() => result.current.preview(initial));
    act(() => result.current.commit());
    later();
    expect(store.saveDesign).not.toHaveBeenCalled();
    expect(result.current.history.past).toHaveLength(0);
  });
});

describe("history changes during a drag", () => {
  it("undo drops the drag, so a later commit records nothing stale", () => {
    const { result, initial } = setup();
    const renamed = renameDesign(initial, "Renamed");
    act(() => result.current.apply(renamed));
    act(() => result.current.preview(moved(renamed, 10)));
    act(() => result.current.undo());
    expect(result.current.design).toBe(initial);
    expect(result.current.history.future).toEqual([renamed]); // not the half-dragged state
    act(() => result.current.commit());
    expect(result.current.design).toBe(initial);
    expect(result.current.history.past).toHaveLength(0);
    expect(result.current.history.future).toEqual([renamed]);
  });

  it("undo with no history still ends the drag at its start", () => {
    const { result, initial } = setup();
    act(() => result.current.preview(moved(initial, 10)));
    act(() => result.current.undo());
    expect(result.current.design).toBe(initial);
    act(() => result.current.commit());
    expect(result.current.history.past).toHaveLength(0);
  });

  it("redo drops the drag", () => {
    const { result, initial } = setup();
    const renamed = renameDesign(initial, "Renamed");
    act(() => result.current.apply(renamed));
    act(() => result.current.undo());
    act(() => result.current.preview(moved(initial, 10)));
    act(() => result.current.redo());
    expect(result.current.design).toBe(renamed);
    expect(result.current.history.past).toEqual([initial]);
    act(() => result.current.commit());
    expect(result.current.design).toBe(renamed);
    expect(result.current.history.past).toEqual([initial]);
  });

  it("load drops the drag", () => {
    const { result, initial } = setup();
    act(() => result.current.preview(moved(initial, 10)));
    const other = newDesign("Other");
    act(() => result.current.load(other));
    act(() => result.current.commit());
    expect(result.current.design).toBe(other);
    expect(result.current.history.past).toHaveLength(0);
  });
});

describe("opening another design while saving fails (A60)", () => {
  const failing = () => ({
    saveDesign: vi.fn((_d: Design): SaveResult => ({ ok: false, message: "Couldn't save on this device." })),
  });

  it("refuses, keeps the edits and keeps the save error shown", () => {
    const store = failing();
    const { result } = renderHook(() => useDesign(obstacleCar(), { store }));
    const edited = renameDesign(result.current.design, "Edited");
    act(() => result.current.apply(edited));
    let r: ReturnType<typeof result.current.load> | undefined;
    act(() => {
      r = result.current.load(newDesign("Other"));
    });
    expect(r).toEqual({ ok: false, reason: "unsaved" });
    expect(result.current.design).toBe(edited);
    expect(result.current.history.past).toHaveLength(1);
    expect(result.current.saveState).toBe("error");
    expect(result.current.saveMessage).toBe("Couldn't save on this device.");
  });

  it("opens once a save gets through", () => {
    const store = failing();
    const { result } = renderHook(() => useDesign(obstacleCar(), { store }));
    act(() => result.current.apply(renameDesign(result.current.design, "Edited")));
    store.saveDesign.mockImplementation(() => ({ ok: true }));
    const other = newDesign("Other");
    let r: ReturnType<typeof result.current.load> | undefined;
    act(() => {
      r = result.current.load(other);
    });
    expect(r).toEqual({ ok: true });
    expect(result.current.design).toBe(other);
  });

  it("still opens when the pending edits are being dropped on purpose", () => {
    const store = failing();
    const { result } = renderHook(() => useDesign(obstacleCar(), { store }));
    act(() => result.current.apply(renameDesign(result.current.design, "Edited")));
    const other = newDesign("Other");
    act(() => {
      result.current.load(other, { discardPending: true });
    });
    expect(result.current.design).toBe(other);
  });
});

describe("the save status during a drag (A61)", () => {
  it("shows the settled status while a drag holds the save, and Saving… again on release", () => {
    const { result, initial } = setup();
    const renamed = renameDesign(initial, "Renamed");
    act(() => result.current.apply(renamed));
    expect(result.current.saveState).toBe("saving");
    act(() => result.current.preview(moved(renamed, 10)));
    expect(result.current.saveState).toBe("saved");
    act(() => result.current.commit());
    expect(result.current.saveState).toBe("saving");
    later();
    expect(result.current.saveState).toBe("saved");
  });

  it("keeps showing a failed save during the drag", () => {
    const store = { saveDesign: vi.fn((_d: Design): SaveResult => ({ ok: false, message: "Nope." })) };
    const { result } = renderHook(() => useDesign(obstacleCar(), { store }));
    act(() => result.current.apply(renameDesign(result.current.design, "Renamed")));
    later();
    expect(result.current.saveState).toBe("error");
    act(() => result.current.apply(renameDesign(result.current.design, "Again")));
    act(() => result.current.preview(moved(result.current.design, 10)));
    expect(result.current.saveState).toBe("error");
    expect(result.current.saveMessage).toBe("Nope.");
  });
});

describe("flushing when the page is hidden (A64)", () => {
  function hide() {
    const was = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    if (was) Object.defineProperty(document, "visibilityState", was);
    else delete (document as { visibilityState?: string }).visibilityState;
  }

  it("saves right away when the page goes hidden", () => {
    const { result, store } = setup();
    const next = renameDesign(result.current.design, "Renamed");
    act(() => result.current.apply(next));
    hide();
    expect(store.saveDesign).toHaveBeenCalledTimes(1);
    expect(store.saveDesign.mock.lastCall![0]).toBe(next);
    expect(result.current.saveState).toBe("saved");
  });

  it("doesn't save when the page becomes visible", () => {
    const { result, store } = setup();
    act(() => result.current.apply(renameDesign(result.current.design, "Renamed")));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(store.saveDesign).not.toHaveBeenCalled();
  });
});

describe("a conflict found by the open's own save (fix round 1)", () => {
  it("refuses with reason conflict, keeps the edits and enters the conflict", () => {
    let stored = "2026-01-01T00:00:00.000Z";
    const store = { ...okStore(), updatedAtOf: vi.fn(() => stored) };
    const { result } = renderHook(() => useDesign(obstacleCar(), { store }));
    const edited = renameDesign(result.current.design, "Edited");
    act(() => result.current.apply(edited));
    stored = "2026-01-02T00:00:00.000Z"; // another tab saved; its storage event hasn't come
    let r: ReturnType<typeof result.current.load> | undefined;
    act(() => {
      r = result.current.load(newDesign("Other"));
    });
    expect(r).toEqual({ ok: false, reason: "conflict" });
    expect(result.current.design).toBe(edited);
    expect(result.current.conflict).toBe("changed");
    expect(store.saveDesign).not.toHaveBeenCalled();
    // A conflict from before the call: the app has kept a copy, so the open goes ahead.
    const other = newDesign("Other");
    act(() => {
      r = result.current.load(other);
    });
    expect(r).toEqual({ ok: true });
    expect(result.current.design).toBe(other);
  });
});
