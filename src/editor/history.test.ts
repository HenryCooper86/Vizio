import { it, expect } from "vitest";
import { createProject, createStarterProject } from "../model/projects";
import { applyCommand } from "./commands";
import { createHistory, record, undo, redo } from "./history";
it("undoes and redoes deletion including connections", () => {
  const p = createStarterProject(),
    n = applyCommand(p, { type: "delete", id: p.connections[0].source });
  const h = record(createHistory(p), n);
  expect(undo(h).present).toEqual(p);
  expect(redo(undo(h)).present).toEqual(n);
});
it("bounds history and clears redo after an edit", () => {
  let h = createHistory(createProject());
  for (let i = 0; i < 110; i++)
    h = record(h, { ...h.present, name: `Concept ${i}` });
  expect(h.past).toHaveLength(100);
  h = undo(h);
  expect(h.future).toHaveLength(1);
  expect(
    record(h, { ...h.present, name: "New direction" }).future,
  ).toHaveLength(0);
});
