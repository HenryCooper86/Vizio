import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { createStage, type StageCallbacks } from "./stage";
import { createProject, makeComponent, makeNote } from "../model/projects";
import { modelBounds } from "./explosion";
import { AuthoredModelLibrary } from "./authoredModels";
import { TransformControls } from "three/addons/controls/TransformControls.js";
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
let resize: () => void;
let host: HTMLDivElement;
let canvas: HTMLCanvasElement;
let robot: ComponentItem;
let pod: ComponentItem;
let project: Project;
const mounted: { dispose(): void; host: HTMLDivElement }[] = [];

function mountStage(overrides: Partial<StageCallbacks> = {}) {
  vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
  host = document.createElement("div");
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 },
  });
  document.body.append(host);
  const callbacks = {
    beforePointer: vi.fn(),
    select: vi.fn(),
    selectPart: vi.fn(),
    selectItems: vi.fn(),
    begin: vi.fn(() => true),
    preview: vi.fn(),
    commit: vi.fn(),
    cancel: vi.fn(),
    failure: vi.fn(),
  };
  const stage = createStage(host, { ...callbacks, ...overrides });
  mounted.push({ dispose: () => stage.dispose(), host });
  canvas = host.querySelector("canvas")!;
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
  return { stage, callbacks };
}

function pointer(
  type: string,
  x: number,
  y: number,
  options: { pointerId?: number; shift?: boolean; button?: number } = {},
) {
  const event = new MouseEvent(type, {
    clientX: x,
    clientY: y,
    button: options.button ?? 0,
    bubbles: true,
    shiftKey: options.shift ?? false,
  });
  Object.defineProperty(event, "pointerId", { value: options.pointerId ?? 1 });
  canvas.dispatchEvent(event);
}

function marqueeElement() {
  return host.querySelector(".spatial-marquee") as HTMLDivElement;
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

function partPoint(partId: string) {
  const scene = rendered.scene as T.Scene,
    camera = rendered.camera as T.PerspectiveCamera;
  let part: T.Object3D | undefined;
  scene.traverse((o) => {
    if (!part && o.userData.robotPartId === partId && o.type === "Group")
      part = o;
  });
  expect(part).toBeDefined();
  const center = new T.Box3().setFromObject(part!).getCenter(new T.Vector3());
  const projected = center.project(camera);
  return { x: ((projected.x + 1) / 2) * 800, y: ((1 - projected.y) / 2) * 600 };
}

beforeEach(() => {
  frame = () => {};
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  HTMLCanvasElement.prototype.setPointerCapture = () => {};
  HTMLCanvasElement.prototype.releasePointerCapture = () => {};
  project = createProject();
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
  for (const current of mounted.splice(0)) {
    current.dispose();
    current.host.remove();
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("3D rectangle selection", () => {
  it("selects whole assets from a rectangle without moving camera or scene", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const camera = rendered.camera as T.PerspectiveCamera;
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const robotRect = screenRect(rootOf(robot.id)),
      podRect = screenRect(rootOf(pod.id));
    expect(podRect.minX - robotRect.maxX).toBeGreaterThan(40);
    const cameraBefore = [
      camera.position.toArray(),
      camera.quaternion.toArray(),
    ];
    const robotRoot = rootOf(robot.id);
    const poseBefore = robotRoot.matrixWorld.toArray();
    const projectBefore = JSON.stringify(project);

    pointer("pointerdown", robotRect.minX - 12, robotRect.minY - 12);
    pointer("pointermove", robotRect.maxX + 12, robotRect.maxY + 12);
    frame(performance.now());
    expect(marqueeElement().hidden).toBe(false);
    pointer("pointerup", robotRect.maxX + 12, robotRect.maxY + 12);

    expect(callbacks.selectItems).toHaveBeenCalledTimes(1);
    expect(callbacks.selectItems).toHaveBeenCalledWith([robot.id], false);
    expect(callbacks.select).not.toHaveBeenCalled();
    expect(callbacks.selectPart).not.toHaveBeenCalled();
    expect(callbacks.preview).not.toHaveBeenCalled();
    expect(callbacks.commit).not.toHaveBeenCalled();
    // Ownership is released before the selection lands.
    expect(callbacks.cancel.mock.invocationCallOrder[0]).toBeLessThan(
      callbacks.selectItems.mock.invocationCallOrder[0],
    );
    expect(marqueeElement().hidden).toBe(true);
    frame(performance.now());
    frame(performance.now());
    expect(camera.position.toArray()).toEqual(cameraBefore[0]);
    expect(camera.quaternion.toArray()).toEqual(cameraBefore[1]);
    expect(robotRoot.matrixWorld.toArray()).toEqual(poseBefore);
    expect(JSON.stringify(project)).toBe(projectBefore);
  });

  it("supports both drag directions and the additive Shift shortcut outside the mode", () => {
    const { stage, callbacks } = mountStage();
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    const podRect = screenRect(rootOf(pod.id));
    const insidePod = {
      x: podRect.minX - 8,
      y: podRect.minY - 8,
      width: podRect.maxX - podRect.minX + 16,
      height: podRect.maxY - podRect.minY + 16,
    };
    // Up-left drag (reversed direction) still selects, additively with Shift.
    pointer("pointerdown", insidePod.x + insidePod.width, insidePod.y, {
      shift: true,
    });
    pointer("pointermove", insidePod.x, insidePod.y + insidePod.height, {
      shift: true,
    });
    pointer("pointerup", insidePod.x, insidePod.y + insidePod.height, {
      shift: true,
    });
    expect(callbacks.selectItems).toHaveBeenCalledWith([pod.id], true);
    // Inside the mode the same gesture without Shift replaces, never unions.
    stage.setBoxSelectMode(true);
    pointer("pointerdown", insidePod.x + insidePod.width, insidePod.y);
    pointer("pointermove", insidePod.x, insidePod.y + insidePod.height);
    pointer("pointerup", insidePod.x, insidePod.y + insidePod.height);
    expect(callbacks.selectItems).toHaveBeenLastCalledWith([pod.id], false);
    stage.setBoxSelectMode(false);
    // A plain drag without Shift outside the mode orbits, never marquees.
    callbacks.selectItems.mockClear();
    pointer("pointerdown", 100, 100);
    pointer("pointermove", 300, 260);
    pointer("pointerup", 300, 260);
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    expect(marqueeElement().hidden).toBe(true);
  });

  it("picks whole roots on box-mode clicks while orbit mode keeps parts", () => {
    const { stage, callbacks } = mountStage();
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    const head = partPoint("head");
    // Orbit mode: the same click still picks the body part.
    pointer("pointerdown", head.x, head.y);
    pointer("pointerup", head.x, head.y);
    expect(callbacks.selectPart).toHaveBeenCalledWith({
      itemId: robot.id,
      partId: "head",
    });
    expect(callbacks.select).not.toHaveBeenCalled();
    stage.setBoxSelectMode(true);
    callbacks.selectPart.mockClear();
    // A sub-threshold wiggle stays a click, not a rectangle.
    pointer("pointerdown", head.x, head.y);
    pointer("pointermove", head.x + 3, head.y + 1);
    pointer("pointermove", head.x, head.y);
    pointer("pointerup", head.x, head.y);
    expect(callbacks.select).toHaveBeenCalledWith(robot.id);
    expect(callbacks.selectPart).not.toHaveBeenCalled();
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    // Blank clicks keep clearing the selection.
    pointer("pointerdown", 10, 580);
    pointer("pointerup", 10, 580);
    expect(callbacks.select).toHaveBeenLastCalledWith(null);
  });

  it("cancels on Escape, pointercancel, lost capture, blur and resize without selecting", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const robotRect = screenRect(rootOf(robot.id));
    const drag = () => {
      pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10);
      pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10);
    };
    const expectCancelled = () => {
      expect(callbacks.selectItems).not.toHaveBeenCalled();
      expect(marqueeElement().hidden).toBe(true);
      expect(callbacks.cancel).toHaveBeenCalled();
    };
    drag();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expectCancelled();
    drag();
    pointer("pointercancel", 0, 0);
    expectCancelled();
    drag();
    pointer("lostpointercapture", 0, 0);
    expectCancelled();
    drag();
    window.dispatchEvent(new Event("blur"));
    expectCancelled();
    drag();
    resize();
    expectCancelled();
    // Surviving cancellation, a later rectangle still selects normally.
    drag();
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10);
    expect(callbacks.selectItems).toHaveBeenCalledWith([robot.id], false);
  });

  it("only the owning pointer may move or finish the gesture", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const robotRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10, {
      pointerId: 1,
    });
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 1,
    });
    const size = marqueeElement().style.width;
    // A second touch neither moves nor finishes the rectangle.
    pointer("pointermove", 400, 500, { pointerId: 7 });
    expect(marqueeElement().style.width).toBe(size);
    pointer("pointerup", 400, 500, { pointerId: 7 });
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    expect(marqueeElement().hidden).toBe(false);
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 1,
    });
    expect(callbacks.selectItems).toHaveBeenCalledWith([robot.id], false);
  });

  it("never starts rectangles during simulation, explosion or presentation", () => {
    const { stage, callbacks } = mountStage();
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const robotRect = screenRect(rootOf(robot.id));
    const blockedDrag = () => {
      pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10);
      pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10);
      pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10);
    };
    stage.setSimulationActive(true);
    stage.setBoxSelectMode(true);
    blockedDrag();
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    expect(marqueeElement().hidden).toBe(true);
    stage.setSimulationActive(false);
    stage.setExplosion(0.8);
    blockedDrag();
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    stage.setExplosion(0);
    stage.setPresenting(true);
    blockedDrag();
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    // Blocked drags fall through to orbit and rotate the camera, so a fresh
    // stage proves the same gesture selects again once every mode released.
    const second = mountStage();
    second.stage.setBoxSelectMode(true);
    second.stage.update(project, []);
    second.stage.fit("front");
    frame(performance.now());
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    const freshRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", freshRect.minX - 10, freshRect.minY - 10);
    pointer("pointermove", freshRect.maxX + 10, freshRect.maxY + 10);
    pointer("pointerup", freshRect.maxX + 10, freshRect.maxY + 10);
    expect(second.callbacks.selectItems).toHaveBeenCalledWith(
      [robot.id],
      false,
    );
  });

  it("blocks marquee starts while a joint gesture owns the pointer", () => {
    const joint = {
      begin: vi.fn(() => true),
      preview: vi.fn(),
      commit: vi.fn(),
      cancel: vi.fn(),
    };
    const { stage, callbacks } = mountStage({ joint });
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const scene = rendered.scene as T.Scene,
      camera = rendered.camera as T.PerspectiveCamera;
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    stage.update(
      project,
      [robot.id],
      { itemId: robot.id, partId: "left-upper-arm" },
      "left-shoulder.roll",
    );
    frame(performance.now());
    const handle = scene.getObjectByName("robot-joint-handle")!;
    expect(handle.visible).toBe(true);
    const knob = handle.children.find(
      (child) => (child as T.Mesh).geometry instanceof T.SphereGeometry,
    )!;
    const projected = knob.getWorldPosition(new T.Vector3()).project(camera);
    const knobX = ((projected.x + 1) / 2) * 800,
      knobY = ((1 - projected.y) / 2) * 600;
    // First finger starts a joint drag (box mode is off, no Shift).
    pointer("pointerdown", knobX, knobY, { pointerId: 5 });
    expect(joint.begin).toHaveBeenCalledWith(robot.id, "left-shoulder.roll");
    // A second finger must not start a rectangle over the joint gesture.
    const robotRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10, {
      pointerId: 9,
      shift: true,
    });
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 9,
      shift: true,
    });
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 9,
      shift: true,
    });
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    expect(marqueeElement().hidden).toBe(true);
    pointer("pointerup", knobX, knobY, { pointerId: 5 });
    expect(joint.commit).toHaveBeenCalled();
    // The joint gesture finished, so the shortcut works again.
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10, {
      pointerId: 9,
      shift: true,
    });
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 9,
      shift: true,
    });
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 9,
      shift: true,
    });
    expect(callbacks.selectItems).toHaveBeenCalledWith([robot.id], true);
  });

  it("lets Space temporarily orbit in box mode and ignores Space in fields", () => {
    const { stage, callbacks } = mountStage();
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    const head = partPoint("head");
    stage.setBoxSelectMode(true);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    // With Space held the click reaches the canvas listeners: part picking.
    pointer("pointerdown", head.x, head.y);
    pointer("pointerup", head.x, head.y);
    expect(callbacks.selectPart).toHaveBeenCalledWith({
      itemId: robot.id,
      partId: "head",
    });
    expect(marqueeElement().hidden).toBe(true);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: " " }));
    // Space typed into a field must not disable the rectangle.
    const field = document.createElement("input");
    document.body.append(field);
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true }),
    );
    const robotRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10);
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10);
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10);
    expect(callbacks.selectItems).toHaveBeenCalledWith([robot.id], false);
    field.remove();
  });

  it("keeps non-left navigation buttons out of the rectangle gesture", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const robotRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10, {
      button: 2,
    });
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10, {
      button: 2,
    });
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10, {
      button: 2,
    });
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    expect(marqueeElement().hidden).toBe(true);
    // The event reached the canvas pointer path, so orbit stays in control.
    expect(callbacks.beforePointer).toHaveBeenCalled();
  });

  it("cancels the rectangle when the project changes under it", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const robotRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10);
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10);
    stage.update({ ...project, id: "switched-concept" }, []);
    expect(callbacks.cancel).toHaveBeenCalled();
    expect(marqueeElement().hidden).toBe(true);
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10);
    expect(callbacks.selectItems).not.toHaveBeenCalled();
  });

  it("shows union bounds for multi-selection and detaches the primary gizmo", () => {
    const attach = vi.spyOn(TransformControls.prototype, "attach");
    const detach = vi.spyOn(TransformControls.prototype, "detach");
    const { stage } = mountStage();
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const scene = rendered.scene as T.Scene;
    scene.updateMatrixWorld(true);
    const selectionBox = scene.children.find(
      (o) =>
        o instanceof T.Box3Helper &&
        (o.material as T.LineBasicMaterial).color?.getHex() === 0x246bce,
    ) as T.Box3Helper;
    expect(selectionBox).toBeDefined();
    stage.update(project, [robot.id]);
    expect(attach).toHaveBeenCalledTimes(1);
    stage.update(project, [robot.id, pod.id]);
    expect(selectionBox.visible).toBe(true);
    const union = new T.Box3();
    union.union(modelBounds(rootOf(robot.id)));
    union.union(modelBounds(rootOf(pod.id)));
    for (const axis of ["x", "y", "z"] as const) {
      expect(selectionBox.box.min[axis]).toBeCloseTo(union.min[axis], 6);
      expect(selectionBox.box.max[axis]).toBeCloseTo(union.max[axis], 6);
    }
    // A multi-selection never keeps a primary-only transform gizmo.
    expect(detach).toHaveBeenCalled();
    expect(attach).toHaveBeenCalledTimes(1);
    stage.update(project, [robot.id]);
    expect(attach).toHaveBeenCalledTimes(2);
  });

  it("honors a release that lands past the last pointer move", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    const robotRect = screenRect(rootOf(robot.id)),
      podRect = screenRect(rootOf(pod.id));
    expect(podRect.minX - robotRect.maxX).toBeGreaterThan(40);
    // The last move stays on the robot; the release reaches the pod, so the
    // committed rectangle must still span both assets.
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10);
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10);
    pointer("pointerup", podRect.maxX + 8, podRect.maxY + 8);
    expect(callbacks.selectItems).toHaveBeenCalledWith(
      [robot.id, pod.id],
      false,
    );
  });

  it("commits a rectangle for a press and release with no move in between", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const robotRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10);
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10);
    expect(callbacks.selectItems).toHaveBeenCalledWith([robot.id], false);
  });

  it("a second pointer's press does not cancel an active rectangle", () => {
    const { stage, callbacks } = mountStage();
    stage.setBoxSelectMode(true);
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const robotRect = screenRect(rootOf(robot.id));
    pointer("pointerdown", robotRect.minX - 10, robotRect.minY - 10, {
      pointerId: 1,
    });
    pointer("pointermove", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 1,
    });
    expect(marqueeElement().hidden).toBe(false);
    // A second finger pressing down must neither cancel nor finish the first
    // finger's rectangle.
    pointer("pointerdown", 400, 500, { pointerId: 7 });
    expect(marqueeElement().hidden).toBe(false);
    expect(callbacks.selectItems).not.toHaveBeenCalled();
    pointer("pointerup", robotRect.maxX + 10, robotRect.maxY + 10, {
      pointerId: 1,
    });
    expect(callbacks.selectItems).toHaveBeenCalledWith([robot.id], false);
  });

  it("removes the visible gizmo when a selected component is combined with a 2D note", () => {
    const attach = vi.spyOn(TransformControls.prototype, "attach");
    const note = makeNote({ x: 100, y: 100 });
    project.items = [robot, pod, note];
    const { stage } = mountStage();
    stage.update(project, [robot.id]);
    stage.fit("front");
    frame(performance.now());
    const controls = attach.mock.contexts.at(-1) as TransformControls;
    expect(controls.object).toBe(rootOf(robot.id));
    stage.update(project, [robot.id, note.id]);
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    expect(controls.object).toBeUndefined();
    expect(controls.getHelper().visible).toBe(false);
  });

  it("restores hidden scene geometry when presentation or recording starts", () => {
    const third = makeComponent("ecu", { x: 4800, y: 0 });
    third.pose3d = { x: -48, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
    project.items = [robot, pod, third];
    const { stage } = mountStage();
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    const camera = rendered.camera as T.PerspectiveCamera;
    const finding = {
      id: "pair-1",
      a: { itemId: robot.id, label: "Robot" },
      b: { itemId: pod.id, label: "Pod" },
    };
    const thirdRoot = rootOf(third.id);
    stage.setCollisionIsolation(finding);
    expect(modelBounds(thirdRoot, camera.layers).isEmpty()).toBe(true);
    stage.setPresenting(true);
    expect(modelBounds(thirdRoot, camera.layers).isEmpty()).toBe(false);
    stage.setPresenting(false);
    stage.setCollisionIsolation(finding);
    expect(modelBounds(thirdRoot, camera.layers).isEmpty()).toBe(true);
    stage.setRecording(true);
    expect(modelBounds(thirdRoot, camera.layers).isEmpty()).toBe(false);
  });

  it("restores the selection highlight and gizmo after clearing isolation", () => {
    const attach = vi.spyOn(TransformControls.prototype, "attach");
    const third = makeComponent("ecu", { x: 4800, y: 0 });
    third.pose3d = { x: -48, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
    project.items = [robot, pod, third];
    const { stage } = mountStage();
    stage.update(project, []);
    stage.fit("front");
    frame(performance.now());
    (rendered.scene as T.Scene).updateMatrixWorld(true);
    const selectionBox = (rendered.scene as T.Scene).children.find(
      (o) =>
        o instanceof T.Box3Helper &&
        (o.material as T.LineBasicMaterial).color?.getHex() === 0x246bce,
    ) as T.Box3Helper;
    // Isolating the robot/pod pair moves the third asset's meshes to a hidden
    // layer, so selecting it shows no highlight or gizmo yet.
    stage.setCollisionIsolation({
      id: "pair-1",
      a: { itemId: robot.id, label: "Robot" },
      b: { itemId: pod.id, label: "Pod" },
    });
    stage.update(project, [third.id]);
    expect(selectionBox.visible).toBe(false);
    // Clearing the isolation restores the geometry and must refresh the
    // selection so the highlight and gizmo reappear for the visible asset.
    attach.mockClear();
    stage.setCollisionIsolation(null);
    expect(selectionBox.visible).toBe(true);
    expect(attach).toHaveBeenCalled();
  });
});
