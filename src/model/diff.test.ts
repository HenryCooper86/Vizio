import { expect, it } from "vitest";
import { revisionDiff } from "./diff";
import { createProject, makeComponent, makeVehicle } from "./projects";
import type { Project } from "./types";
import { emptyReview } from "./review";
import { initializeSpatial } from "../spatial/layout";
import { parseProject } from "./schema";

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
  expect(revisionDiff(before, before)).toMatchObject({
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

it("reports material edits and resets as presentation changes, ignoring key order", () => {
  const before = createProject("Material revisions");
  const camera = makeComponent("camera", { x: 0, y: 0 });
  before.items = [camera];
  const painted = structuredClone(before);
  const item = painted.items[0];
  if (item.kind !== "component") throw Error("fixture");
  item.materials = {
    body: { preset: "steel", color: "#abcdef", finish: "satin" },
    "finish:metal": { preset: "aluminium" },
  };
  const expected = [
    {
      id: `materials:${camera.id}`,
      category: "presentation",
      kind: "changed",
      text: expect.stringContaining(camera.label),
    },
  ];
  expect(revisionDiff(before, painted).changes).toEqual(expected);
  const reordered = structuredClone(painted);
  const reorderedItem = reordered.items[0];
  if (reorderedItem.kind !== "component") throw Error("fixture");
  reorderedItem.materials = {
    "finish:metal": { preset: "aluminium" },
    body: { finish: "satin", color: "#abcdef", preset: "steel" },
  };
  expect(revisionDiff(painted, reordered).changes).toEqual([]);
  expect(revisionDiff(painted, before).changes).toEqual(expected);
});

it("classifies robot-part material edits as presentation, not pose or physical changes", () => {
  const before = createProject("Part material revisions");
  const robot = makeComponent("humanoid", { x: 0, y: 0 });
  before.items = [robot];
  const after = structuredClone(before);
  const changed = after.items[0];
  if (changed.kind !== "component") throw Error("fixture");
  changed.partMaterials = {
    head: { body: { color: "#cc3377", preset: "steel" } },
  };
  expect(revisionDiff(before, after).changes).toEqual([
    expect.objectContaining({
      id: `materials:${robot.id}`,
      category: "presentation",
    }),
  ]);
  expect(revisionDiff(before, after).poseChanges).toEqual([]);
});

function reviewFixture() {
  const p = createProject("Ride recorder");
  p.vehicle = makeVehicle("car", "top");
  const camera = makeComponent("camera", { x: 0, y: 0 });
  camera.mount = { hostId: p.vehicle.id, mountId: "grille" };
  p.items = [camera, makeComponent("ecu", { x: 200, y: 0 })];
  p.connections = [
    {
      id: "video",
      source: camera.id,
      target: p.items[1].id,
      kind: "data",
      technology: "CAN",
      label: "Video",
      arrow: true,
      color: "#000000",
    },
  ];
  p.review = emptyReview();
  p.review.requirements = [
    {
      id: "record",
      text: "Record footage",
      verification: "Play a file",
      itemIds: [camera.id],
      connectionIds: ["video"],
    },
  ];
  p.review.assumptions = [
    {
      id: "power",
      text: "Enough power",
      status: "assumed",
      evidence: "Runtime unknown",
      itemIds: [camera.id],
      connectionIds: [],
      requirementIds: ["record"],
    },
  ];
  return p;
}

it("describes changes to existing wire endpoints, ports and medium", () => {
  const before = reviewFixture(),
    after = structuredClone(before);
  Object.assign(after.connections[0], {
    technology: "Ethernet",
    sourcePort: "video",
    targetPort: "ethernet",
    source: before.items[1].id,
    target: before.items[0].id,
    arrow: false,
  });
  const diff = revisionDiff(before, after);
  expect(diff.connectionsAdded).toBe(0);
  expect(diff.connectionsRemoved).toBe(0);
  expect(diff.changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        category: "design",
        text: expect.stringMatching(/Video.*medium.*CAN.*Ethernet/),
      }),
      expect.objectContaining({
        text: expect.stringMatching(/Video.*endpoints/),
      }),
      expect.objectContaining({ text: expect.stringMatching(/Video.*ports/) }),
      expect.objectContaining({ text: expect.stringMatching(/Video.*arrow/) }),
    ]),
  );
});

it("distinguishes identically named endpoints and mount hosts across snapshots", () => {
  const before = reviewFixture();
  const first = {
    ...makeComponent("motorcyclehelmet", { x: 0, y: 0 }),
    id: "helmet-a",
    label: "Helmet",
  };
  const second = { ...first, id: "helmet-b", x: 300 };
  before.items.push(first, second);
  before.connections[0].source = first.id;
  const camera = before.items[0];
  if (camera.kind !== "component") throw Error("fixture");
  camera.mount = { hostId: first.id, mountId: "front" };
  const after = structuredClone(before);
  after.connections[0].source = second.id;
  if (after.items[0].kind === "component")
    after.items[0].mount!.hostId = second.id;
  after.items.reverse();
  expect(() => parseProject(before)).not.toThrow();
  expect(() => parseProject(after)).not.toThrow();
  const changes = revisionDiff(before, after).changes;
  expect(changes.find((c) => c.id === "ends:video")?.text).toMatch(
    /Helmet \[helmet-a\].*to Helmet \[helmet-b\]/,
  );
  expect(changes.find((c) => c.id === `mount:${camera.id}`)?.text).toMatch(
    /Helmet \[helmet-a\] \/ front to Helmet \[helmet-b\] \/ front/,
  );
});

it("reports saving or resetting a 3D pose even at the same effective position", () => {
  const before = createProject("Camera position");
  before.vehicle = null;
  before.items = [makeComponent("camera", { x: 100, y: 100 })];
  const saved = initializeSpatial(before);
  expect(revisionDiff(before, saved).changes).toEqual([
    expect.objectContaining({
      category: "layout",
      text: "Camera: 3D pose saved.",
    }),
  ]);
  expect(revisionDiff(saved, before).changes).toEqual([
    expect.objectContaining({
      category: "layout",
      text: "Camera: 3D pose reset to canvas placement.",
    }),
  ]);
});

it("uses authored review text rather than opaque record IDs in summaries", () => {
  const before = reviewFixture(),
    after = structuredClone(before);
  after.review!.requirements[0].verification = "Play the retrieved clip";
  after.review!.assumptions[0].evidence = "Measured on prototype";
  const changes = revisionDiff(before, after).changes;
  expect(changes.find((c) => c.id === "Requirement:record")?.text).toBe(
    "Requirement “Record footage”: verification plan changed.",
  );
  expect(changes.find((c) => c.id === "Assumption:power")?.text).toBe(
    "Assumption “Enough power”: evidence changed.",
  );
});

it("identifies a changed mount anchor and adjustment without detaching", () => {
  const before = reviewFixture(),
    after = structuredClone(before);
  const camera = after.items[0];
  if (camera.kind !== "component") throw Error("fixture");
  camera.mount = {
    hostId: after.vehicle!.id,
    mountId: "roof",
    adjust2d: { dx: 12, dy: 0, rotation: 0 },
  };
  expect(revisionDiff(before, after).mountChanges).toBe(1);
  expect(revisionDiff(before, after).changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        category: "design",
        text: expect.stringMatching(/Camera.*mount.*grille.*roof/),
      }),
    ]),
  );
  const adjusted = structuredClone(after);
  if (adjusted.items[0].kind === "component")
    adjusted.items[0].mount!.adjust2d!.dx = 24;
  expect(revisionDiff(after, adjusted).changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        text: expect.stringMatching(/Camera.*mount offset/),
      }),
    ]),
  );
});

it("distinguishes spatial placement and review edits", () => {
  const before = reviewFixture(),
    after = structuredClone(before);
  after.items[0].pose3d = { x: 2, y: 2, z: 2, rx: 0, ry: 0, rz: 0, scale: 1 };
  after.review!.brief.reviewQuestion = "Where should the camera go?";
  after.review!.requirements[0].verification = "Play a retrieved file";
  after.review!.assumptions[0].status = "documented";
  const changes = revisionDiff(before, after).changes;
  expect(changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        category: "layout",
        text: expect.stringMatching(/Camera.*3D pose/),
      }),
      expect.objectContaining({
        category: "review",
        text: expect.stringMatching(/brief.*review question/i),
      }),
      expect.objectContaining({
        category: "review",
        text: expect.stringMatching(/record.*verification/i),
      }),
      expect.objectContaining({
        category: "review",
        text: expect.stringMatching(/power.*status/i),
      }),
    ]),
  );
});

it("reports requirement allocation changes and added or removed review records", () => {
  const before = reviewFixture(),
    after = structuredClone(before);
  after.review!.requirements[0].itemIds = [after.items[1].id];
  after.review!.requirements.push({
    id: "retrieve",
    text: "Retrieve footage",
    verification: "",
    itemIds: [],
    connectionIds: [],
  });
  after.review!.assumptions = [];
  expect(revisionDiff(before, after).changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        text: expect.stringMatching(/record.*linked items/i),
      }),
      expect.objectContaining({
        kind: "added",
        text: expect.stringMatching(/requirement.*retrieve/i),
      }),
      expect.objectContaining({
        kind: "removed",
        text: expect.stringMatching(/assumption.*power/i),
      }),
    ]),
  );
});

it("reports scene, style and advisory changes instead of calling them movement", () => {
  const before = reviewFixture(),
    after = structuredClone(before);
  after.name = "Revised recorder";
  after.visualStyle = "cad";
  after.advisories = { disabledPacks: ["wiring"] };
  after.presentation = {
    scenes: [
      {
        id: "scene",
        name: "Overview",
        caption: "Ride recorder",
        duration: 5,
        camera: { position: [4, 4, 4], target: [0, 0, 0] },
        explosion: { amount: 0, mode: "assembly" },
        grid: false,
        orbit: false,
      },
    ],
  };
  const changes = revisionDiff(before, after).changes;
  expect(changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        text: expect.stringMatching(/name.*Ride recorder.*Revised recorder/i),
      }),
      expect.objectContaining({
        category: "presentation",
        text: expect.stringMatching(/style.*realistic.*cad/i),
      }),
      expect.objectContaining({ text: expect.stringMatching(/advisory/i) }),
      expect.objectContaining({
        category: "presentation",
        kind: "added",
        text: expect.stringMatching(/scene.*Overview/i),
      }),
    ]),
  );
});

it("ignores metadata, object property order and reordered allocation sets", () => {
  const before = reviewFixture(),
    after = structuredClone(before);
  before.review!.requirements[0].itemIds = before.items.map((i) => i.id);
  after.review!.requirements[0].itemIds = [
    ...before.review!.requirements[0].itemIds,
  ].reverse();
  after.updatedAt = "2026-10-13T10:00:00.000Z";
  after.createdAt = "2026-10-13T09:00:00.000Z";
  if (after.items[0].kind === "component")
    after.items[0].mount = { mountId: "grille", hostId: after.vehicle!.id };
  expect(revisionDiff(before, after).changes).toEqual([]);
  expect(revisionDiff(before, structuredClone(before)).changes).toEqual([]);
});
