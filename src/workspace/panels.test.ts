import { expect, it } from "vitest";
import {
  clampPanelRect,
  defaultWorkspace,
  readWorkspace,
  saveWorkspace,
} from "./panels";
import { createProject } from "../model/projects";

const bounds = { width: 800, height: 600 };

it("keeps the full panel and its controls inside the workspace", () => {
  expect(
    clampPanelRect({ x: 700, y: 400, width: 280, height: 300 }, bounds),
  ).toEqual({ x: 508, y: 288, width: 280, height: 300 });
  expect(
    clampPanelRect({ x: -50, y: -10, width: 5000, height: 5000 }, bounds),
  ).toEqual({ x: 12, y: 12, width: 776, height: 576 });
});

it("reduces normal size minima when the viewport cannot fit them", () => {
  expect(
    clampPanelRect(
      { x: 900, y: -5, width: 80, height: 60 },
      { width: 180, height: 130 },
    ),
  ).toEqual({ x: 12, y: 12, width: 156, height: 106 });
});

it("recovers nonfinite geometry to a reachable rectangle", () => {
  const rect = clampPanelRect(
    { x: NaN, y: Infinity, width: NaN, height: Infinity },
    bounds,
  );
  expect(rect).toEqual({ x: 12, y: 12, width: 280, height: 240 });
});

it("restores visibility and preferred rectangles without rewriting them for a smaller viewport", () => {
  const prefs = defaultWorkspace(bounds);
  prefs.panels.library.visible = false;
  prefs.panels.properties.rect = { x: 500, y: 200, width: 280, height: 300 };
  expect(saveWorkspace(localStorage, prefs)).toBe(true);
  const before = localStorage.getItem("vizio.workspace.panels.v1");
  const restored = readWorkspace(localStorage, { width: 320, height: 480 });
  expect(restored.panels.library.visible).toBe(false);
  expect(restored.panels.properties.rect).toEqual(prefs.panels.properties.rect);
  expect(
    clampPanelRect(restored.panels.properties.rect, {
      width: 320,
      height: 480,
    }),
  ).toEqual({ x: 28, y: 168, width: 280, height: 300 });
  expect(localStorage.getItem("vizio.workspace.panels.v1")).toBe(before);
});

it.each(["not json", '{"version":2}', '{"version":1,"panels":null}'])(
  "recovers invalid preferences: %s",
  (raw) => {
    localStorage.setItem("vizio.workspace.panels.v1", raw);
    const prefs = readWorkspace(localStorage, bounds);
    expect(prefs.panels.library.visible).toBe(true);
    expect(prefs.panels.assistant.visible).toBe(false);
    expect(prefs.chrome).toEqual({ tools: true, views: true, statusBar: true });
  },
);

it("continues in memory when preference storage is unavailable", () => {
  const blocked = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  } as unknown as Storage;
  const prefs = readWorkspace(blocked, bounds);
  expect(saveWorkspace(blocked, prefs)).toBe(false);
  expect(readWorkspace(null, bounds)).toEqual(defaultWorkspace(bounds));
});

it("stores only workspace fields and leaves the concept untouched", () => {
  const project = createProject();
  const before = JSON.stringify(project);
  const prefs = {
    ...defaultWorkspace(bounds),
    apiKey: "fake-key-never-layout",
    project,
  };
  expect(saveWorkspace(localStorage, prefs)).toBe(true);
  const saved = localStorage.getItem("vizio.workspace.panels.v1")!;
  expect(saved).not.toContain("fake-key-never-layout");
  expect(saved).not.toContain(project.id);
  expect(JSON.stringify(project)).toBe(before);
});
