import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { searchAssets } from "./catalog";
import { ComponentArt } from "./ComponentArt";
import { findCompatibleMounts, hostMounts, portsOf } from "./interactions";
import { createProject, makeComponent, makeVehicle } from "../model/projects";
import { parseProject } from "../model/schema";
import type { ComponentAsset } from "../model/types";
import { poseFor } from "../spatial/layout";
import { runChecks } from "../editor/checks";
import { projectSvg } from "../export/export";
import { applyCommand } from "../editor/commands";

const robots = [
  "humanoid",
  "robotdog",
  "deliveryrobot",
  "trackedrover",
  "robotarm",
] as ComponentAsset[];
const parts = [
  "robotichand",
  "robotgripper",
  "jointactuator",
  "motorcontroller",
  "rotaryencoder",
  "forcetorquesensor",
  "robotbattery",
  "chargingdock",
] as ComponentAsset[];

it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])(
  "moves every nested tool in the same command (reversed=%s, spatial=%s)",
  (reverse, spatial) => {
    const project = createProject("Robot assembly");
    project.vehicle = null;
    const arm = makeComponent("robotarm", { x: 100, y: 100 });
    arm.pose3d = { x: 0, y: 0.525, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
    const sensor = makeComponent("forcetorquesensor", { x: 0, y: 0 });
    const gripper = makeComponent("robotgripper", { x: 0, y: 0 });
    project.items = reverse ? [gripper, sensor, arm] : [arm, sensor, gripper];
    let bound = applyCommand(project, {
      type: "mount",
      id: sensor.id,
      hostId: arm.id,
      mountId: "tool",
    });
    bound = applyCommand(bound, {
      type: "mount",
      id: gripper.id,
      hostId: sensor.id,
      mountId: "tool",
    });
    const moved = applyCommand(
      bound,
      spatial
        ? {
            type: "spatial",
            id: arm.id,
            pose: { ...arm.pose3d, x: 1, y: 0.725, z: 2 },
          }
        : { type: "patch", id: arm.id, patch: { x: 200, y: 150 } },
    );
    for (const id of [sensor.id, gripper.id]) {
      const before = bound.items.find((i) => i.id === id)!;
      const after = moved.items.find((i) => i.id === id)!;
      expect(after.x - before.x).toBeCloseTo(spatial ? 0 : 100);
      expect(after.y - before.y).toBeCloseTo(spatial ? 0 : 50);
      expect(after.pose3d!.x - before.pose3d!.x).toBeCloseTo(spatial ? 1 : 0);
      expect(after.pose3d!.y - before.pose3d!.y).toBeCloseTo(spatial ? 0.2 : 0);
      expect(after.pose3d!.z - before.pose3d!.z).toBeCloseTo(spatial ? 2 : 0);
    }
    expect(parseProject(JSON.parse(JSON.stringify(moved)))).toEqual(moved);
    expect(parseProject(JSON.parse(JSON.stringify(bound)))).toEqual(bound);
  },
);

it("finds robot bodies and parts in their own collection, including robot-dog aliases", () => {
  expect(searchAssets("", "all", "robotics").map((a) => a.id)).toEqual([
    ...robots,
    ...parts,
  ]);
  expect(
    searchAssets("cyber dog", "robots", "robotics").map((a) => a.id),
  ).toEqual(["robotdog"]);
  expect(
    searchAssets("humanoid", "robots", "robotics").map((a) => a.id),
  ).toEqual(["humanoid"]);
  expect(
    searchAssets("gripper", "actuation", "robotics").map((a) => a.id),
  ).toEqual(["robotgripper"]);
  expect(
    searchAssets("", "all", "robotics").every(
      (a) =>
        a.manufacturer === "Generic" && a.description.includes("Illustrative"),
    ),
  ).toBe(true);
});

it("round-trips multiple robots and a mounted sensor without replacing the project platform", () => {
  const project = createProject("Robotics lab");
  project.items = [...robots, ...parts].map((id, n) =>
    makeComponent(id, { x: n * 100, y: 0 }),
  );
  const camera = makeComponent("microcamera", { x: 0, y: 0 });
  camera.mount = { hostId: project.items[0].id, mountId: "head" };
  project.items.push(camera);
  const restored = parseProject(JSON.parse(JSON.stringify(project)));
  expect(restored.items.slice(0, 13)).toEqual(project.items.slice(0, 13));
  expect(restored.items[13]).toMatchObject({
    ...camera,
    x: 52,
    y: 18.200000000000003,
  });
  expect(restored.vehicle).toEqual(project.vehicle);
  const exported = projectSvg(project);
  for (const name of [
    "Humanoid robot",
    "Robot dog",
    "Tracked rover",
    "Robotic arm",
  ])
    expect(exported).toContain(name);
});

it("gives each robot sensor mounts and restricts end-effectors to appropriate tool mounts", () => {
  const project = createProject();
  for (const id of robots) {
    const host = makeComponent(id, { x: 0, y: 0 });
    project.items.push(host);
    expect(
      findCompatibleMounts(project, host.id, "microcamera").length,
      id,
    ).toBeGreaterThan(0);
    expect(
      hostMounts(host).some((m) => m.accepts.includes(id)),
      id,
    ).toBe(false);
  }
  const arm = project.items[4];
  expect(
    findCompatibleMounts(project, arm.id, "robotgripper").map((m) => m.id),
  ).toContain("tool");
  expect(
    findCompatibleMounts(project, project.items[1].id, "robotichand"),
  ).toEqual([]);
});

it("exposes directional power and control connections without claiming specific protocols", () => {
  expect(portsOf("robotbattery")).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "power", direction: "out" }),
    ]),
  );
  expect(portsOf("chargingdock")).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "power", direction: "out" }),
    ]),
  );
  expect(portsOf("motorcontroller")).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "power", direction: "out" }),
      expect.objectContaining({ kind: "control", direction: "out" }),
    ]),
  );
  expect(portsOf("jointactuator")).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "control", direction: "in" }),
    ]),
  );
  for (const id of [...robots, ...parts]) {
    expect(portsOf(id).length, id).toBeGreaterThan(0);
    expect(
      portsOf(id).every((p) => p.technologies === undefined),
      id,
    ).toBe(true);
  }
});

it.each(["realistic", "cad", "stylized"] as const)(
  "renders distinct portable robotics illustrations in %s style",
  (style) => {
    const drawings = [...robots, ...parts].map((asset) =>
      renderToStaticMarkup(
        <svg>
          <ComponentArt asset={asset} color="#e26342" style={style} />
        </svg>,
      ),
    );
    const shapes = drawings.map((markup) => {
      const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
      expect(doc.querySelector("parsererror")).toBeNull();
      expect(doc.querySelector("image")).toBeNull();
      const geometry = [
        ...doc.querySelectorAll("path,rect,circle,ellipse,polygon"),
      ];
      expect(geometry.length).toBeGreaterThan(2);
      expect(doc.querySelector("[data-robot-part-id]")).not.toBeNull();
      return geometry.map((el) => el.outerHTML).join("");
    });
    expect(new Set(shapes).size).toBe(13);
  },
);

it("places robot bodies and charging docks on the ground even beside a vehicle", () => {
  const project = createProject();
  project.vehicle = makeVehicle("car");
  expect(poseFor(makeComponent("humanoid", { x: 0, y: 0 }), project).y).toBe(
    0.825,
  );
  expect(poseFor(makeComponent("robotdog", { x: 0, y: 0 }), project).y).toBe(
    0.29,
  );
  expect(
    poseFor(makeComponent("chargingdock", { x: 0, y: 0 }), project).y,
  ).toBe(0.2);
});

it("does not demand a charging feed while a battery powers a robot, but still checks dock supply", () => {
  const project = createProject();
  const battery = makeComponent("robotbattery", { x: 0, y: 0 });
  const dog = makeComponent("robotdog", { x: 100, y: 0 });
  const dock = makeComponent("chargingdock", { x: 200, y: 0 });
  project.items = [battery, dog, dock];
  project.connections = [
    {
      id: "supply",
      source: battery.id,
      target: dog.id,
      sourcePort: "power-out",
      targetPort: "power-in",
      kind: "power",
      label: "",
      color: "#000000",
      arrow: true,
    },
  ];
  const missing = runChecks(project)
    .filter((f) => f.id.startsWith("power:"))
    .map((f) => f.itemId);
  expect(missing).toEqual([dock.id]);
});
