import { expect, it, vi } from "vitest";
import * as T from "three";
import { Box3, Vector3 } from "three";
import {
  CustomModelLibrary,
  normalizeUploadedModel,
  renderModelPreview,
} from "./customModels";
import { vehicleModel, componentModel, disposeObject } from "./models";

function uploadedScene(offset: [number, number, number] = [7, -3, 4], size = 9): T.Group {
  // A deliberately off-origin, oversized mesh like real exports.
  const g = new T.Group();
  g.add(new T.Mesh(new T.BoxGeometry(size, size * 0.6, size * 0.8)));
  g.children[0].position.set(...offset);
  return g;
}

it("grounds, centers, and scales uploads to catalog envelopes", () => {
  for (const kind of ["vehicle", "component"] as const) {
    const normalized = normalizeUploadedModel(uploadedScene(), kind);
    normalized.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(normalized);
    const size = bounds.getSize(new Vector3());
    const target = kind === "vehicle" ? 4.5 : 0.45;
    expect(bounds.min.y).toBeCloseTo(0, 5);
    expect(bounds.min.x).toBeCloseTo(-size.x / 2, 5);
    expect(bounds.min.z).toBeCloseTo(-size.z / 2, 5);
    expect(Math.max(size.x, size.z)).toBeCloseTo(target, 2);
    disposeObject(normalized);
  }
});

it("parses once per model, clones per instance, and remembers misses", async () => {
  const stored = {
    id: "pod",
    name: "Pod",
    kind: "vehicle" as const,
    createdAt: "2026-10-10T00:00:00.000Z",
    bytes: new ArrayBuffer(8),
    sizeBytes: 8,
  };
  const load = vi.fn(async (id: string) => {
    if (id === "missing") throw Error("gone");
    return stored;
  });
  const parse = vi.fn(async () => ({ scene: uploadedScene() }));
  const library = new CustomModelLibrary(
    { load },
    () => ({ parseAsync: parse }) as never,
  );
  expect(library.available("missing")).toBe(true);
  await expect(
    library.load("missing", "vehicle", "#ffffff", "realistic"),
  ).resolves.toBeNull();
  expect(library.available("missing")).toBe(false);
  const first = await library.load("pod", "vehicle", "#ffffff", "realistic");
  const second = await library.load("pod", "vehicle", "#ffffff", "realistic");
  // One repository fetch for "missing" plus one for "pod"; the parse happened once.
  expect(load).toHaveBeenCalledTimes(2);
  expect(parse).toHaveBeenCalledOnce();
  expect(first).not.toBe(second);
  expect(first?.children.length ?? 0).toBeGreaterThan(0);
  disposeObject(first!);
  disposeObject(second!);
  library.dispose();
});

it("falls back to a glyph preview when WebGL is unavailable", async () => {
  expect(
    await renderModelPreview(new ArrayBuffer(8), "component"),
  ).toBeUndefined();
});

it("renders neutral placeholder geometry for custom assets", () => {
  const vehicle = vehicleModel("custom", "#CCD7E1");
  const component = componentModel("custom", "#246BCE");
  for (const model of [vehicle, component]) {
    const size = new Box3().setFromObject(model).getSize(new Vector3());
    expect(
      [size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0),
    ).toBe(true);
  }
  const ground = new Box3().setFromObject(vehicle);
  expect(ground.min.y).toBeGreaterThanOrEqual(-0.015);
  disposeObject(vehicle);
  disposeObject(component);
});
