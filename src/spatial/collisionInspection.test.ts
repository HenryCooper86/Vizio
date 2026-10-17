import { expect, it } from "vitest";
import * as T from "three";
import { createProject, makeComponent } from "../model/projects";
import { CollisionInspector, collisionPairBounds } from "./collisionInspection";
import { inspectCollisions } from "./collisions";
import { disposeObject } from "./models";

it("isolates rendering without removing other objects from collision checks, then restores layers", () => {
  const project = createProject();
  project.vehicle = null;
  project.items = ["A", "B", "C"].map((label) => ({ ...makeComponent("camera", { x: 0, y: 0 }), label }));
  const roots = new Map(project.items.map((item) => [item.id, new T.Mesh(new T.BoxGeometry(1, 1, 1))]));
  const third = roots.get(project.items[2].id)!;
  third.layers.enable(2);
  const originalMask = third.layers.mask;
  const scene = new T.Scene();
  const inspector = new CollisionInspector(scene);
  const snapshot = inspectCollisions(project, roots);
  const pair = snapshot.findings.find((finding) => new Set([finding.a.itemId, finding.b.itemId]).has(project.items[0].id) && new Set([finding.a.itemId, finding.b.itemId]).has(project.items[1].id))!;
  const before = JSON.stringify(project);
  try {
    expect(snapshot.findings).toHaveLength(3);
    inspector.isolated = pair;
    inspector.showBounds = true;
    inspector.update(roots, snapshot);
    expect(third.layers.isEnabled(0)).toBe(false);
    expect(third.visible).toBe(true);
    expect(inspectCollisions(project, roots).findings).toHaveLength(3);
    expect(inspector.object.children.filter((child) => child.userData.collisionVolume && child.visible)).toHaveLength(2);
    expect(JSON.stringify(project)).toBe(before);
    inspector.isolated = null;
    inspector.applyIsolation(roots);
    expect(third.layers.mask).toBe(originalMask);
  } finally {
    inspector.dispose();
    for (const root of roots.values()) disposeObject(root);
  }
});

it("focuses on selected robot-part bounds rather than the entire robot envelope", () => {
  const root = new T.Group();
  const base = new T.Group();
  base.userData.robotPartId = "base";
  base.add(new T.Mesh(new T.BoxGeometry(1, 1, 1)));
  const upper = new T.Group();
  upper.userData.robotPartId = "upper-arm";
  upper.position.x = 2;
  upper.add(new T.Mesh(new T.BoxGeometry(1, 1, 1)));
  const distant = new T.Group();
  distant.userData.robotPartId = "wrist";
  distant.position.x = 100;
  distant.add(new T.Mesh(new T.BoxGeometry(1, 1, 1)));
  root.add(base, upper, distant);
  root.position.set(4, 1, 0);
  const roots = new Map([["arm", root]]);
  const finding = { id: "pair", a: { itemId: "arm", partId: "base", label: "Base" }, b: { itemId: "arm", partId: "upper-arm", label: "Upper arm" } };
  const bounds = collisionPairBounds(finding, roots);
  expect(bounds.min.x).toBeCloseTo(3.5);
  expect(bounds.max.x).toBeCloseTo(6.5);
  const inspector = new CollisionInspector(new T.Scene());
  inspector.isolated = finding;
  inspector.applyIsolation(roots);
  expect((upper.children[0]).layers.isEnabled(0)).toBe(true);
  expect((distant.children[0]).layers.isEnabled(0)).toBe(false);
  inspector.dispose();
  expect(distant.children[0].layers.isEnabled(0)).toBe(true);
  disposeObject(root);
});
