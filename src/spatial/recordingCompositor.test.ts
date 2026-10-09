import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRecordingCompositor,
  fitRecordingFrame,
  wrapCaption,
} from "./recordingCompositor";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("recording frame layout", () => {
  it("letterboxes a resized source inside the initial recording dimensions", () => {
    expect(fitRecordingFrame(400, 400, 800, 450)).toEqual({
      x: 175,
      y: 0,
      width: 450,
      height: 450,
    });
    expect(fitRecordingFrame(1600, 400, 800, 450)).toEqual({
      x: 0,
      y: 125,
      width: 800,
      height: 200,
    });
  });
  it("wraps words and clamps long Unicode captions without broken surrogate pairs", () => {
    const measure = (text: string) => Array.from(text).length;
    expect(wrapCaption("one two three", measure, 7, 3)).toEqual([
      "one two",
      "three",
    ]);
    expect(wrapCaption("😀".repeat(40), measure, 5, 2)).toEqual([
      "😀😀😀😀😀",
      "😀😀😀😀…",
    ]);
    expect(wrapCaption(" \n ", measure, 10, 3)).toEqual([]);
  });
  it("draws changing captions and resized sources into a fixed canvas and stops its pumps", () => {
    vi.useFakeTimers();
    const callbacks = new Map<number, FrameRequestCallback>();
    let id = 0;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      callbacks.set(++id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (key: number) =>
      callbacks.delete(key),
    );
    const context = {
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      fillText: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 10 }),
      save: vi.fn(),
      restore: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    const source = document.createElement("canvas");
    source.width = 800;
    source.height = 450;
    let caption = "First caption";
    const compositor = createRecordingCompositor(
      source,
      () => caption,
      vi.fn(),
    );
    expect(context.fillText).toHaveBeenCalledWith(
      "First caption",
      expect.any(Number),
      expect.any(Number),
    );
    caption = "Next caption";
    source.width = 400;
    source.height = 400;
    const cb = callbacks.get(id)!;
    callbacks.delete(id);
    cb(16);
    expect(compositor.canvas.width).toBe(800);
    expect(compositor.canvas.height).toBe(450);
    expect(context.drawImage).toHaveBeenLastCalledWith(
      source,
      175,
      0,
      450,
      450,
    );
    expect(context.fillText).toHaveBeenLastCalledWith(
      "Next caption",
      expect.any(Number),
      expect.any(Number),
    );
    compositor.dispose();
    expect(callbacks.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("keeps producing frames when RAF is suspended in a hidden tab and cleans up drawing errors", () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const drawImage = vi.fn();
    const context = {
      fillRect: vi.fn(),
      drawImage,
      fillText: vi.fn(),
      measureText: () => ({ width: 1 }),
      save: vi.fn(),
      restore: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    const onError = vi.fn();
    const compositor = createRecordingCompositor(
      document.createElement("canvas"),
      () => "",
      onError,
    );
    vi.advanceTimersByTime(100);
    expect(drawImage.mock.calls.length).toBeGreaterThan(1);
    drawImage.mockImplementation(() => {
      throw Error("context lost");
    });
    vi.advanceTimersByTime(100);
    expect(onError).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    compositor.dispose();
  });
});
