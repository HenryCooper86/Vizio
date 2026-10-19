import { expect, it } from "vitest";
import {
  buildAssemblyBundle,
  parseAssemblyBundle,
  type AssemblyBundle,
} from "./assemblyFile";
import { planInsertion, type AssemblyRecipe } from "./recipe";
import { applyCommand } from "../editor/commands";
import { createProject, makeComponent } from "../model/projects";
import type { StoredModel } from "../assets/modelStore";
import { bytesToBase64Url } from "../export/base64url";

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

function podWithBoundaryAndReview() {
  const lidar = makeComponent("lidar", { x: 0, y: 0 });
  const ecu = makeComponent("ecu", { x: 200, y: 0 });
  const recipe: AssemblyRecipe = {
    id: "r-boundary",
    name: "Wired pod",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    items: [lidar, ecu],
    connections: [
      {
        id: "edge-1",
        source: lidar.id,
        target: ecu.id,
        kind: "data",
        sourcePort: "video",
        label: "frames",
        arrow: false,
        color: "#4B5563",
      },
    ],
    groups: [],
    modelIds: [],
    ports: [
      { id: "bp-1", label: "Pod power", itemId: lidar.id, portId: "power-in" },
    ],
    review: {
      requirements: [
        {
          id: "req-1",
          text: "Pod streams frames",
          verification: "Bench replay",
          itemIds: [lidar.id],
          connectionIds: ["edge-1"],
        },
      ],
      assumptions: [],
      functions: [
        {
          id: "fn-1",
          name: "Stream frames",
          input: "Raw frames",
          action: "Package",
          output: "Stream",
          requirementIds: ["req-1"],
          itemIds: [lidar.id],
          connectionIds: [],
        },
      ],
    },
  };
  return recipe;
}

it("round-trips boundary ports and scoped review through a portable file", async () => {
  const recipe = podWithBoundaryAndReview();
  const { bundle } = await buildAssemblyBundle(recipe, repositoryOf([]));
  expect(bundle.ports).toEqual(recipe.ports);
  expect(bundle.review).toEqual(recipe.review);
  const parsed = parseAssemblyBundle(JSON.stringify(bundle));
  expect(parsed.draft.ports).toEqual(recipe.ports);
  expect(parsed.draft.review).toEqual(recipe.review);
});

it("still imports legacy files without boundary ports or review", () => {
  const recipe = podWithBoundaryAndReview();
  const legacy = {
    vizioAssembly: 1 as const,
    name: recipe.name,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
    items: recipe.items,
    connections: recipe.connections,
    groups: [],
    models: [],
  };
  const parsed = parseAssemblyBundle(JSON.stringify(legacy));
  expect(parsed.draft.ports).toBeUndefined();
  expect(parsed.draft.review).toBeUndefined();
});

it("rejects boundary ports and review that do not match the recipe", () => {
  const recipe = podWithBoundaryAndReview();
  const base: AssemblyBundle = {
    vizioAssembly: 1,
    name: recipe.name,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
    items: recipe.items,
    connections: recipe.connections,
    groups: [],
    models: [],
  };
  const phantomPort = structuredClone(base);
  phantomPort.ports = [
    { id: "bp-x", label: "Ghost", itemId: "no-such-item", portId: "power-in" },
  ];
  expect(() => parseAssemblyBundle(JSON.stringify(phantomPort))).toThrow(
    /invalid content/,
  );

  const fakePort = structuredClone(base);
  fakePort.ports = [
    {
      id: "bp-y",
      label: "Invented",
      itemId: recipe.items[0].id,
      portId: "no-such-port",
    },
  ];
  expect(() => parseAssemblyBundle(JSON.stringify(fakePort))).toThrow(
    /invalid content/,
  );

  const danglingLink = structuredClone(base);
  danglingLink.review = {
    requirements: [
      {
        id: "req-x",
        text: "Claims hardware outside the recipe",
        verification: "None",
        itemIds: ["no-such-item"],
        connectionIds: [],
      },
    ],
    assumptions: [],
  };
  expect(() => parseAssemblyBundle(JSON.stringify(danglingLink))).toThrow(
    /invalid content/,
  );
});

it("downgrades imported verified assumptions at insertion without inventing origin", async () => {
  const recipe = podWithBoundaryAndReview();
  const imported: AssemblyRecipe = {
    ...recipe,
    review: {
      requirements: [],
      assumptions: [
        {
          id: "asm-imported-plain",
          text: "Imported with evidence",
          status: "verified",
          evidence: "Foreign bench report",
          evidenceSnapshot: "b".repeat(64),
          requirementIds: [],
          itemIds: [recipe.items[0].id],
          connectionIds: [],
        },
        {
          id: "asm-imported-blank",
          text: "Imported without evidence",
          status: "verified",
          evidence: " ",
          evidenceSnapshot: "c".repeat(64),
          copiedFrom: {
            projectId: "origin-project",
            recordId: "asm-imported-blank",
            status: "verified",
          },
          requirementIds: [],
          itemIds: [recipe.items[0].id],
          connectionIds: [],
        },
      ],
    },
  };
  const { bundle } = await buildAssemblyBundle(imported, repositoryOf([]));
  // The file keeps what it says — the source payload is not rewritten here.
  const parsed = parseAssemblyBundle(JSON.stringify(bundle));
  expect(parsed.draft.review!.assumptions[0].status).toBe("verified");
  expect(parsed.draft.review!.assumptions[0].evidenceSnapshot).toBeTruthy();

  const plan = planInsertion(
    { ...parsed.draft },
    createProject("Target"),
  );
  const review = plan.review!;
  const [plain, blank] = review.assumptions;
  expect(plain.status).toBe("documented"); // evidence text survives
  expect(plain.evidenceSnapshot).toBeUndefined();
  expect(plain.copiedFrom).toBeUndefined(); // unknown origin stays unknown
  expect(blank.status).toBe("assumed");
  expect(blank.evidenceSnapshot).toBeUndefined();
  expect(blank.copiedFrom).toEqual({
    projectId: "origin-project",
    recordId: "asm-imported-blank",
    status: "verified",
  });

  const merged = applyCommand(createProject("Target"), {
    type: "insertAssembly",
    items: plan.items,
    connections: plan.connections,
    groups: plan.groups,
    assemblies: [plan.assembly],
    review: plan.review,
  });
  expect(merged.review?.assumptions.map((a) => a.status)).toEqual([
    "documented",
    "assumed",
  ]);
  for (const assumption of merged.review!.assumptions)
    expect(assumption.evidenceSnapshot).toBeUndefined();
});
