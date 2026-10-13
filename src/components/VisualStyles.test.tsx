import { afterEach, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";

const stage = vi.hoisted(() => ({
  update: vi.fn(),
  fit: vi.fn(),
  dispose: vi.fn(),
  setMode: vi.fn(),
  setGrid: vi.fn(),
  screenshot: vi.fn(),
}));
vi.mock("../spatial/stage", () => ({ createStage: () => stage }));
vi.mock("../assets/VehicleArt", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../assets/VehicleArt")>()),
  VehicleArt: ({ style = "realistic" }: { style?: string }) => (
    <g data-art-style={style} data-art-kind="vehicle" />
  ),
}));
vi.mock("../assets/ComponentArt", () => ({
  ComponentArt: ({ style = "realistic" }: { style?: string }) => (
    <g data-art-style={style} data-art-kind="component" />
  ),
}));
afterEach(() => vi.clearAllMocks());

it("applies each style to canvas, library and inspector with undo and redo", async () => {
  const user = userEvent.setup();
  const { container } = render(<App />);
  const selector = screen.getByRole("combobox", { name: "Visual style" });
  expect(selector).toHaveValue("realistic");
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  for (const style of ["cad", "stylized"]) {
    await user.selectOptions(selector, style);
    for (const region of ["Concept workspace", "Asset library", "Properties"]) {
      const root = screen.getByRole("region", { name: region });
      const artwork = root.querySelectorAll("[data-art-style]");
      expect(artwork.length).toBeGreaterThan(0);
      expect(
        [...artwork].every(
          (art) => art.getAttribute("data-art-style") === style,
        ),
      ).toBe(true);
    }
  }
  await user.click(screen.getByRole("button", { name: "Vehicles 10" }));
  expect(
    within(screen.getByRole("region", { name: "Asset library" })).getAllByRole(
      "button",
    ).length,
  ).toBeGreaterThan(6);
  expect(
    container.querySelectorAll('.vehicle-grid [data-art-style="stylized"]'),
  ).toHaveLength(10);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(selector).toHaveValue("cad");
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(selector).toHaveValue("realistic");
  await user.click(screen.getByRole("button", { name: "Redo" }));
  expect(selector).toHaveValue("cad");
});

it("retains the style when switching workspaces and updates the 3D scene", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Visual style" }),
    "cad",
  );
  await user.click(screen.getByRole("button", { name: "Open 3D workspace" }));
  const selector = await screen.findByRole("combobox", {
    name: "Visual style",
  });
  expect(selector).toHaveValue("cad");
  await waitFor(() =>
    expect(stage.update).toHaveBeenCalledWith(
      expect.objectContaining({ visualStyle: "cad" }),
      null,
      null,
      null,
    ),
  );
  await user.selectOptions(selector, "stylized");
  await waitFor(() =>
    expect(stage.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ visualStyle: "stylized" }),
      null,
      null,
      null,
    ),
  );
  await user.click(screen.getByRole("button", { name: "Open 2D workspace" }));
  expect(screen.getByRole("combobox", { name: "Visual style" })).toHaveValue(
    "stylized",
  );
});

it("preserves the open storyboard when canvas controls are hidden and restored", async () => {
  const user = userEvent.setup();
  render(<App />);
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
