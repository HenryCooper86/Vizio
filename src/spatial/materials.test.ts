import { describe, expect, it } from "vitest";
import * as T from "three";
import { box, group, mesh } from "./modeling";
import { cloneAuthoredModel } from "./authoredModels";
import { StageMaterials, collectMaterialRegions } from "./materials";
import type { MaterialPreset } from "../model/materials";

function colorOf(material: T.Material) {
  return `#${(material as T.MeshStandardMaterial).color.getHexString()}`;
}

function look(material: T.Material) {
  const physical = material as T.MeshPhysicalMaterial;
  return {
    color: colorOf(material),
    emissive: `#${physical.emissive.getHexString()}`,
    metalness: physical.metalness ?? null,
    roughness: physical.roughness ?? null,
    clearcoat: physical.clearcoat ?? null,
    transmission: physical.transmission ?? null,
    transparent: material.transparent,
    opacity: material.opacity,
  };
}

function regionMaterial(root: T.Object3D, id: string) {
  const entry = collectMaterialRegions(root).find(
    (value) => value.region.id === id,
  );
  if (!entry) throw Error(`missing region ${id}`);
  return entry.materials[0];
}

/** Procedural stand-in with the four semantic finishes real vehicles use. */
function proceduralFixture() {
  const g = group("realistic");
  box(g, 2, 0.5, 4, "#8a1f2d", 0, 0.4, 0, "paint");
  box(g, 1.4, 0.35, 1.1, "#193543", 0, 0.75, 0.6, "glass");
  mesh(
    g,
    new T.CylinderGeometry(0.32, 0.32, 0.22, 16),
    "#20252c",
    -0.95,
    0.32,
    1.3,
    "rubber",
  );
  mesh(
    g,
    new T.SphereGeometry(0.09, 12, 8),
    "#e5f5ff",
    0,
    0.55,
    -1.95,
    "lamp",
  );
  return g;
}

/** GLB-like source: named paint plus an unnamed trim, one multi-material mesh. */
function authoredSource() {
  const scene = new T.Group();
  const paint = new T.MeshPhysicalMaterial({
    color: "#7a82aa",
    metalness: 0.2,
    roughness: 0.5,
  });
  paint.name = "paint";
  const trim = new T.MeshStandardMaterial({
    color: "#33373d",
    metalness: 0.1,
    roughness: 0.6,
  });
  const body = new T.Mesh(new T.BoxGeometry(2, 1, 4), paint);
  body.name = "body";
  const mixed = new T.Mesh(new T.BoxGeometry(1, 0.4, 1), [paint, trim]);
  mixed.name = "mixed";
  scene.add(body, mixed);
  return scene;
}

describe("material regions", () => {
  it("maps procedural finishes to semantic regions in display order", () => {
    const stage = new StageMaterials();
    expect(stage.regionsOf(proceduralFixture()).map((r) => r.id)).toEqual([
      "body",
      "finish:glass",
      "finish:rubber",
      "finish:lamp",
    ]);
  });

  it("labels semantic regions and unnamed slots deterministically", () => {
    const stage = new StageMaterials();
    const instance = cloneAuthoredModel(authoredSource(), "#7a82aa", "realistic");
    expect(
      stage.regionsOf(instance).map((r) => [r.id, r.label]),
    ).toEqual([
      ["body", "Body"],
      ["slot:0", "Material 1"],
    ]);
  });

  it("ignores helper geometry that must never become an editable region", () => {
    const g = proceduralFixture();
    const disc = new T.Mesh(
      new T.CircleGeometry(1, 24),
      new T.MeshBasicMaterial({ color: "#123456" }),
    );
    disc.userData.noPick = true;
    g.add(disc);
    expect(new StageMaterials().regionsOf(g).map((r) => r.id)).not.toContain(
      "slot:0",
    );
  });
});

describe("saved material overrides", () => {
  it("keeps lenses, tires and lamps when the body changes", () => {
    const g = proceduralFixture();
    const before = {
      glass: look(regionMaterial(g, "finish:glass")),
      rubber: look(regionMaterial(g, "finish:rubber")),
      lamp: look(regionMaterial(g, "finish:lamp")),
    };
    new StageMaterials().apply(
      g,
      { body: { preset: "steel", color: "#505a61", finish: "polished" } },
      "realistic",
    );
    const body = regionMaterial(g, "body") as T.MeshPhysicalMaterial;
    expect(colorOf(body)).toBe("#505a61");
    expect(body.metalness).toBeCloseTo(1);
    expect(body.roughness).toBeCloseTo(0.14);
    expect(body.clearcoat).toBeCloseTo(0.85);
    expect(look(regionMaterial(g, "finish:glass"))).toEqual(before.glass);
    expect(look(regionMaterial(g, "finish:rubber"))).toEqual(before.rubber);
    expect(look(regionMaterial(g, "finish:lamp"))).toEqual(before.lamp);
  });

  it("renders every preset with its signature response", () => {
    const cases: [MaterialPreset, (m: T.MeshPhysicalMaterial) => void][] = [
      [
        "painted-metal",
        (m) => {
          expect(m.metalness).toBeCloseTo(0.55);
          expect(m.clearcoat).toBeCloseTo(0.7);
        },
      ],
      ["aluminium", (m) => expect(m.metalness).toBeCloseTo(0.92)],
      ["steel", (m) => expect(m.metalness).toBeCloseTo(1)],
      [
        "plastic",
        (m) => {
          expect(m.metalness).toBeCloseTo(0);
          expect(m.roughness).toBeCloseTo(0.52);
        },
      ],
      ["rubber", (m) => expect(m.roughness).toBeCloseTo(0.94)],
      [
        "glass",
        (m) => {
          expect(m.transmission).toBeCloseTo(0.9);
          expect(m.roughness).toBeCloseTo(0.09);
        },
      ],
    ];
    for (const [preset, assert] of cases) {
      const g = proceduralFixture();
      new StageMaterials().apply(g, { body: { preset } }, "realistic");
      assert(regionMaterial(g, "body") as T.MeshPhysicalMaterial);
    }
  });

  it("frosts glass through finishes while paint reads matte to polished", () => {
    const g = proceduralFixture();
    const stage = new StageMaterials();
    stage.apply(g, { "finish:glass": { finish: "matte" } }, "realistic");
    const glass = regionMaterial(g, "finish:glass") as T.MeshPhysicalMaterial;
    expect(glass.roughness).toBeCloseTo(0.55);
    expect(glass.transmission).toBeCloseTo(0.62);
    stage.apply(g, { "finish:glass": { finish: "polished" } }, "realistic");
    expect(glass.roughness).toBeCloseTo(0.03);
    expect(glass.transmission).toBeCloseTo(0.96);
    stage.apply(
      g,
      { body: { preset: "painted-metal", finish: "matte" } },
      "realistic",
    );
    expect((regionMaterial(g, "body") as T.MeshPhysicalMaterial).roughness).toBeCloseTo(
      0.88,
    );
  });

  it("resets to the authored instance look, including lamp glow", () => {
    const g = proceduralFixture();
    const stage = new StageMaterials();
    const bodyBefore = look(regionMaterial(g, "body"));
    const lampBefore = look(regionMaterial(g, "finish:lamp"));
    stage.apply(
      g,
      {
        body: { preset: "glass", color: "#9fd7e8", finish: "polished" },
        "finish:lamp": { color: "#ffd24a" },
      },
      "realistic",
    );
    const lamp = regionMaterial(g, "finish:lamp") as T.MeshPhysicalMaterial;
    expect(colorOf(lamp)).toBe("#ffd24a");
    expect(`#${lamp.emissive.getHexString()}`).toBe("#ffd24a");
    stage.apply(g, undefined, "realistic");
    expect(look(regionMaterial(g, "body"))).toEqual(bodyBefore);
    expect(look(regionMaterial(g, "finish:lamp"))).toEqual(lampBefore);
  });

  it.each(["standard", "unlit"] as const)("supports physical glass on %s uploads and restores Original", (kind) => {
    const g = new T.Group();
    const original = kind === "standard"
      ? new T.MeshStandardMaterial({ color: "#8899aa", metalness: 0.2, roughness: 0.5 })
      : new T.MeshBasicMaterial({ color: "#8899aa" });
    const shell = new T.Mesh(new T.BoxGeometry(1, 1, 1), original);
    g.add(shell);
    const stage = new StageMaterials();
    stage.apply(g, { "slot:0": { preset: "glass", finish: "matte" } });
    const glass = shell.material as T.MeshPhysicalMaterial;
    expect(glass.isMeshPhysicalMaterial).toBe(true);
    expect(glass.transmission).toBeCloseTo(0.62);
    expect(glass.roughness).toBeCloseTo(0.55);
    stage.apply(g, undefined);
    expect(shell.material).toBe(original);
    expect(colorOf(shell.material)).toBe("#8899aa");
    expect(original.transparent).toBe(false);
  });

  it("lets an opaque preset replace an originally transparent glass region", () => {
    const g = proceduralFixture();
    const original = regionMaterial(g, "finish:glass") as T.MeshPhysicalMaterial;
    original.transmission = 0.8;
    original.opacity = 0.5;
    original.transparent = true;
    original.depthWrite = false;
    const stage = new StageMaterials();
    stage.apply(g, { "finish:glass": { preset: "steel", finish: "polished" } });
    const steel = regionMaterial(g, "finish:glass") as T.MeshPhysicalMaterial;
    expect(steel.transmission).toBe(0);
    expect(steel.opacity).toBe(1);
    expect(steel.transparent).toBe(false);
    expect(steel.roughness).toBeCloseTo(0.14);
    expect(steel.depthWrite).toBe(true);
    stage.apply(g, undefined);
    expect(regionMaterial(g, "finish:glass")).toBe(original);
    expect(original.transmission).toBe(0.8);
    expect(original.opacity).toBe(0.5);
    expect(original.transparent).toBe(true);
    expect(original.depthWrite).toBe(false);
  });

  it("ignores hidden and helper subtrees without shifting editable slots", () => {
    const root = new T.Group();
    for (const flag of ["noPick", "explosionExclude", "collisionVolume", "hidden"]) {
      const helper = new T.Group();
      if (flag === "hidden") helper.visible = false;
      else helper.userData[flag] = true;
      helper.add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()));
      root.add(helper);
    }
    const model = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
    model.material.name = "Housing";
    root.add(model);
    expect(new StageMaterials().regionsOf(root)).toEqual([{ id: "slot:0", label: "Housing" }]);
  });
});

describe("instance isolation and stability", () => {
  it("overrides one instance without touching siblings or the cached source", () => {
    const source = authoredSource();
    const a = cloneAuthoredModel(source, "#7a82aa", "realistic");
    const b = cloneAuthoredModel(source, "#7a82aa", "realistic");
    new StageMaterials().apply(
      a,
      { "slot:0": { color: "#ff8800", finish: "polished" } },
      "realistic",
    );
    expect(colorOf(regionMaterial(a, "slot:0"))).toBe("#ff8800");
    expect(
      (regionMaterial(a, "slot:0") as T.MeshStandardMaterial).roughness,
    ).toBeCloseTo(0.14);
    expect(colorOf(regionMaterial(b, "slot:0"))).toBe("#33373d");
    expect(
      (regionMaterial(b, "slot:0") as T.MeshStandardMaterial).roughness,
    ).toBeCloseTo(0.6);
    const sourceTrim = (
      (source.getObjectByName("mixed") as T.Mesh).material as T.Material[]
    )[1];
    expect(colorOf(sourceTrim)).toBe("#33373d");
    expect((sourceTrim as T.MeshStandardMaterial).roughness).toBeCloseTo(0.6);
  });

  it("keeps slot identities stable across edits and style rebuilds", () => {
    const source = authoredSource();
    const realistic = cloneAuthoredModel(source, "#7a82aa", "realistic");
    const cad = cloneAuthoredModel(source, "#7a82aa", "cad");
    const stage = new StageMaterials();
    const ids = stage.regionsOf(realistic).map((r) => r.id);
    stage.apply(
      realistic,
      { body: { preset: "aluminium" }, "slot:0": { color: "#101216" } },
      "realistic",
    );
    expect(stage.regionsOf(realistic).map((r) => r.id)).toEqual(ids);
    expect(stage.regionsOf(cad).map((r) => r.id)).toEqual(ids);
  });

  it("retains neutral CAD shading while stylized keeps its flat shading", () => {
    const source = authoredSource();
    const cad = cloneAuthoredModel(source, "#7a82aa", "cad");
    const stylized = cloneAuthoredModel(source, "#7a82aa", "stylized");
    const stage = new StageMaterials();
    stage.apply(cad, { body: { preset: "steel", color: "#123456" } }, "cad");
    const cadBody = regionMaterial(cad, "body") as T.MeshBasicMaterial;
    expect(cadBody.color.getHexString()).toBe("edf3f7");
    expect("metalness" in cadBody).toBe(false);
    stage.apply(
      stylized,
      { body: { preset: "steel", color: "#123456" } },
      "stylized",
    );
    const stylizedBody = regionMaterial(
      stylized,
      "body",
    ) as T.MeshPhysicalMaterial;
    expect(stylizedBody.color.getHexString()).toBe("123456");
    expect(stylizedBody.metalness).toBe(0);
  });

  it("preserves semantic extras and arbitrary slot identity across CAD conversion", () => {
    const source = authoredSource();
    const paint = (source.getObjectByName("body") as T.Mesh).material as T.Material;
    paint.name = "Housing";
    paint.userData.finish = "paint";
    const stage = new StageMaterials();
    const realistic = cloneAuthoredModel(source, "#7a82aa", "realistic");
    const cad = cloneAuthoredModel(source, "#7a82aa", "cad");
    expect(stage.regionsOf(realistic)).toEqual(stage.regionsOf(cad));
    expect(stage.regionsOf(cad).map((region) => region.id)).toEqual(["body", "slot:0"]);
  });

  it("reports only visible material-array entries referenced by drawn groups", () => {
    const root = new T.Group();
    const geometry = new T.BoxGeometry();
    geometry.clearGroups();
    geometry.addGroup(0, 6, 1);
    const unused = new T.MeshStandardMaterial({ name: "Unused" });
    const drawn = new T.MeshStandardMaterial({ name: "Housing" });
    const hidden = new T.MeshStandardMaterial({ name: "Hidden", visible: false });
    geometry.addGroup(6, 6, 2);
    root.add(new T.Mesh(geometry, [unused, drawn, hidden]));
    expect(new StageMaterials().regionsOf(root)).toEqual([{ id: "slot:0", label: "Housing" }]);
  });

  it("releases masked maps on destruction without double-disposing shared maps", () => {
    const root = new T.Group();
    const unique = new T.Texture();
    const shared = new T.Texture();
    let uniqueDisposals = 0, sharedDisposals = 0;
    unique.addEventListener("dispose", () => uniqueDisposals++);
    shared.addEventListener("dispose", () => sharedDisposals++);
    const material = new T.MeshStandardMaterial({ roughnessMap: unique, metalnessMap: shared, map: shared });
    root.add(new T.Mesh(new T.BoxGeometry(), material));
    const stage = new StageMaterials();
    stage.apply(root, { "slot:0": { preset: "steel" } });
    stage.invalidate(root);
    expect(uniqueDisposals).toBe(1);
    expect(sharedDisposals).toBe(0);
    stage.invalidate(root);
    expect(uniqueDisposals).toBe(1);
  });
});
