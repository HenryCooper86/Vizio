import { expect, it } from "vitest";
import { buildAssemblyBundle, parseAssemblyBundle } from "./assemblyFile";
import type { AssemblyRecipe } from "./recipe";
import { makeComponent } from "../model/projects";
import { bytesToBase64Url } from "../export/base64url";
import type { StoredModel } from "../assets/modelStore";

/** A real minimal glTF 2.0 container: header plus one padded JSON chunk. */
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

const bayMounts = [
  {
    id: "bay",
    label: "Bay",
    accepts: ["lidar" as const],
    anchor: { top: { x: 50, y: 10 }, side: { x: 50, y: 10 } },
    orientation: { top: 0, side: 0 },
    pose: { x: 0, y: 0.5, z: 0, rx: 0, ry: 0, rz: 0 },
  },
];

function model(
  id = "pod-1",
  extras: Record<string, unknown> = {},
): StoredModel {
  const bytes = glb(JSON.stringify({ asset: { version: "2.0" }, extras: id }));
  return {
    id,
    name: "Pod",
    kind: "component",
    createdAt: "2026-10-01T00:00:00.000Z",
    bytes,
    sizeBytes: bytes.byteLength,
    ...extras,
  };
}

function bundleModelRecord(
  m: StoredModel,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: m.id,
    name: m.name,
    kind: m.kind,
    createdAt: m.createdAt,
    sizeBytes: m.sizeBytes,
    bytes: bytesToBase64Url(new Uint8Array(m.bytes)),
    ...overrides,
  };
}

function recipeWithCustomHost(): AssemblyRecipe {
  const host = makeComponent("custom", { x: 0, y: 0 }, "pod-1");
  const child = makeComponent("lidar", { x: 0, y: 0 });
  return {
    id: "r1",
    name: "Custom pod",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    items: [host, child],
    connections: [],
    groups: [],
    modelIds: ["pod-1"],
  };
}

function repositoryOf(models: StoredModel[]) {
  const stored = new Map(models.map((m) => [m.id, m]));
  return {
    load: async (id: string) => {
      const found = stored.get(id);
      if (!found) throw Error("This model is not available on this device.");
      return found;
    },
  };
}

it("embeds referenced model bytes and counts the ones already gone", async () => {
  const stored = model();
  const repository = repositoryOf([stored]);
  const recipe = recipeWithCustomHost();
  const { bundle, missing } = await buildAssemblyBundle(recipe, repository);
  expect(missing).toBe(0);
  expect(bundle.models).toHaveLength(1);
  expect(bundle.models[0].bytes).toBe(
    bytesToBase64Url(new Uint8Array(stored.bytes)),
  );

  // A reference the device can no longer serve is counted, never faked.
  const gone = await buildAssemblyBundle(
    { ...recipe, modelIds: ["pod-1", "pod-2"] },
    repository,
  );
  expect(gone.missing).toBe(1);
  expect(gone.bundle.models).toHaveLength(1);
});

it("round-trips a recipe through a portable file", async () => {
  const stored = model();
  const recipe = recipeWithCustomHost();
  const { bundle } = await buildAssemblyBundle(recipe, repositoryOf([stored]));
  const parsed = parseAssemblyBundle(JSON.stringify(bundle));
  expect(parsed.draft.name).toBe(recipe.name);
  expect(parsed.draft.items).toEqual(recipe.items);
  expect(parsed.draft.modelIds).toEqual(recipe.modelIds);
  expect(parsed.models[0].bytes.byteLength).toBe(stored.bytes.byteLength);
  expect(parsed.models[0].mounts).toBeUndefined();
});

it("resolves custom mounts from the restored model metadata during parsing", () => {
  const recipe = recipeWithCustomHost();
  const host = recipe.items[0];
  const child = recipe.items[1];
  if (child.kind !== "component" || host.kind !== "component")
    throw Error("expected components");
  child.mount = { hostId: host.id, mountId: "bay" };
  const bundle = {
    vizioAssembly: 1 as const,
    name: recipe.name,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
    items: recipe.items,
    connections: [],
    groups: [],
    models: [bundleModelRecord(model(), { mounts: bayMounts })],
  };

  const parsed = parseAssemblyBundle(JSON.stringify(bundle));
  const restoredChild = parsed.draft.items.find((i) => i.id === child.id);
  if (restoredChild?.kind !== "component") throw Error("expected child");
  expect(restoredChild.mount).toEqual({ hostId: host.id, mountId: "bay" });

  // A mount id the restored layout does not offer is corrupt, not coerced.
  const broken = structuredClone(bundle);
  broken.models[0].mounts = [{ ...bayMounts[0], id: "elsewhere" }];
  expect(() => parseAssemblyBundle(JSON.stringify(broken))).toThrow(
    /invalid content/,
  );
});

it("rejects damaged or foreign files with clear errors", () => {
  const recipe = recipeWithCustomHost();
  const good = {
    vizioAssembly: 1 as const,
    name: recipe.name,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
    items: recipe.items,
    connections: [],
    groups: [],
    models: [bundleModelRecord(model())],
  };

  expect(() => parseAssemblyBundle("{not json")).toThrow(/not valid JSON/);
  expect(() =>
    parseAssemblyBundle(JSON.stringify({ vizioBundle: 1, project: {} })),
  ).toThrow(/not a Vizio assembly/);

  const empty = structuredClone(good);
  empty.items = [];
  expect(() => parseAssemblyBundle(JSON.stringify(empty))).toThrow(
    /at least one/,
  );

  const badMagic = structuredClone(good);
  const junk = new Uint8Array(model().bytes);
  junk[0] = 0xff;
  badMagic.models[0].bytes = bytesToBase64Url(junk);
  expect(() => parseAssemblyBundle(JSON.stringify(badMagic))).toThrow(
    /Only binary glTF/,
  );

  const sizeMismatch = structuredClone(good);
  sizeMismatch.models[0].sizeBytes = 8;
  expect(() => parseAssemblyBundle(JSON.stringify(sizeMismatch))).toThrow(
    /does not match its recorded size/,
  );

  const duplicated = structuredClone(good);
  duplicated.models.push({ ...duplicated.models[0] });
  expect(() => parseAssemblyBundle(JSON.stringify(duplicated))).toThrow(
    /duplicate uploaded models/,
  );

  const unknownItemField = structuredClone(good);
  // Test-only field injection: the schema must reject unknown item keys.
  const tainted = unknownItemField.items[0] as Record<string, unknown>;
  tainted.surprise = true;
  expect(() => parseAssemblyBundle(JSON.stringify(unknownItemField))).toThrow(
    /invalid content/,
  );

  const missingModel = structuredClone(good);
  missingModel.models = [];
  expect(() => parseAssemblyBundle(JSON.stringify(missingModel))).toThrow(
    /not included in the file/,
  );

  const extraModel = structuredClone(good);
  extraModel.models.push(bundleModelRecord(model("unused-pod")));
  expect(() => parseAssemblyBundle(JSON.stringify(extraModel))).toThrow(
    /nothing in it uses/,
  );
});

it("rejects unsafe previews and external-resource GLBs in imports", () => {
  const recipe = recipeWithCustomHost();
  const good = {
    vizioAssembly: 1 as const,
    name: recipe.name,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
    items: recipe.items,
    connections: [],
    groups: [],
    models: [bundleModelRecord(model())],
  };

  const remotePreview = structuredClone(good);
  remotePreview.models[0].preview = "https://evil.example/spy.png";
  expect(() => parseAssemblyBundle(JSON.stringify(remotePreview))).toThrow(
    /unsupported preview/,
  );

  const svgPreview = structuredClone(good);
  svgPreview.models[0].preview = "data:image/svg+xml;base64,PHN2Zw==";
  expect(() => parseAssemblyBundle(JSON.stringify(svgPreview))).toThrow(
    /unsupported preview/,
  );

  // An external buffer reference must never reach device storage.
  const external = model();
  external.bytes = glb(
    '{"asset":{"version":"2.0"},"buffers":[{"uri":"scene.bin"}]}',
  );
  const externalBundle = structuredClone(good);
  externalBundle.models[0] = bundleModelRecord(external);
  expect(() => parseAssemblyBundle(JSON.stringify(externalBundle))).toThrow(
    /external files/,
  );

  // An embedded raster preview travels fine.
  const raster = structuredClone(good);
  raster.models[0].preview = "data:image/png;base64,AAA";
  expect(() => parseAssemblyBundle(JSON.stringify(raster))).not.toThrow();
});
