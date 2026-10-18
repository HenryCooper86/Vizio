import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";

const stage = vi.hoisted(() => ({
  update: vi.fn(),
  fit: vi.fn(),
  dispose: vi.fn(),
  setMode: vi.fn(),
  setBoxSelectMode: vi.fn(),
  setCollisionChecking: vi.fn(),
  setSimulationActive: vi.fn(),
  setCollisionBounds: vi.fn(),
  setCollisionIsolation: vi.fn(),
  focusCollision: vi.fn(),
  getCollisionRoots: vi.fn(() => []),
  checkCollisions: vi.fn(() => []),
  screenshot: vi.fn(),
  ready: vi.fn(() => Promise.resolve()),
}));
vi.mock("../spatial/stage", () => ({ createStage: () => stage }));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

/** Mount the studio through its async startup boundary. */
async function boot() {
  vi.stubGlobal("indexedDB", new IDBFactory());
  render(<App />);
  // The studio mounts only after its async startup load resolves.
  await screen.findByRole("button", { name: "Open projects" });
  return { user: userEvent.setup() };
}

it("applies each style to the document with undo and redo", async () => {
  const { user } = await boot();
  const selector = screen.getByRole("combobox", { name: "Visual style" });
  const initial = (selector as HTMLSelectElement).value;
  const alternatives = Array.from(
    (selector as HTMLSelectElement).options,
    (option) => option.value,
  )
    .filter((style) => style !== initial)
    .slice(0, 2);
  for (const style of alternatives) {
    await user.selectOptions(selector, style);
    expect(selector).toHaveValue(style);
  }
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(selector).toHaveValue(alternatives[0]);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(selector).toHaveValue(initial);
  await user.click(screen.getByRole("button", { name: "Redo" }));
  expect(selector).toHaveValue(alternatives[0]);
});

it("retains the chosen style when switching workspaces", async () => {
  const { user } = await boot();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Visual style" }),
    "cad",
  );
  await user.click(screen.getByRole("button", { name: "Open 3D workspace" }));
  const selector = await screen.findByRole(
    "combobox",
    { name: "Visual style" },
    { timeout: 20000 },
  );
  expect(selector).toHaveValue("cad");
  await user.selectOptions(selector, "stylized");
  await user.click(screen.getByRole("button", { name: "Open 2D workspace" }));
  expect(screen.getByRole("combobox", { name: "Visual style" })).toHaveValue(
    "stylized",
  );
});

it("preserves the open storyboard when canvas controls are hidden and restored", async () => {
  const { user } = await boot();
  await user.click(screen.getByRole("button", { name: "Open 3D workspace" }));
  await user.click(
    await screen.findByRole("button", { name: "Present & record" }),
  );
  expect(
    screen.getByRole("region", { name: "Presentation controls" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Panels" }));
  await user.click(screen.getByRole("checkbox", { name: "Canvas tools" }));
  expect(
    screen.queryByRole("region", { name: "Presentation controls" }),
  ).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: "Canvas tools" }));
  expect(
    screen.getByRole("region", { name: "Presentation controls" }),
  ).toBeInTheDocument();
});
