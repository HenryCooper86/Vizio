import { describe, expect, it } from "vitest";
import { createProject, cloneImportedProject } from "./projects";
import { parseProject } from "./schema";
import { applyCommand } from "../editor/commands";
import { createHistory, record, undo } from "../editor/history";
import type { PresentationScene } from "./types";
export const sampleScene = (): PresentationScene => ({
  id: "scene-one",
  name: "Sensor overview",
  caption: "Cameras feed the perception computer.",
  duration: 5,
  camera: { position: [5, 3, 5], target: [0, 1, 0] },
  explosion: { amount: 0.6, mode: "materials" },
  grid: false,
  orbit: false,
});
describe("saved presentation scenes", () => {
  it("accepts old projects without adding presentation data", () => {
    const p = createProject();
    expect(parseProject(p)).toEqual(p);
    expect(parseProject({ ...p, schemaVersion: 1 })).toEqual(p);
  });
  it("round trips views and captions through portable imports", () => {
    const p = { ...createProject(), presentation: { scenes: [sampleScene()] } };
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    const copy = cloneImportedProject(p);
    expect(copy.id).not.toBe(p.id);
    expect(copy.presentation).toEqual(p.presentation);
    expect(parseProject(copy)).toEqual(copy);
  });
  it.each([
    { duration: 0 },
    { duration: 31 },
    { duration: Infinity },
    { name: "" },
    { caption: "x".repeat(501) },
    { camera: { position: [0, 1, 0], target: [0, 1, 0] } },
    { camera: { position: [NaN, 1, 0], target: [0, 0, 0] } },
    { explosion: { amount: 2, mode: "materials" } },
    { explosion: { amount: 0, mode: "unknown" } },
  ])("rejects malformed saved view %j", (patch) => {
    expect(() =>
      parseProject({
        ...createProject(),
        presentation: { scenes: [{ ...sampleScene(), ...patch }] },
      }),
    ).toThrow();
  });
  it("rejects duplicate scene identities and too many scenes", () => {
    const p = createProject();
    const scene = sampleScene();
    expect(() =>
      parseProject({ ...p, presentation: { scenes: [scene, scene] } }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        presentation: { scenes: [{ ...scene, id: p.id }] },
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        presentation: {
          scenes: Array.from({ length: 31 }, (_, i) => ({
            ...scene,
            id: `s${i}`,
          })),
        },
      }),
    ).toThrow();
  });
  it("saves scenes as one undoable command without sharing mutable input", () => {
    const p = createProject();
    const scenes = [sampleScene()];
    const next = applyCommand(p, { type: "setPresentationScenes", scenes });
    expect(next.presentation?.scenes).toEqual(scenes);
    scenes[0].camera.position[0] = 77;
    expect(next.presentation?.scenes[0].camera.position[0]).toBe(5);
    expect(undo(record(createHistory(p), next)).present).toBe(p);
    expect(
      applyCommand(next, {
        type: "setPresentationScenes",
        scenes: next.presentation!.scenes,
      }),
    ).toBe(next);
  });
  it("ignores invalid command input", () => {
    const p = createProject();
    expect(
      applyCommand(p, {
        type: "setPresentationScenes",
        scenes: [{ ...sampleScene(), duration: -1 }],
      }),
    ).toBe(p);
  });
});
describe("revision restoration", () => {
  it("restores a validated snapshot as one undo step while preserving project identity", () => {
    const p = createProject();
    const older = {
      ...p,
      name: "Earlier",
      createdAt: "2020-01-01T00:00:00.000Z",
      presentation: { scenes: [sampleScene()] },
    };
    const next = applyCommand(p, { type: "restoreRevision", project: older });
    expect(next.name).toBe("Earlier");
    expect(next.id).toBe(p.id);
    expect(next.createdAt).toBe(p.createdAt);
    expect(undo(record(createHistory(p), next)).present).toBe(p);
    expect(parseProject(next)).toEqual(next);
  });
  it("rejects another project or a corrupt snapshot", () => {
    const p = createProject();
    expect(
      applyCommand(p, { type: "restoreRevision", project: createProject() }),
    ).toBe(p);
    expect(
      applyCommand(p, { type: "restoreRevision", project: { ...p, name: "" } }),
    ).toBe(p);
  });
});
