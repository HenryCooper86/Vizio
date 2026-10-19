import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import * as T from "three";
import { createStage } from "./stage";
import type { Stage } from "./stage";
import { createProject, makeComponent } from "../model/projects";
import { AuthoredModelLibrary, cloneAuthoredModel } from "./authoredModels";
import type { RenderStyle } from "./modeling";
import type { MaterialRegion } from "../model/materials";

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

let stage: Stage;
let host: HTMLDivElement;
let materialRegions: Mock<(regions: unknown) => void>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(performance, "now").mockReturnValue(0);
  let frameId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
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
  materialRegions = vi.fn();
  stage = createStage(host, {
    beforePointer: vi.fn(),
    select: vi.fn(),
    selectItems: vi.fn(),
    begin: vi.fn(() => true),
    preview: vi.fn(),
    commit: vi.fn(),
    cancel: vi.fn(),
    failure: vi.fn(),
    materialRegions,
  });
});

afterEach(() => {
  stage.dispose();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function semanticMaterial(root: T.Object3D, finish: string) {
  let found: T.Material | undefined;
  root.traverse((object) => {
    const mesh = object as T.Mesh;
    if (found || !mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]) {
      const tag =
        typeof material.userData.finish === "string"
          ? material.userData.finish
          : material.name.toLowerCase().split(/[._ -]/)[0];
      if (tag === finish) {
        found = material;
        return;
      }
    }
  });
  if (!found) throw Error(`no ${finish} material displayed`);
  return found;
}

/** The single material a mesh displays; test fixtures never use arrays. */
function materialOf(mesh: T.Mesh): T.Material {
  const material = mesh.material;
  return (Array.isArray(material) ? material[0] : material) as T.Material;
}
function hexOf(material: T.Material) {
  return `#${(material as T.MeshStandardMaterial).color.getHexString()}`;
}

function reportedRegions() {
  return materialRegions.mock.lastCall?.[0] as Record<
    string,
    readonly MaterialRegion[]
  >;
}

describe("stage saved materials", () => {
  it("reports regions of selected assets and clears them with selection", () => {
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
    const project = createProject();
    const id = project.vehicle!.id;
    stage.update(project, [id]);
    const first = reportedRegions();
    expect(Object.keys(first)).toEqual([id]);
    expect(first[id].map((region) => region.id)).toContain("body");
    stage.update(project, []);
    expect(reportedRegions()).toEqual({});
  });

  it("reports nothing once the stage closes", () => {
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
    const project = createProject();
    stage.update(project, [project.vehicle!.id]);
    stage.dispose();
    expect(reportedRegions()).toEqual({});
  });

  it("edits appearance in place without reloading geometry or lenses", () => {
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
    const project = createProject();
    const id = project.vehicle!.id;
    stage.update(project, [id]);
    const root = stage.getCollisionRoots().get(id)!;
    const paint = semanticMaterial(root, "paint") as T.MeshPhysicalMaterial;
    const glass = semanticMaterial(root, "glass") as T.MeshPhysicalMaterial;
    const glassBefore = glass.roughness;
    const original = hexOf(paint);
    project.vehicle!.materials = {
      body: { preset: "aluminium", color: "#9aa4ad" },
    };
    stage.update(project, [id]);
    expect(stage.getCollisionRoots().get(id)).toBe(root);
    const edited = semanticMaterial(root, "paint") as T.MeshPhysicalMaterial;
    expect(hexOf(edited)).toBe("#9aa4ad");
    expect(edited.metalness).toBeCloseTo(0.92);
    expect(glass.roughness).toBe(glassBefore);
    project.vehicle!.materials = undefined;
    stage.update(project, [id]);
    expect(hexOf(paint)).toBe(original);
    expect(paint.metalness).toBeCloseTo(0.38);
  });

  it("paints every selected asset from its own saved choices", () => {
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
    const project = createProject();
    const sensor = makeComponent("lidar", { x: 509, y: 325 });
    project.items.push(sensor);
    project.vehicle!.materials = { body: { color: "#111111" } };
    sensor.materials = { body: { color: "#222222" } };
    stage.update(project, [project.vehicle!.id, sensor.id]);
    const roots = stage.getCollisionRoots();
    expect(
      hexOf(semanticMaterial(roots.get(project.vehicle!.id)!, "paint")),
    ).toBe("#111111");
    expect(hexOf(semanticMaterial(roots.get(sensor.id)!, "paint"))).toBe(
      "#222222",
    );
    expect(Object.keys(reportedRegions()).sort()).toEqual(
      [project.vehicle!.id, sensor.id].sort(),
    );
  });

  it("re-applies current choices when an async authored model replaces the preview", async () => {
    const source = new T.Group();
    const paint = new T.MeshPhysicalMaterial({
      color: "#7a82aa",
      metalness: 0.2,
      roughness: 0.5,
    });
    paint.name = "paint";
    const glass = new T.MeshStandardMaterial({
      color: "#22414d",
      metalness: 0.1,
      roughness: 0.2,
    });
    glass.name = "glass";
    source.add(new T.Mesh(new T.BoxGeometry(2, 1, 4), paint));
    const windshield = new T.Mesh(new T.BoxGeometry(1.6, 0.4, 0.06), glass);
    windshield.position.y = 0.7;
    source.add(windshield);
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(true);
    vi.spyOn(AuthoredModelLibrary.prototype, "load").mockImplementation(
      async (_asset: string, color: string, style: RenderStyle) =>
        cloneAuthoredModel(source, color, style),
    );
    const project = createProject();
    const id = project.vehicle!.id;
    project.vehicle!.materials = { body: { color: "#21a06b" } };
    stage.update(project, [id]);
    await vi.waitFor(() => {
      // The procedural preview reports many regions; the authored instance
      // reports exactly the materials its source actually displays.
      expect(reportedRegions()[id].map((region) => region.id)).toEqual([
        "body",
        "finish:glass",
      ]);
    });
    const root = stage.getCollisionRoots().get(id)!;
    expect(hexOf(semanticMaterial(root, "paint"))).toBe("#21a06b");
    const lens = semanticMaterial(root, "glass");
    expect(hexOf(lens)).toBe("#22414d");
    expect((lens as T.MeshStandardMaterial).roughness).toBeCloseTo(0.2);
  });
});

/** First displayed mesh owned by a robot part; ownership follows ancestry. */
function partMesh(root: T.Object3D, partId: string, name?: string) {
  let found: T.Mesh | undefined;
  root.traverse((object) => {
    if (found) return;
    const mesh = object as T.Mesh;
    if (!mesh.isMesh) return;
    const owned =
      mesh.userData.robotPartId === partId ||
      mesh.parent?.userData.robotPartId === partId;
    if (name !== undefined ? owned && mesh.name === name : owned) found = mesh;
  });
  if (!found) throw Error(`no mesh for part ${partId}`);
  return found!;
}

describe("stage robot part materials", () => {
  it("paints one saved part and reports root plus tagged part regions", () => {
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(false);
    const project = createProject();
    const robot = makeComponent("humanoid", { x: 500, y: 320 });
    project.items.push(robot);
    robot.partMaterials = { head: { body: { color: "#ff3355" } } };
    stage.update(project, [robot.id]);
    const root = stage.getCollisionRoots().get(robot.id)!;
    const head = partMesh(root, "head", "head");
    const torso = partMesh(root, "torso", "shell");
    expect(hexOf(materialOf(head))).toBe("#ff3355");
    expect(hexOf(materialOf(torso))).toBe("#dce6ec");
    expect(head.material).not.toBe(torso.material);

    stage.update(project, [robot.id], {
      itemId: robot.id,
      partId: "head",
    });
    const regions = reportedRegions()[robot.id];
    const tagged = regions.filter((region) => region.partId === "head");
    const untagged = regions.filter((region) => region.partId === undefined);
    expect(untagged.map((region) => region.id)).toContain("body");
    expect(tagged.map((region) => region.id)).toContain("body");
    expect(tagged.map((region) => region.id)).toContain("finish:glass");
    expect(tagged.every((region) => region.partId === "head")).toBe(true);

    stage.update(project, [robot.id]);
    const cleared = reportedRegions()[robot.id];
    expect(cleared.every((region) => region.partId === undefined)).toBe(true);
    expect(cleared.map((region) => region.id)).toEqual(
      untagged.map((region) => region.id),
    );
  });

  it("re-applies part choices when an async authored model replaces the preview", async () => {
    const source = new T.Group();
    const paint = new T.MeshPhysicalMaterial({
      color: "#7a82aa",
      metalness: 0.2,
      roughness: 0.5,
    });
    paint.name = "paint";
    const headGroup = new T.Group();
    headGroup.userData.robotPartId = "head";
    headGroup.add(new T.Mesh(new T.BoxGeometry(0.6, 0.5, 0.5), paint));
    const torsoGroup = new T.Group();
    torsoGroup.userData.robotPartId = "torso";
    torsoGroup.add(new T.Mesh(new T.BoxGeometry(1, 1.2, 0.7), paint));
    source.add(headGroup, torsoGroup);
    vi.spyOn(AuthoredModelLibrary.prototype, "has").mockReturnValue(true);
    vi.spyOn(AuthoredModelLibrary.prototype, "load").mockImplementation(
      async (_asset: string, color: string, style: RenderStyle) =>
        cloneAuthoredModel(source, color, style),
    );
    const project = createProject();
    const robot = makeComponent("humanoid", { x: 500, y: 320 });
    project.items.push(robot);
    robot.partMaterials = {
      head: { body: { preset: "aluminium", color: "#9aa4ad" } },
    };
    stage.update(project, [robot.id], {
      itemId: robot.id,
      partId: "head",
    });
    await vi.waitFor(() => {
      expect(
        reportedRegions()
          [robot.id].filter((region) => region.partId === "head")
          .map((region) => region.id),
      ).toEqual(["body"]);
    });
    const root = stage.getCollisionRoots().get(robot.id)!;
    const torso = partMesh(root, "torso");
    const head = partMesh(root, "head");
    expect(hexOf(materialOf(head))).toBe("#9aa4ad");
    expect((materialOf(head) as T.MeshPhysicalMaterial).metalness).toBeCloseTo(
      0.92,
    );
    expect(hexOf(materialOf(torso))).toBe("#246bce"); // authored paint = item color
    expect((materialOf(torso) as T.MeshPhysicalMaterial).metalness).toBeCloseTo(
      0.2,
    );
    expect(head.material).not.toBe(torso.material);
  });
});
