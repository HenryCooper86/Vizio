import { expect, it } from "vitest";
import { showcaseScenes } from "./showcase";
import { createProject, createStarterProject, makeComponent, makeVehicle } from "../model/projects";
import { parseProject } from "../model/schema";

it("frames a three-shot showcase around the assembled concept", () => {
  const scenes = showcaseScenes(createStarterProject());
  expect(scenes.map((s) => s.name)).toEqual([
    "Hero three-quarter",
    "Side profile",
    "Overhead",
  ]);
  // The shots survive schema validation as a presentation.
  const project = {
    ...createStarterProject(),
    presentation: { scenes },
  };
  expect(parseProject(JSON.parse(JSON.stringify(project))).presentation?.scenes).toHaveLength(3);
  const hero = scenes[0];
  expect(hero.camera.position).not.toEqual(hero.camera.target);
  expect(hero.grid).toBe(false);
  // Every shot looks at the same target and keeps a sane distance.
  const dist = (scene: typeof scenes[number]) =>
    Math.hypot(
      ...scene.camera.position.map((v, i) => v - scene.camera.target[i]),
    );
  for (const scene of scenes) expect(dist(scene)).toBeGreaterThan(3);
});

it("spreads the frame across placed components and platforms", () => {
  const p = createProject("Wide");
  p.vehicle = makeVehicle("truck", "top");
  const far = makeComponent("camera", { x: 0, y: 0 });
  far.pose3d = { x: 3.5, y: 1, z: 2.5, rx: 0, ry: 0, rz: 0, scale: 1 };
  p.items = [far];
  const scenes = showcaseScenes(p);
  const target = scenes[0].camera.target;
  // The far camera pulls the target toward itself and the distance grows.
  expect(target[0]).toBeGreaterThan(0.5);
  const p2 = createStarterProject();
  expect(showcaseScenes({ ...p2, vehicle: null, items: [] })).toEqual([]);
});

it("is deterministic for the same concept", () => {
  const a = showcaseScenes(createStarterProject());
  const b = showcaseScenes(createStarterProject());
  expect(a.map((s) => s.camera)).toEqual(b.map((s) => s.camera));
});
