import { expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";

/** Mount the studio through its async startup boundary. */
async function openStudio() {
  vi.stubGlobal("indexedDB", new IDBFactory());
  render(<App />);
  await screen.findByRole("button", { name: "Select Front radar" });
}

it("keeps Properties hidden during selection and reopens current fields", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(
    screen.getByRole("button", { name: "Hide Properties panel" }),
  );
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  expect(screen.queryByRole("textbox", { name: "Component label" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Panels" }));
  await user.click(screen.getByRole("checkbox", { name: "Properties" }));
  expect(screen.getByRole("textbox", { name: "Component label" })).toHaveValue(
    "Front radar",
  );
});

it("hides Checks without disabling advisories or changing the engineering report", async () => {
  const user = userEvent.setup();
  await openStudio();
  const warning = within(
    screen.getByLabelText("Prototype checks"),
  ).getAllByRole("button", { name: /no power connection/i })[0].textContent!;
  await user.click(screen.getByRole("button", { name: "Hide Checks panel" }));
  expect(
    screen.queryByRole("button", { name: /prototype findings/ }),
  ).toBeNull();
  await user.click(screen.getByRole("button", { name: "Engineering review" }));
  const report = await screen.findByRole(
    "dialog",
    { name: "Engineering review report" },
    { timeout: 5000 },
  );
  expect(
    within(report).getByRole("heading", { name: `warning: ${warning}` }),
  ).toBeInTheDocument();
});

it("moves a panel without moving the selected component or adding Undo", async () => {
  await openStudio();
  fireEvent.click(screen.getByRole("button", { name: "Select Front radar" }));
  const x = screen.getByRole("spinbutton", { name: "X position" });
  const before = (x as HTMLInputElement).value;
  fireEvent.keyDown(
    screen.getByRole("button", { name: "Move Properties panel" }),
    { key: "ArrowLeft" },
  );
  expect(x).toHaveValue(Number(before));
  expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
});

it.each(["{Delete}", "{Backspace}"])(
  "removes an inserted asset with %s while the library button retains focus",
  async (shortcut) => {
    const user = userEvent.setup();
    await openStudio();
    const add = screen.getByRole("button", { name: "Add Micro IMU" });
    await user.click(add);
    await user.click(screen.getByRole("button", { name: "Keep free placement" }));
    act(() => add.focus());
    expect(add).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "Component label" })).toHaveValue(
      "Micro IMU",
    );
    await user.keyboard(shortcut);
    expect(screen.queryByRole("button", { name: "Select Micro IMU" })).toBeNull();
    await user.keyboard("{Control>}z{/Control}");
    expect(
      screen.getByRole("button", { name: "Select Micro IMU" }),
    ).toBeInTheDocument();
  },
);

it("deletes the focused item-list selection and restores its wiring with Undo", async () => {
  const user = userEvent.setup();
  await openStudio();
  const connections = document.querySelectorAll("path[data-hit-id]").length;
  await user.click(screen.getByRole("button", { name: "Select Central compute" }));
  await user.keyboard("{Delete}");
  expect(screen.queryByRole("button", { name: "Select Central compute" })).toBeNull();
  expect(document.querySelectorAll("path[data-hit-id]")).toHaveLength(0);
  await user.keyboard("{Control>}z{/Control}");
  expect(
    screen.getByRole("button", { name: "Select Central compute" }),
  ).toBeInTheDocument();
  expect(document.querySelectorAll("path[data-hit-id]")).toHaveLength(connections);
});

it("does not delete selection from text fields or panel chrome", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  const label = screen.getByRole("textbox", { name: "Component label" });
  await user.click(label);
  await user.keyboard("{Backspace}");
  expect(label).toHaveValue("Front rada");
  await user.keyboard("{Tab}");
  for (const name of ["Move Properties panel", "Resize Properties panel"]) {
    const handle = screen.getByRole("button", { name });
    act(() => handle.focus());
    await user.keyboard("{Delete}");
    expect(
      screen.getByRole("button", { name: "Select Front rada" }),
    ).toBeInTheDocument();
  }
});

it("restores the chosen workspace after focus mode and chrome hiding", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Hide Checks panel" }));
  await user.click(screen.getByRole("button", { name: "Panels" }));
  await user.click(screen.getByRole("checkbox", { name: "Canvas tools" }));
  expect(screen.queryByRole("toolbar", { name: "Canvas tools" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Focus canvas" }));
  expect(screen.queryByRole("button", { name: "Concept brief" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Restore workspace" }));
  expect(
    screen.getByRole("button", { name: "Concept brief" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Collapse Checks panel" }),
  ).toBeNull();
  expect(screen.queryByRole("toolbar", { name: "Canvas tools" })).toBeNull();
});

it("keeps the desktop library available for repeated component additions and platform selection", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Add Micro camera" }));
  expect(screen.getByRole("region", { name: "Asset library" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Add Micro IMU" }));
  expect(screen.getByRole("region", { name: "Asset library" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Vehicles 10" }));
  await user.click(
    screen.getByRole("button", { name: "Motorcycle" }),
  );
  expect(screen.getByRole("region", { name: "Asset library" })).toBeVisible();
  expect(
    JSON.parse(localStorage.getItem("vizio.workspace.panels.v1")!).panels
      .library.visible,
  ).toBe(true);
});
