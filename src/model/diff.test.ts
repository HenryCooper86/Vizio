import { expect, it } from "vitest";
import { revisionDiff } from "./diff";
import { createProject, makeComponent, makeVehicle } from "./projects";
import type { Project } from "./types";

function withExtras(p: Project): Project {
  return { ...p, items: [...p.items] };
}

it("reports added, removed, renamed parts and connection deltas", () => {
  const before = withExtras(createProject("Diff"));
  before.vehicle = makeVehicle("car", "top");
  const kept = makeComponent("camera", { x: 0, y: 0 });
  const removed = makeComponent("radar", { x: 40, y: 0 });
  before.items = [kept, removed];
  before.connections = [
    {
      id: "e1",
      source: kept.id,
      target: removed.id,
      kind: "data",
      label: "",
      arrow: true,
      color: "#000000",
    },
  ];
  const after = withExtras(before);
  after.items = [
    kept,
    { ...removed, label: "Rear radar" },
    makeComponent("lidar", { x: 80, y: 0 }),
  ];
  after.connections = [];
  const diff = revisionDiff(before, after);
  expect(diff.addedComponents).toEqual(["Lidar"]);
  expect(diff.removedComponents).toEqual([]);
  expect(diff.renamedComponents).toEqual([{ from: "Radar", to: "Rear radar" }]);
  expect(diff.connectionsAdded).toBe(0);
  expect(diff.connectionsRemoved).toBe(1);
  expect(diff.platformChanged).toBe(false);
});

it("notices platform swaps and mount changes", () => {
  const before = createProject("A");
  before.vehicle = makeVehicle("car", "top");
  const camera = makeComponent("camera", { x: 0, y: 0 });
  before.items = [camera];
  const after = { ...before, vehicle: makeVehicle("tricycle", "top") };
  const diff = revisionDiff(before, after);
  expect(diff.platformChanged).toBe(true);

  const mounted = {
    ...before,
    items: [
      { ...camera, mount: { hostId: before.vehicle!.id, mountId: "grille" } },
    ],
  } as Project;
  expect(revisionDiff(before, mounted).mountChanges).toBe(1);
  expect(revisionDiff(before, before)).toEqual({
    addedComponents: [],
    removedComponents: [],
    renamedComponents: [],
    mountChanges: 0,
    poseChanges: [],
    connectionsAdded: 0,
    connectionsRemoved: 0,
    platformChanged: false,
  });
});
