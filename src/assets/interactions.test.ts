import { describe, expect, it } from "vitest";
import * as T from "three";
import {
  CONNECTION_KINDS,
  MOUNTS,
  PORTS,
  TECHNOLOGIES,
  findCompatibleMounts,
  hostWithFreeMount,
  mountDefinition,
  hostMounts,
  mountPlacement2d,
  mountPose3d,
  normalizeAngle,
  resolveHost,
} from "./interactions";
import { ASSETS, VEHICLES } from "./catalog";
import { registerModel } from "./modelStore";
import { parseProject } from "../model/schema";
import { createProject, makeComponent, makeVehicle } from "../model/projects";
import type { MountBinding, MountPoint } from "./interactions";
import type { Pose3D } from "../model/types";

const deg = (r: number) => (r * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;

describe("interaction catalog integrity", () => {
  it("keys every mount host by a real asset with unique mount ids", () => {
    const known = new Set([
      // "custom" is the shared uploaded-model asset.
      "custom" as string,
      ...VEHICLES.map((v) => v.id as string),
      ...ASSETS.map((a) => a.id as string),
    ]);
    for (const [host, mounts] of Object.entries(MOUNTS)) {
      expect(known.has(host), `unknown host ${host}`).toBe(true);
      const ids = mounts.map((m) => m.id);
      expect(new Set(ids).size, `duplicate mounts on ${host}`).toBe(ids.length);
      for (const mount of mounts)
        for (const accepted of mount.accepts)
          expect(
            ASSETS.some((a) => a.id === accepted),
            `${host}/${mount.id} accepts unknown ${accepted}`,
          ).toBe(true);
    }
  });

  it("covers vehicles and helmets with mounts", () => {
    for (const id of [
      "car",
      "drone",
      "motorcycle",
      "bicycle",
      "escooter",
      "tricycle",
    ])
      expect(MOUNTS[id].length).toBeGreaterThan(2);
    // Uploaded platforms share the normalized-envelope car layout, so sensors
    // can mount on any custom model.
    expect(MOUNTS.custom.map((m) => m.id)).toEqual([
      "roof",
      "windshield",
      "grille",
      "trunk",
      "mirror-left",
      "mirror-right",
    ]);
    for (const id of ["motorcyclehelmet", "bicyclehelmet", "openfacehelmet"])
      expect(MOUNTS[id].map((m) => m.id)).toEqual([
        "front",
        "top",
        "left",
        "right",
        "rear",
      ]);
  });

  it("mounts components on custom platforms and round-trips the binding", () => {
    const project = createProject("Custom platform");
    project.vehicle = makeVehicle("custom", "top", "seed-platform");
    const camera = makeComponent("camera", { x: 0, y: 0 });
    camera.mount = { hostId: project.vehicle.id, mountId: "grille" };
    project.items = [camera];
    const compatible = findCompatibleMounts(
      project,
      project.vehicle.id,
      "camera",
    );
    expect(compatible.map((m) => m.id)).toContain("roof");
    expect(compatible.map((m) => m.id)).not.toContain("grille");
    const parsed = parseProject(JSON.parse(JSON.stringify(project)));
    expect(parsed.items[0].kind === "component" && parsed.items[0].mount).toEqual(
      camera.mount,
    );
    expect(hostWithFreeMount(project, "lidar")).toBe(project.vehicle.id);
  });

  it("curates mediums for every connection kind and valid ports", () => {
    expect(CONNECTION_KINDS).toHaveLength(5);
    for (const kind of CONNECTION_KINDS)
      expect(TECHNOLOGIES[kind].length, `mediums for ${kind}`).toBeGreaterThan(
        0,
      );
    for (const [asset, ports] of Object.entries(PORTS)) {
      // "custom" is the uploaded-model asset; its ports are defined directly.
      expect(
        asset === "custom" || ASSETS.some((a) => a.id === asset),
        `ports for unknown ${asset}`,
      ).toBe(true);
      const ids = ports.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const port of ports)
        expect(CONNECTION_KINDS).toContain(port.kind);
    }
  });

  it("gives wiring-relevant assets power and data ports", () => {
    expect(PORTS.camera.map((p) => p.id)).toEqual(["power-in", "video"]);
    expect(PORTS.battery[0].kind).toBe("power");
    expect(PORTS.rdkx5.map((p) => p.id)).toContain("ethernet");
  });
});

describe("mount resolution", () => {
  it("resolves the vehicle and component hosts", () => {
    const p = createProject();
    expect(resolveHost(p, p.vehicle!.id)?.asset).toBe("car");
    const wheel = makeComponent("wheel", { x: 0, y: 0 });
    p.items = [wheel];
    expect(resolveHost(p, wheel.id)).toBeNull();
    const helmet = makeComponent("motorcyclehelmet", { x: 100, y: 100 });
    p.items = [helmet];
    expect(resolveHost(p, helmet.id)?.asset).toBe("motorcyclehelmet");
  });

  it("filters compatible mounts by acceptance and occupancy", () => {
    const p = createProject();
    const camera = makeComponent("camera", { x: 0, y: 0 });
    const other = makeComponent("camera", { x: 50, y: 50 });
    const helmet = makeComponent("motorcyclehelmet", { x: 100, y: 100 });
    p.items = [helmet];
    expect(
      findCompatibleMounts(p, helmet.id, "camera").map((m) => m.id),
    ).toEqual(["front", "top", "left", "right", "rear"]);
    camera.mount = { hostId: helmet.id, mountId: "front" };
    other.mount = { hostId: helmet.id, mountId: "top" };
    p.items = [helmet, camera, other];
    expect(
      findCompatibleMounts(p, helmet.id, "camera").map((m) => m.id),
    ).toEqual(["left", "right", "rear"]);
    expect(
      findCompatibleMounts(p, helmet.id, "battery").map((m) => m.id),
    ).toEqual([]);
  });
});

describe("2D mount placement", () => {
  const host = {
    id: "host",
    asset: "motorcyclehelmet",
    x: 100,
    y: 200,
    width: 300,
    height: 200,
    rotation: 0,
  };
  const mount = mountDefinition({ asset: "motorcyclehelmet" }, "front")!;
  const binding: MountBinding = { hostId: "host", mountId: "front" };

  it("places the child center at the scaled side anchor", () => {
    const child = { width: 40, height: 30 };
    const placement = mountPlacement2d(host, child, "component", mount, binding);
    expect(placement.x + child.width / 2).toBeCloseTo(100 + 0.82 * 300);
    expect(placement.y + child.height / 2).toBeCloseTo(200 + 0.42 * 200);
    expect(placement.rotation).toBe(0);
  });

  it("rotates the anchor with the host and applies adjustments", () => {
    const rotated = { ...host, rotation: 90 };
    const adjusted: MountBinding = {
      ...binding,
      adjust2d: { dx: 5, dy: -7, rotation: 10 },
    };
    const child = { width: 40, height: 30 };
    const placement = mountPlacement2d(
      rotated,
      child,
      "component",
      mount,
      adjusted,
    );
    const cx = 100 + 150;
    const cy = 200 + 100;
    const lx = (0.82 - 0.5) * 300;
    const ly = (0.42 - 0.5) * 200;
    expect(placement.x + child.width / 2).toBeCloseTo(cx - ly + 5);
    expect(placement.y + child.height / 2).toBeCloseTo(cy + lx - 7);
    expect(placement.rotation).toBeCloseTo(100);
  });

  it("uses top anchors for vehicle hosts in top view", () => {
    const car = {
      id: "car",
      asset: "car",
      x: 0,
      y: 0,
      width: 220,
      height: 430,
      rotation: 0,
    };
    const roof = mountDefinition({ asset: "car" }, "roof")!;
    const lidar = { width: 62, height: 62 };
    const placement = mountPlacement2d(
      car,
      lidar,
      "top",
      roof,
      { hostId: "car", mountId: "roof" },
    );
    expect(placement.x + 31).toBeCloseTo(110);
    expect(placement.y + 31).toBeCloseTo(430 * 0.47);
  });

  it("normalizes derived rotation into the schema range", () => {
    expect(normalizeAngle(725)).toBeCloseTo(5);
    expect(normalizeAngle(-725)).toBeCloseTo(-5);
  });
});

describe("3D mount pose", () => {
  const mount: MountPoint = {
    id: "probe",
    label: "Probe",
    accepts: [],
    anchor: { top: { x: 50, y: 50 }, side: { x: 50, y: 50 } },
    orientation: { top: 0, side: 0 },
    pose: { x: 0.1, y: 0.2, z: -0.3, rx: 10, ry: -20, rz: 30 },
  };

  it("matches three.js composition for an identity host", () => {
    const host: { pose3d: Pose3D } = {
      pose3d: { x: 1, y: 2, z: 3, rx: 0, ry: 0, rz: 0, scale: 1 },
    };
    const pose = mountPose3d(host.pose3d, 1, mount, {
      hostId: "h",
      mountId: "probe",
    });
    expect(pose.x).toBeCloseTo(1.1);
    expect(pose.y).toBeCloseTo(2.2);
    expect(pose.z).toBeCloseTo(2.7);
    expect(pose.rx).toBeCloseTo(10);
    expect(pose.ry).toBeCloseTo(-20);
    expect(pose.rz).toBeCloseTo(30);
    expect(pose.scale).toBe(1);
  });

  it("matches three.js composition for a rotated, scaled host with adjustment", () => {
    const host: Pose3D = {
      x: 5,
      y: -2,
      z: 1,
      rx: 30,
      ry: 40,
      rz: 50,
      scale: 2,
    };
    const binding: MountBinding = {
      hostId: "h",
      mountId: "probe",
      adjust3d: { x: 0.05, y: 0, z: 0, rx: 0, ry: 0, rz: 5 },
    };
    const pose = mountPose3d(host, 0.5, mount, binding);
    const qHost = new T.Quaternion().setFromEuler(
      new T.Euler(rad(30), rad(40), rad(50), "XYZ"),
    );
    const qMount = new T.Quaternion().setFromEuler(
      new T.Euler(rad(10), rad(-20), rad(30), "XYZ"),
    );
    const qAdjust = new T.Quaternion().setFromEuler(
      new T.Euler(0, 0, rad(5), "XYZ"),
    );
    const offset = new T.Vector3(0.15, 0.2, -0.3).multiplyScalar(2).applyQuaternion(qHost);
    expect(pose.x).toBeCloseTo(5 + offset.x);
    expect(pose.y).toBeCloseTo(-2 + offset.y);
    expect(pose.z).toBeCloseTo(1 + offset.z);
    const composed = qHost.clone().multiply(qMount).multiply(qAdjust);
    const euler = new T.Euler().setFromQuaternion(composed, "XYZ");
    expect(pose.rx).toBeCloseTo(deg(euler.x));
    expect(pose.ry).toBeCloseTo(deg(euler.y));
    expect(pose.rz).toBeCloseTo(deg(euler.z));
    expect(pose.scale).toBe(0.5);
  });

  it("carries a front-mounted part to the forward side of a turned helmet", () => {
    const helmet: Pose3D = {
      x: 0,
      y: 1.5,
      z: 0,
      rx: 0,
      ry: 90,
      rz: 0,
      scale: 1,
    };
    const front = mountDefinition({ asset: "motorcyclehelmet" }, "front")!;
    const pose = mountPose3d(helmet, 1, front, {
      hostId: "h",
      mountId: "front",
    });
    // The forward offset (-Z) rotates to -X under a 90° host yaw.
    expect(pose.x).toBeCloseTo(-0.35 * 0.53, 2);
    expect(pose.z).toBeCloseTo(0, 3);
    expect(pose.y).toBeCloseTo(1.5 + 0.29 * 0.05, 3);
  });
});

describe("3D placement offers", () => {
  it("finds a host with a free compatible mount", () => {
    const p = createProject();
    expect(hostWithFreeMount(p, "camera")).toBe(p.vehicle!.id);
    const helmet = makeComponent("motorcyclehelmet", { x: 0, y: 0 });
    p.items = [helmet];
    p.vehicle = null;
    expect(hostWithFreeMount(p, "camera")).toBe(helmet.id);
    const battery = makeComponent("compactbattery", { x: 0, y: 0 });
    p.items = [helmet, battery];
    const claimed = makeComponent("microcamera", { x: 0, y: 0 });
    claimed.mount = { hostId: helmet.id, mountId: "front" };
    p.items = [helmet, battery, claimed, makeComponent("tof", { x: 0, y: 0 })];
    // Every helmet mount still free for a ToF sensor.
    expect(hostWithFreeMount(p, "tof")).toBe(helmet.id);
  });
});

it("uses a platform's saved mount layout and falls back to shared defaults", () => {
  const modelId = "seed-platform";
  const saved = [
    {
      id: "bow",
      label: "Bow sensor rail",
      accepts: ["camera"],
      anchor: { top: { x: 50, y: 8 }, side: { x: 92, y: 38 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.9, z: -2.2, rx: 0, ry: 0, rz: 0 },
    },
  ];
  registerModel({
    id: modelId,
    name: "Seed",
    kind: "vehicle",
    createdAt: "2026-10-10T00:00:00.000Z",
    sizeBytes: 1,
    mounts: saved as never,
  });
  const project = createProject("Custom platform");
  project.vehicle = makeVehicle("custom", "top", modelId);
  const camera = makeComponent("camera", { x: 0, y: 0 });
  project.items = [camera];
  // The saved layout replaces the shared defaults for this platform only.
  expect(hostMounts(project.vehicle).map((m) => m.id)).toEqual(["bow"]);
  expect(
    findCompatibleMounts(project, project.vehicle.id, "camera").map((m) => m.id),
  ).toEqual(["bow"]);
  expect(findCompatibleMounts(project, project.vehicle.id, "lidar")).toEqual([]);
  camera.mount = { hostId: project.vehicle.id, mountId: "bow" };
  const parsed = parseProject(JSON.parse(JSON.stringify(project)));
  expect(parsed.items[0].kind === "component" && parsed.items[0].mount).toEqual(camera.mount);
  // Bindings to removed mounts stop resolving.
  const stale = { ...project, items: [makeComponent("camera", { x: 0, y: 0 }, undefined)] };
  stale.items[0].mount = { hostId: project.vehicle.id, mountId: "roof" };
  expect(() => parseProject(JSON.parse(JSON.stringify(stale)))).toThrow(/Mount bindings/);
  registerModel({
    id: modelId,
    name: "Seed",
    kind: "vehicle",
    createdAt: "2026-10-10T00:00:00.000Z",
    sizeBytes: 1,
  });
  // Without saved mounts the shared custom layout returns.
  expect(hostMounts({ asset: "custom", customModelId: modelId }).map((m) => m.id)).toContain("roof");
});
