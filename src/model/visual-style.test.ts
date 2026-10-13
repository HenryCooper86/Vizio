import { expect, it } from "vitest";
import { createStarterProject } from "./projects";
import { parseProject } from "./schema";
import { createRepository, parseImport } from "../storage/repository";
import { applyCommand } from "../editor/commands";
import { createHistory, record, redo, undo } from "../editor/history";

it.each(["realistic", "cad", "stylized"] as const)(
  "round-trips %s style through storage and JSON import",
  (visualStyle) => {
    const project = { ...createStarterProject(), visualStyle };
    const repository = createRepository(localStorage);
    const serialized = repository.save(project);
    expect(repository.load(project.id)).toEqual(project);
    expect(parseImport(serialized)).toMatchObject({
      visualStyle,
      schemaVersion: 4,
    });
    expect(parseProject(JSON.parse(serialized))).toEqual(project);
  },
);

it("keeps legacy project serialization and validates the optional style", () => {
  const project = createStarterProject();
  expect(parseProject(project)).toEqual(project);
  expect(parseProject(project)).not.toHaveProperty("visualStyle");
  expect(() =>
    parseProject({ ...project, visualStyle: "watercolor" }),
  ).toThrow();
});

it("changes style without changing layout and supports undo and redo", () => {
  const project = createStarterProject();
  expect(applyCommand(project, { type: "setStyle", style: "realistic" })).toBe(
    project,
  );
  const changed = applyCommand(project, { type: "setStyle", style: "cad" });
  expect(changed.visualStyle).toBe("cad");
  expect(changed.items).toEqual(project.items);
  expect(changed.vehicle).toEqual(project.vehicle);
  expect(changed.connections).toEqual(project.connections);
  expect(applyCommand(changed, { type: "setStyle", style: "cad" })).toBe(
    changed,
  );
  const history = record(createHistory(project), changed);
  expect(undo(history).present).toEqual(project);
  expect(redo(undo(history)).present.visualStyle).toBe("cad");
});
