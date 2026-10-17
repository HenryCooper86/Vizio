import { expect, it } from "vitest";
import { createProject, makeComponent } from "./projects";
import { parseProject } from "./schema";
import { applyCommand } from "../editor/commands";
import type { MotionScenario } from "./prototyping";

import { revisionDiff } from "./diff";
function fixture() {
  const project = createProject();
  project.vehicle = null;
  const item = makeComponent("robotarm", { x: 0, y: 0 });
  item.pose3d = { x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  project.items = [item];
  const scenario: MotionScenario = {
    id: "sweep", name: "Sweep", duration: 2,
    keyframes: [{ id: "start", time: 0, poses: { [item.id]: item.pose3d }, joints: {} }],
  };
  project.motion = { scenarios: [scenario] };
  return { project, item, scenario };
}

it("preserves declared zero draw while unknown specifications stay absent", () => {
  const { project, item } = fixture();
  item.hardware = { powerW: 0, source: "Measured asleep" };
  item.physical = { body: "dynamic" };
  const restored = parseProject(JSON.parse(JSON.stringify(project)));
  const component = restored.items[0];
  expect(component.kind).toBe("component");
  if (component.kind !== "component") throw Error("Expected component");
  expect(component.hardware).toEqual({ powerW: 0, source: "Measured asleep" });
  expect(component.hardware?.batteryWh).toBeUndefined();
  expect(component.physical?.massKg).toBeUndefined();
  expect(() => parseProject({ ...project, items: [{ ...item, physical: { body: "dynamic", massKg: -1 } }] })).toThrow();
  expect(() => parseProject({ ...project, items: [{ ...item, physical: { body: "fixed", restitution: 2 } }] })).toThrow();
});

it("rejects duplicate motion times, dangling paths, unknown joints and identity aliases", () => {
  const { project, item, scenario } = fixture();
  for (const invalid of [
    { ...scenario, keyframes: [...scenario.keyframes, { ...scenario.keyframes[0], id: "duplicate" }] },
    { ...scenario, keyframes: [{ ...scenario.keyframes[0], time: 3 }] },
    { ...scenario, keyframes: [{ ...scenario.keyframes[0], poses: { missing: item.pose3d! } }] },
    { ...scenario, keyframes: [{ ...scenario.keyframes[0], joints: { [item.id]: { version: 1, values: { nonexistent: 20 } } } }] },
    { ...scenario, id: item.id },
  ]) expect(() => parseProject({ ...project, motion: { scenarios: [invalid] } })).toThrow();
});

it("normalizes legacy documents without inventing physical profiles", () => {
  const { project, item } = fixture();
  for (const schemaVersion of [1, 2, 3, 4]) {
    const restored = parseProject({ ...project, schemaVersion });
    expect(restored.items[0]).toEqual(item);
    expect(restored.motion).toEqual(project.motion);
    expect(restored.items[0]).not.toHaveProperty("physical");
  }
});

it("keeps authored scenario timing but clears removed hardware references", () => {
  const { project, item, scenario } = fixture();
  scenario.keyframes[0].joints[item.id] = { version: 1, values: { "shoulder.pitch": -45 } };
  const removed = applyCommand(project, { type: "delete", id: item.id });
  const frame = removed.motion!.scenarios[0].keyframes[0];
  expect(frame.time).toBe(0);
  expect(frame.poses).toEqual({});
  expect(frame.joints).toEqual({});
  expect(parseProject(removed).motion).toEqual(removed.motion);
  expect(project.motion!.scenarios[0].keyframes[0].joints[item.id]).toBeDefined();
});

it("reports hardware, physical, motion and budget edits in revision comparisons", () => {
  const { project } = fixture();
  const after = structuredClone(project);
  const item = after.items[0];
  if (item.kind !== "component") throw Error("Expected component");
  item.hardware = { powerW: 10, source: "Bench observation" };
  item.physical = { body: "dynamic", massKg: 2 };
  after.motion!.scenarios[0].duration = 3;
  after.budget = { durationHours: 2 };
  const changes = revisionDiff(project, after).changes;
  expect(changes.filter((change) => change.category === "design")).toHaveLength(2);
  expect(changes.filter((change) => change.category === "layout")).toHaveLength(1);
  expect(changes.filter((change) => change.category === "review")).toHaveLength(1);
  expect(revisionDiff(project, structuredClone(project)).changes).toEqual([]);
});

it("round-trips motion paths keyed by imported IDs without dropping reserved object names", () => {
  for (const id of ["__proto__", "constructor", "toString"]) {
    const { project, item, scenario } = fixture();
    item.id = id;
    scenario.keyframes[0].poses = Object.fromEntries([[id, item.pose3d!]]);
    const restored = parseProject(JSON.parse(JSON.stringify(project)));
    const poses = restored.motion!.scenarios[0].keyframes[0].poses;
    expect(Object.hasOwn(poses, id)).toBe(true);
    expect(poses[id]).toEqual(item.pose3d);
  }
});
