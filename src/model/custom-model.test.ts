import { expect, it } from "vitest";
import { parseProject } from "./schema";
import { createProject, makeComponent, makeVehicle } from "./projects";
import { registerModel } from "../assets/modelStore";

const meta = {
  id: "seed-pod",
  name: "Seed pod",
  kind: "vehicle" as const,
  createdAt: "2026-10-10T00:00:00.000Z",
  sizeBytes: 4096,
};

it("round-trips uploaded-model items and labels them from the registry", () => {
  registerModel(meta);
  const p = createProject("Uploads");
  p.vehicle = makeVehicle("custom", "side", meta.id);
  const part = makeComponent("custom", { x: 0, y: 0 }, meta.id);
  p.items = [part];
  expect(p.vehicle!.customModelId).toBe(meta.id);
  expect(p.vehicle.label).toBe("Seed pod");
  expect(part.label).toBe("Seed pod");
  const restored = parseProject(JSON.parse(JSON.stringify(p)));
  expect(restored.vehicle).toEqual(p.vehicle);
  expect(
    restored.items[0].kind === "component" && restored.items[0].customModelId,
  ).toBe(meta.id);
});

it("requires a model reference on custom assets and forbids it elsewhere", () => {
  registerModel(meta);
  const base = createProject("Validation");
  const bare = makeVehicle("custom", "top");
  expect(bare.customModelId).toBeUndefined();
  expect(() =>
    parseProject({ ...base, vehicle: { ...bare, label: "No model" } }),
  ).toThrow(/reference an uploaded model/);
  expect(() =>
    parseProject({
      ...base,
      items: [
        {
          ...makeComponent("camera", { x: 0, y: 0 }),
          customModelId: meta.id,
        },
      ],
    }),
  ).toThrow(/only reference an uploaded model/);
  // Uploaded names are metadata, not document data: an unregistered id still parses.
  const away = parseProject({
    ...base,
    vehicle: { ...bare, customModelId: "another-device-id" },
  });
  expect(away.vehicle?.label).toBe("Custom model");
});
