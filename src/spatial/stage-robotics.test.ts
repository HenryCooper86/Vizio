import { expect, it, vi, afterEach } from "vitest";
import * as T from "three";
import { createStage } from "./stage";
import { createProject, makeComponent } from "../model/projects";
import { TransformControls } from "three/addons/controls/TransformControls.js";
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
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("picks named parts, detaches root transforms, preserves posing through explosion and clears blank selection", async () => {
  let frame: FrameRequestCallback = () => {};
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
  const host = document.createElement("div");
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 },
  });
  document.body.append(host);
  const select = vi.fn(),
    selectPart = vi.fn(),
    attach = vi.spyOn(TransformControls.prototype, "attach");
  const stage = createStage(host, {
    beforePointer: () => {},
    select,
    selectPart,
    selectItems: vi.fn(),
    begin: () => true,
    preview: () => {},
    commit: () => {},
    cancel: () => {},
    failure: () => {},
  });
  const p = createProject(),
    r = makeComponent("humanoid", { x: 0, y: 0 });
  p.vehicle = null;
  r.pose3d = { x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  p.items = [r];
  stage.update(p, [r.id]);
  stage.fit("front");
  frame(performance.now());
  const controls = attach.mock.contexts[0] as TransformControls;
  expect(controls.object).toBeDefined();
  const scene = rendered.scene as T.Scene,
    camera = rendered.camera as T.Camera;
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  let hand: T.Object3D | undefined;
  scene.traverse((o) => {
    if (o.type === "Group" && o.userData.robotPartId === "head") hand = o;
  });
  expect(hand).toBeDefined();
  stage.update(p, []);
  const point = new T.Box3()
    .setFromObject(hand!)
    .getCenter(new T.Vector3())
    .project(camera);
  const canvas = host.querySelector("canvas")!;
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
  const click = (x: number, y: number) => {
    canvas.dispatchEvent(
      new MouseEvent("pointerdown", {
        clientX: x,
        clientY: y,
        button: 0,
        bubbles: true,
      }),
    );
    canvas.dispatchEvent(
      new MouseEvent("pointerup", {
        clientX: x,
        clientY: y,
        button: 0,
        bubbles: true,
      }),
    );
  };
  click((point.x + 1) * 400, (1 - point.y) * 300);
  expect(selectPart).toHaveBeenCalledWith({ itemId: r.id, partId: "head" });
  const expectHandleNormal = (expected: T.Vector3) => {
    const handle = scene.getObjectByName("robot-joint-handle")!;
    const normal = new T.Vector3(0, 0, 1).applyQuaternion(handle.quaternion);
    expect(normal.distanceTo(expected)).toBeLessThan(1e-6);
  };
  r.articulation = { version: 1, values: { "left-shoulder.pitch": 90 } };
  stage.update(
    p,
    [r.id],
    { itemId: r.id, partId: "left-upper-arm" },
    "left-shoulder.roll",
  );
  expectHandleNormal(new T.Vector3(0, 1, 0));
  r.articulation = { version: 1, values: { "left-shoulder.roll": 90 } };
  stage.update(
    p,
    [r.id],
    { itemId: r.id, partId: "left-forearm" },
    "left-elbow.flexion",
  );
  expectHandleNormal(new T.Vector3(0, 1, 0));
  r.articulation = { version: 1, values: { "neck.pitch": 30 } };
  stage.update(p, [r.id], { itemId: r.id, partId: "head" }, "neck.pitch");
  expect(controls.object).toBeUndefined();
  const posed = hand!.quaternion.clone();
  stage.setExplosion(0.8);
  stage.setExplosion(0);
  expect(hand!.quaternion.equals(posed)).toBe(true);
  let capturedHandle = true;
  vi.spyOn(canvas, "toBlob").mockImplementation((callback) => {
    capturedHandle = scene.getObjectByName("robot-joint-handle")!.visible;
    callback(null);
  });
  await expect(stage.screenshot()).rejects.toThrow("Could not capture");
  expect(capturedHandle).toBe(false);
  expect(scene.getObjectByName("robot-joint-handle")!.visible).toBe(true);
  click(799, 599);
  expect(select).toHaveBeenLastCalledWith(null);
  stage.dispose();
  host.remove();
});

it("checks edited geometry and hides collision overlays during presentation and exports", async () => {
  let frame: FrameRequestCallback = () => {};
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
  const host = document.createElement("div");
  Object.defineProperties(host, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 },
  });
  document.body.append(host);
  const collisions = vi.fn();
  const stage = createStage(host, {
    beforePointer: () => {},
    select: () => {},
    selectItems: () => {},
    begin: () => true,
    preview: () => {},
    commit: () => {},
    cancel: () => {},
    failure: () => {},
    collisions,
  });
  try {
    const project = createProject();
    project.vehicle = null;
    const a = makeComponent("camera", { x: 0, y: 0 });
    const b = makeComponent("camera", { x: 0, y: 0 });
    a.pose3d = b.pose3d = {
      x: 0,
      y: 1,
      z: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      scale: 1,
    };
    project.items = [a, b];
    const original = JSON.stringify(project);
    stage.update(project, []);
    expect(collisions).not.toHaveBeenCalled();
    stage.setCollisionChecking(true);
    expect(collisions).toHaveBeenLastCalledWith([
      expect.objectContaining({
        a: expect.objectContaining({ itemId: expect.any(String) }),
        b: expect.objectContaining({ itemId: expect.any(String) }),
      }),
    ]);
    const finding = collisions.mock.lastCall![0][0];
    expect(new Set([finding.a.itemId, finding.b.itemId])).toEqual(
      new Set([a.id, b.id]),
    );
    frame(performance.now());
    const layer = (rendered.scene as T.Scene).getObjectByName(
      "collision-highlights",
    )!;
    expect(layer.visible).toBe(true);
    expect(layer.children).toHaveLength(2);
    stage.setExplosion(0.8);
    frame(performance.now());
    expect(layer.visible).toBe(false);
    stage.setExplosion(0);
    frame(performance.now());
    expect(layer.visible).toBe(true);
    stage.setRecording(true);
    expect(layer.visible).toBe(false);
    stage.setRecording(false);
    expect(layer.visible).toBe(true);
    const canvas = stage.getCanvas();
    let exportedCollisions = true;
    vi.spyOn(canvas, "toBlob").mockImplementation((callback) => {
      exportedCollisions = layer.visible;
      callback(null);
    });
    await expect(stage.screenshot()).rejects.toThrow("Could not capture");
    expect(exportedCollisions).toBe(false);
    expect(layer.visible).toBe(true);
    expect(JSON.stringify(project)).toBe(original);
    stage.update(
      {
        ...project,
        items: [a, { ...b, pose3d: { ...b.pose3d, x: 10 } }],
      },
      [],
    );
    frame(performance.now());
    expect(collisions).toHaveBeenLastCalledWith([]);
    expect(layer.children).toHaveLength(0);
    stage.setCollisionChecking(false);
    expect(layer.visible).toBe(false);
  } finally {
    stage.dispose();
    host.remove();
  }
});
