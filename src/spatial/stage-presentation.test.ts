import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PresentationView } from "../model/types";
import { createStage } from "./stage";
import { createProject } from "../model/projects";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { AuthoredModelLibrary } from "./authoredModels";

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  return {
    ...actual,
    WebGLRenderer: class {
      domElement = document.createElement("canvas");
      shadowMap = {};
      setPixelRatio() {}
      setSize(w: number, h: number) {
        this.domElement.width = w;
        this.domElement.height = h;
      }
      render() {}
      dispose() {}
    },
    PMREMGenerator: class {
      fromScene() {
        return { texture: new actual.Texture(), dispose() {} };
      }
      dispose() {}
    },
  };
});

const destination: PresentationView = {
  camera: { position: [9, 5, 7], target: [1, 1, 1] },
  explosion: { amount: 0.7, mode: "assembly" },
  grid: false,
  orbit: false,
};
let callbacks: Map<number, FrameRequestCallback>;
let frameId: number;
let stage: ReturnType<typeof createStage>;
let resize: () => void;
let host: HTMLDivElement;
let cancelEdit = vi.fn<() => void>();
function tick(time: number) {
  vi.mocked(performance.now).mockReturnValue(time);
  const current = [...callbacks.values()];
  callbacks.clear();
  current.forEach((callback) => callback(time));
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(performance, "now").mockReturnValue(0);
  callbacks = new Map();
  frameId = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callbacks.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => callbacks.delete(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: () => void) {
        resize = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  host = document.createElement("div");
  Object.defineProperties(host, {
    clientWidth: { configurable: true, value: 800 },
    clientHeight: { configurable: true, value: 600 },
  });
  document.body.append(host);
  vi.stubGlobal("PointerEvent", MouseEvent);
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
  HTMLCanvasElement.prototype.releasePointerCapture = vi.fn();
  cancelEdit = vi.fn();
  stage = createStage(host, {
    beforePointer: vi.fn(),
    select: vi.fn(),
    selectItems: vi.fn(),
    begin: vi.fn(() => true),
    preview: vi.fn(),
    commit: vi.fn(),
    cancel: cancelEdit,
    failure: vi.fn(),
  });
  });
afterEach(() => {
  stage.dispose();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("stage saved presentation views", () => {
  it("detaches the selected gizmo throughout presentation playback, independently of recording", () => {
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
    const attach = vi.spyOn(TransformControls.prototype, "attach");
    const project = createProject();
    project.vehicle!.locked = false;
    stage.update(project, [project.vehicle!.id]);
    const controls = attach.mock.contexts[0] as TransformControls;
    expect(controls.object).toBeDefined();
    const object = controls.object;
    stage.setPresenting(true);
    expect(controls.object).toBeUndefined();
    stage.update(project, [project.vehicle!.id]);
    stage.applyPresentationView(
      { ...destination, explosion: { amount: 0, mode: "materials" } },
      0,
    );
    stage.setRecording(true);
    stage.setRecording(false);
    expect(controls.object).toBeUndefined();
    stage.setPresenting(false);
    expect(controls.object).toBe(object);
    expect(project.vehicle!.locked).toBe(false);
  });
  it("cancels an active gizmo drag when a presentation starts", () => {
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
    const attach = vi.spyOn(TransformControls.prototype, "attach");
    const project = createProject();
    project.vehicle!.locked = false;
    stage.update(project, [project.vehicle!.id]);
    const controls = attach.mock.contexts[0] as TransformControls;
    controls.dispatchEvent({ type: "mouseDown", mode: "translate" });
    stage.setPresenting(true);
    expect(cancelEdit).toHaveBeenCalledOnce();
    expect(controls.object).toBeUndefined();
  });
  it("keeps a manual grid toggle when it interrupts an active scene transition", () => {
    stage.applyPresentationView({ ...destination, grid: true });
    tick(200);
    stage.setGrid(false);
    tick(800);
    expect(stage.capturePresentationView().grid).toBe(false);
  });
  it("applies immediately and preserves saved camera coordinates across viewport resizing", () => {
    stage.applyPresentationView(destination, 0);
    expect(stage.capturePresentationView()).toEqual(destination);
    Object.defineProperty(host, "clientWidth", { value: 1200 });
    resize();
    expect(stage.capturePresentationView()).toEqual(destination);
    const captured = stage.capturePresentationView();
    captured.camera.position[0] = 1000;
    expect(stage.capturePresentationView()).toEqual(destination);
  });
  it("finishes smoothly and cancels pending moves on pointer navigation", () => {
    stage.applyPresentationView(destination);
    tick(350);
    const middle = stage.capturePresentationView();
    expect(middle.camera.position).not.toEqual(destination.camera.position);
    stage
      .getCanvas()
      .dispatchEvent(
        new MouseEvent("pointerdown", { clientX: 10, clientY: 10 }),
      );
    tick(800);
    const canceled = stage.capturePresentationView();
    canceled.camera.position.forEach((value, index) =>
      expect(value).toBeCloseTo(middle.camera.position[index]),
    );
    expect(canceled.explosion).toEqual(middle.explosion);
    stage.applyPresentationView(destination);
    tick(1500);
    expect(stage.capturePresentationView()).toEqual(destination);
  });
  it("keeps a selected transition when recording starts and stops all work on disposal", () => {
    stage.applyPresentationView(destination);
    stage.setRecording(true);
    tick(700);
    expect(stage.capturePresentationView()).toEqual(destination);
    stage.dispose();
    expect(callbacks.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("continues a recording transition after the tab loses focus and RAF stops", () => {
    stage.applyPresentationView(destination);
    stage.setRecording(true);
    window.dispatchEvent(new Event("blur"));
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    vi.mocked(performance.now).mockReturnValue(800);
    vi.advanceTimersByTime(40);
    expect(stage.capturePresentationView()).toEqual(destination);
  });
  it("applying a zero-duration snapshot freezes an in-progress move", () => {
    stage.applyPresentationView(destination);
    tick(200);
    const snapshot = stage.capturePresentationView();
    stage.applyPresentationView(snapshot, 0);
    tick(1000);
    const actual = stage.capturePresentationView();
    actual.camera.position.forEach((value, index) =>
      expect(value).toBeCloseTo(snapshot.camera.position[index]),
    );
    expect(actual.explosion).toEqual(snapshot.explosion);
  });
});
