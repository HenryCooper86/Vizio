import { expect, it } from "vitest";
import {
  buildConceptBundle,
  parseConceptBundle,
  referencedModelIds,
} from "./bundle";
import { bytesToBase64Url } from "./base64url";
import { createProject, makeComponent, makeVehicle } from "../model/projects";
import {
  registerModel,
  modelMeta,
  forgetModel,
  type StoredModel,
} from "../assets/modelStore";
import type { Project } from "../model/types";

function glb(json = '{"asset":{"version":"2.0"}}'): ArrayBuffer {
  const text = new TextEncoder().encode(json);
  const padding = (4 - (text.length % 4)) % 4;
  const bytes = new Uint8Array(20 + text.length + padding);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, text.length + padding, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(text, 20);
  for (let index = 0; index < padding; index++)
    bytes[20 + text.length + index] = 0x20;
  return bytes.buffer;
}

const modelBytes = glb();
const model: StoredModel = {
  id: "seed-platform",
  name: "Seed platform",
  kind: "vehicle",
  createdAt: "2026-10-10T00:00:00.000Z",
  bytes: modelBytes,
  sizeBytes: modelBytes.byteLength,
};

function projectWithUploads(): Project {
  const p = createProject("Bundle concept");
  p.vehicle = makeVehicle("custom", "top", model.id);
  p.items = [
    makeComponent("camera", { x: 0, y: 0 }),
    makeComponent("custom", { x: 90, y: 0 }, "missing-model"),
  ];
  return p;
}

it("collects every referenced upload id", () => {
  const p = projectWithUploads();
  expect(referencedModelIds(p).sort()).toEqual(["missing-model", model.id]);
});

it("embeds available models and reports the missing ones", async () => {
  const repository = {
    load: async (id: string) => {
      if (id === model.id) return model;
      throw Error("gone");
    },
  };
  const { bundle, missing } = await buildConceptBundle(
    projectWithUploads(),
    repository,
  );
  expect(missing).toBe(1);
  expect(bundle.models).toHaveLength(1);
  expect(bundle.models[0]).toMatchObject({ id: model.id, kind: "vehicle" });
  expect(typeof bundle.models[0].bytes).toBe("string");
});

it("restores a bundle with its project and models", async () => {
  const repository = {
    load: async (id: string) => {
      if (id === model.id) return model;
      throw Error("gone");
    },
  };
  const { bundle } = await buildConceptBundle(projectWithUploads(), repository);
  const parsed = parseConceptBundle(JSON.stringify(bundle));
  expect(parsed.project.vehicle?.asset).toBe("custom");
  expect(parsed.models[0].bytes.byteLength).toBe(modelBytes.byteLength);
  registerModel(parsed.models[0]);
});

it("rejects foreign files, bad records, and size mismatches", () => {
  expect(() => parseConceptBundle("{}")).toThrow(/not a Vizio concept bundle/);
  expect(() => parseConceptBundle("not json")).toThrow(/not valid JSON/);
  const validBytes = bytesToBase64Url(new Uint8Array(glb()));
  expect(() =>
    parseConceptBundle(
      JSON.stringify({
        vizioBundle: 1,
        project: createProject("X"),
        models: [
          {
            id: "m",
            name: "M",
            kind: "component",
            createdAt: "2026-10-10T00:00:00.000Z",
            sizeBytes: 64,
            bytes: "AAAA",
          },
        ],
      }),
    ),
  ).toThrow(/too small|invalid model record|glTF/);
  expect(() =>
    parseConceptBundle(
      JSON.stringify({
        vizioBundle: 1,
        project: createProject("X"),
        models: [
          {
            id: "m",
            name: "M",
            kind: "component",
            createdAt: "2026-10-10T00:00:00.000Z",
            sizeBytes: 32,
            bytes: validBytes,
          },
        ],
      }),
    ),
  ).toThrow(/recorded size/);
});

it("rejects embedded models the concept does not use", () => {
  expect(() =>
    parseConceptBundle(
      JSON.stringify({
        vizioBundle: 1,
        project: createProject("Plain"),
        models: [
          {
            id: "m",
            name: "Smuggled",
            kind: "component",
            createdAt: "2026-10-10T00:00:00.000Z",
            sizeBytes: modelBytes.byteLength,
            bytes: bytesToBase64Url(new Uint8Array(modelBytes)),
          },
        ],
      }),
    ),
  ).toThrow(/does not use/);
});

it("round-trips a mounted part against the bundle's custom mounts without changing the device registry", async () => {
  const platform: StoredModel = {
    ...model,
    id: "portable-mount-probe",
    mounts: [
      {
        id: "sensor-bench",
        label: "Sensor bench",
        accepts: ["camera"],
        anchor: { top: { x: 50, y: 50 }, side: { x: 50, y: 50 } },
        orientation: { top: 0, side: 0 },
        pose: { x: 0, y: 0.8, z: 0, rx: 0, ry: 0, rz: 0 },
      },
    ],
  };
  forgetModel(platform.id);
  const p = createProject("Mounted bundle");
  p.vehicle = makeVehicle("custom", "top", platform.id);
  const camera = makeComponent("camera", { x: 0, y: 0 });
  camera.mount = { hostId: p.vehicle.id, mountId: "sensor-bench" };
  p.items = [camera];
  const { bundle } = await buildConceptBundle(p, {
    load: async () => platform,
  });
  const parsed = parseConceptBundle(JSON.stringify(bundle));
  expect(parsed.models[0].mounts?.[0].id).toBe("sensor-bench");
  expect(parsed.project.items[0]).toMatchObject({
    mount: { mountId: "sensor-bench" },
  });
  expect(modelMeta(platform.id)).toBeNull();
});

it("rejects malformed custom mount metadata before importing a bundle", async () => {
  const p = createProject();
  p.vehicle = makeVehicle("custom", "top", model.id);
  const { bundle } = await buildConceptBundle(p, { load: async () => model });
  bundle.models[0].mounts = [
    { id: "broken", pose: { x: Infinity } },
  ] as unknown as NonNullable<StoredModel["mounts"]>;
  expect(() => parseConceptBundle(JSON.stringify(bundle))).toThrow(/mount/i);
});
it("uses bundled mount geometry despite conflicting destination metadata", async () => {
  const mounts: NonNullable<StoredModel["mounts"]> = [
    {
      id: "front",
      label: "Source geometry",
      accepts: ["camera"],
      anchor: { top: { x: 15, y: 25 }, side: { x: 15, y: 25 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.7, z: 0, rx: 0, ry: 0, rz: 0 },
    },
  ];
  const platform = { ...model, id: "conflicting-platform", mounts };
  registerModel({
    ...platform,
    mounts: [
      {
        ...mounts[0],
        label: "Destination geometry",
        anchor: { top: { x: 90, y: 90 }, side: { x: 90, y: 90 } },
      },
    ],
  });
  const p = createProject();
  p.vehicle = makeVehicle("custom", "top", platform.id);
  const camera = makeComponent("camera", { x: 0, y: 0 });
  camera.mount = { hostId: p.vehicle.id, mountId: "front" };
  p.items = [camera];
  const { bundle } = await buildConceptBundle(p, {
    load: async () => platform,
  });
  const parsed = parseConceptBundle(JSON.stringify(bundle));
  expect(parsed.project.items[0].x).toBeCloseTo(
    p.vehicle.x + p.vehicle.width * 0.15 - camera.width / 2,
  );
  expect(modelMeta(platform.id)?.mounts?.[0].label).toBe(
    "Destination geometry",
  );
  forgetModel(platform.id);
});
it("round-trips the editor's Add mount defaults and mounts outside the normalized platform envelope", async () => {
  const platform: StoredModel = {
    ...model,
    id: "outside-envelope",
    mounts: [
      {
        id: "mount-extra",
        label: "New mount",
        accepts: ["camera"],
        anchor: { top: { x: 50, y: 50 }, side: { x: 50, y: -30 } },
        orientation: { top: 0, side: 0 },
        pose: { x: 0, y: 1.2, z: 0, rx: 0, ry: 0, rz: 0 },
      },
      {
        id: "edge-mount",
        label: "Outside mount",
        accepts: ["camera"],
        anchor: { top: { x: 675, y: -308 }, side: { x: 467, y: -617 } },
        orientation: { top: 0, side: 0 },
        pose: { x: 10, y: 10, z: -10, rx: 0, ry: 0, rz: 0 },
      },
    ],
  };
  const p = createProject();
  p.vehicle = makeVehicle("custom", "top", platform.id);
  const camera = makeComponent("camera", { x: 0, y: 0 });
  camera.mount = { hostId: p.vehicle.id, mountId: "mount-extra" };
  p.items = [camera];
  const { bundle } = await buildConceptBundle(p, {
    load: async () => platform,
  });
  expect(parseConceptBundle(JSON.stringify(bundle)).models[0].mounts).toEqual(
    platform.mounts,
  );
});
