import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import * as T from "three";
import SpatialCanvas from "./SpatialCanvas";
import { createProject, makeComponent } from "../model/projects";
import { useEditor, type Editor } from "../editor/useEditor";
import { modelBounds } from "./explosion";
import { AuthoredModelLibrary } from "./authoredModels";
import type { ComponentItem, Project } from "../model/types";

const rendered = vi.hoisted(() => ({
  scene: null as unknown,
  camera: null as unknown,
}));
vi.mock("three", async (original) => {
  const actual = await original<typeof import("three")>();
  return {
    ...actual,
    WebGLRenderer: class {
      domElement = document.createElement("canvas");
      shadowMap = {};
      setPixelRatio() {}
      setSize() {}
      render(scene: unknown, camera: unknown) {
        rendered.scene = scene;
        rendered.camera = camera;
      }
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

let frame: FrameRequestCallback;
let robot: ComponentItem;
let pod: ComponentItem;
let project: Project;
let editor: Editor | null = null;

function Harness() {
  const current = useEditor(project);
  editor = current;
  return <SpatialCanvas editor={current} onExit={() => {}} />;
}

function mountCanvas() {
  editor = null;
  render(<Harness />);
  // Re-renders rebuild the editor object; read it through the latest render.
  return () => editor!;
}

function canvasElement() {
  const canvas = document.querySelector(".spatial-stage canvas") as HTMLElement;
  expect(canvas).toBeTruthy();
  if (!("mockRestore" in canvas.getBoundingClientRect)) {
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON() {},
    });
  }
  return canvas;
}

function pointer(
  canvas: HTMLElement,
  type: string,
  x: number,
  y: number,
  options: { shift?: boolean } = {},
) {
  const event = new MouseEvent(type, {
    clientX: x,
    clientY: y,
    button: 0,
    bubbles: true,
    shiftKey: options.shift ?? false,
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  act(() => {
    canvas.dispatchEvent(event);
  });
}

function rootOf(itemId: string) {
  const scene = rendered.scene as T.Scene;
  let found: T.Group | undefined;
  scene.traverse((o) => {
    if (
      !found &&
      o instanceof T.Group &&
      o.userData.itemId === itemId &&
      o.parent === scene
    )
      found = o;
  });
  return found!;
}

/** Independent screen rectangle: project every world-space box corner. */
function screenRect(root: T.Object3D) {
  const camera = rendered.camera as T.PerspectiveCamera;
  const box = modelBounds(root);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < 8; i++) {
    const corner = new T.Vector3(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z,
    ).project(camera);
    const x = ((corner.x + 1) / 2) * 800,
      y = ((1 - corner.y) / 2) * 600;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

beforeEach(() => {
  vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
  frame = () => {};
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  HTMLCanvasElement.prototype.setPointerCapture = () => {};
  HTMLCanvasElement.prototype.releasePointerCapture = () => {};
  project = createProject("Box select concept");
  project.vehicle = null;
  robot = makeComponent("humanoid", { x: 0, y: 0 });
  pod = makeComponent("camera", { x: 2400, y: 0 });
  robot.pose3d = {
    x: 0,
    y: 1,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    scale: 1,
  };
  pod.pose3d = {
    x: -24,
    y: 1,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    scale: 1,
  };
  project.items = [robot, pod];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SpatialCanvas box selection wiring", () => {
  it("selects whole assets through the real editor without touching the document", () => {
    const getEditor = mountCanvas();
    const canvas = canvasElement();
    act(() => {
      frame(performance.now());
    });
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    const robotRect = screenRect(rootOf(robot.id)),
      podRect = screenRect(rootOf(pod.id));
    expect(podRect.minX - robotRect.maxX).toBeGreaterThan(40);
    const projectBefore = JSON.stringify(getEditor().project);
    const camera = rendered.camera as T.PerspectiveCamera;
    const cameraBefore = camera.position.toArray();

    // The toolbar toggle exposes a pressed state for the new mode.
    const toggle = screen.getByRole("button", {
      name: "Box select whole assets",
    });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");

    pointer(canvas, "pointerdown", robotRect.minX - 12, robotRect.minY - 12);
    pointer(canvas, "pointermove", robotRect.maxX + 12, robotRect.maxY + 12);
    act(() => {
      frame(performance.now());
    });
    expect(
      (document.querySelector(".spatial-marquee") as HTMLElement).hidden,
    ).toBe(false);
    pointer(canvas, "pointerup", robotRect.maxX + 12, robotRect.maxY + 12);

    expect(getEditor().selectedIds).toEqual([robot.id]);
    expect(getEditor().partSelection).toBeNull();
    expect(getEditor().isGesturing).toBe(false);
    expect(JSON.stringify(getEditor().project)).toBe(projectBefore);
    expect(camera.position.toArray()).toEqual(cameraBefore);
    expect(
      (document.querySelector(".spatial-marquee") as HTMLElement).hidden,
    ).toBe(true);

    // Shift+drag unions through the same editor path, even outside the mode.
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    pointer(canvas, "pointerdown", podRect.minX - 8, podRect.minY - 8, {
      shift: true,
    });
    pointer(canvas, "pointermove", podRect.maxX + 8, podRect.maxY + 8, {
      shift: true,
    });
    pointer(canvas, "pointerup", podRect.maxX + 8, podRect.maxY + 8, {
      shift: true,
    });
    expect(getEditor().selectedIds).toEqual([robot.id, pod.id]);
    expect(JSON.stringify(getEditor().project)).toBe(projectBefore);
  });

  it("keeps the previous selection when the rectangle is cancelled", () => {
    const getEditor = mountCanvas();
    const canvas = canvasElement();
    act(() => {
      frame(performance.now());
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Box select whole assets" }),
    );
    act(() => {
      getEditor().setSelection(robot.id);
    });
    const robotRect = screenRect(rootOf(robot.id));
    pointer(canvas, "pointerdown", robotRect.minX - 12, robotRect.minY - 12);
    pointer(canvas, "pointermove", robotRect.maxX + 12, robotRect.maxY + 12);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    pointer(canvas, "pointerup", robotRect.maxX + 12, robotRect.maxY + 12);
    expect(getEditor().selectedIds).toEqual([robot.id]);
    expect(getEditor().isGesturing).toBe(false);
    expect(
      (document.querySelector(".spatial-marquee") as HTMLElement).hidden,
    ).toBe(true);
  });
});
