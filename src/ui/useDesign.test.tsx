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
