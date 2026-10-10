import { expect, it } from "vitest";
import {
  buildConceptBundle,
  parseConceptBundle,
  referencedModelIds,
} from "./bundle";
import { bytesToBase64Url } from "./share";
import { createProject, makeComponent, makeVehicle } from "../model/projects";
import { registerModel, type StoredModel } from "../assets/modelStore";
import type { Project } from "../model/types";

function glb(bytes = 64): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes, true);
  return buffer;
}

const model: StoredModel = {
  id: "seed-platform",
  name: "Seed platform",
  kind: "vehicle",
  createdAt: "2026-10-10T00:00:00.000Z",
  bytes: glb(),
  sizeBytes: 64,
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
  const { bundle, missing } = await buildConceptBundle(projectWithUploads(), repository);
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
  expect(parsed.models[0].bytes.byteLength).toBe(64);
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
