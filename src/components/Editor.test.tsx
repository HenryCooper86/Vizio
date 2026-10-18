import { it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";
/** Mount the studio through its async startup boundary. */
async function openStudio() {
  vi.stubGlobal("indexedDB", new IDBFactory());
  render(<App />);
  await screen.findByRole("button", { name: "Select Front radar" });
}
it("keeps selected items intact while backspacing a field", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  const input = screen.getByRole("textbox", { name: "Component label" });
  await user.click(input);
  await user.keyboard("{Backspace}");
  expect(input).toBeInTheDocument();
});
it("finds aliases and adds an IVI display", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.type(
    screen.getByRole("searchbox", { name: "Search components" }),
    "infotainment",
  );
  await user.click(screen.getByRole("button", { name: "Add IVI display" }));
  expect(screen.getByRole("textbox", { name: "Component label" })).toHaveValue(
    "IVI display",
  );
});
it("supports keyboard nudges, deletion and undo", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  const x = screen.getByRole("spinbutton", { name: "X position" });
  expect(x).toHaveValue(508);
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(x).toHaveValue(509);
  fireEvent.keyDown(window, { key: "Delete" });
  expect(
    screen.queryByRole("button", { name: "Select Front radar" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(
    screen.getByRole("button", { name: "Select Front radar" }),
  ).toBeInTheDocument();
});

it("keeps a locked selection on Delete and explains why on the canvas", async () => {
  await openStudio();
  fireEvent.click(screen.getByRole("button", { name: "Select Front radar" }));
  fireEvent.click(screen.getByRole("button", { name: "Lock item" }));
  fireEvent.keyDown(window, { key: "Delete" });
  expect(
    screen.getByRole("button", { name: "Select Front radar" }),
  ).toBeInTheDocument();
  const statuses = screen
    .getAllByRole("status")
    .map((node) => node.textContent ?? "");
  expect(
    statuses.some((text) => text.includes("1 locked object was kept")),
  ).toBe(true);
});
it("disables locked vehicle geometry and preserves components through view changes", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(
    screen.getByRole("button", { name: "Select Passenger car" }),
  );
  expect(screen.getByRole("spinbutton", { name: "X position" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Side view" }));
  expect(
    screen.getByRole("button", { name: "Select Front radar" }),
  ).toBeInTheDocument();
});
it("cancels text and numeric drafts with Escape instead of committing them", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  const label = screen.getByRole("textbox", { name: "Component label" });
  await user.clear(label);
  await user.type(label, "Discard me");
  await user.keyboard("{Escape}");
  expect(label).toHaveValue("Front radar");
  expect(
    screen.getByRole("button", { name: "Select Front radar" }),
  ).toBeInTheDocument();
  const x = screen.getByRole("spinbutton", { name: "X position" });
  await user.clear(x);
  await user.type(x, "999");
  await user.keyboard("{Escape}");
  expect(x).toHaveValue(508);
});
it("edits connection kind and medium with stale fields cleared", async () => {
  await openStudio();
  fireEvent.pointerDown(document.querySelector("path[data-hit-id]")!, {
    pointerId: 1,
    button: 0,
  });
  const kind = screen.getByRole("combobox", { name: "Connection kind" });
  expect(kind).toHaveValue("data");
  const medium = screen.getByRole("combobox", { name: "Connection medium" });
  expect(medium).toHaveValue("Ethernet");
  fireEvent.change(kind, { target: { value: "power" } });
  expect(screen.getByRole("combobox", { name: "Connection medium" })).toHaveValue(
    "",
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Connection medium" }), {
    target: { value: "12 V DC" },
  });
  expect(
    screen.getByRole("combobox", { name: "Connection medium" }),
  ).toHaveValue("12 V DC");
});
it(
  "offers the placement card when adding in the 3D workspace",
  { timeout: 30000 },
  async () => {
    await openStudio();
    fireEvent.click(screen.getByRole("button", { name: "Open 3D workspace" }));
    await waitFor(() => expect(screen.getByText("3D concept")).toBeInTheDocument(), {
      timeout: 20000,
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Camera" }));
    const card = await screen.findByRole(
      "dialog",
      { name: "Mount Camera" },
      { timeout: 10000 },
    );
    expect(
      within(card).getAllByRole("option").length,
    ).toBeGreaterThan(0);
    fireEvent.click(within(card).getByRole("button", { name: "Keep free placement" }));
    expect(screen.queryByRole("dialog", { name: "Mount Camera" })).toBeNull();
  },
);
it("lists prototype checks and selects the finding's item", async () => {
  await openStudio();
  const panel = screen.getByLabelText("Prototype checks");
  const warning = within(panel).getAllByRole("button", {
    name: /no power connection/i,
  })[0];
  fireEvent.click(warning);
  expect(
    screen.getByRole("textbox", { name: "Component label" }),
  ).toBeInTheDocument();
});
it("opens the wiring summary from the export menu", async () => {
  await openStudio();
  fireEvent.click(screen.getByRole("button", { name: "Export concept" }));
  fireEvent.click(screen.getByRole("button", { name: /Wiring summary/i }));
  const dialog = await screen.findByRole("dialog", { name: "Wiring summary" });
  expect(within(dialog).getByText(/components \(/i)).toBeInTheDocument();
  expect(
    within(dialog).getByRole("button", { name: "Copy as Markdown" }),
  ).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close dialog" }));
  expect(
    screen.queryByRole("dialog", { name: "Wiring summary" }),
  ).toBeNull();
});

it("mounts the selected part with the M key and reports when nothing fits", async () => {
  const user = userEvent.setup();
  await openStudio();
  // The starter's cameras are free; the roof is taken by the lidar, so M
  // lands the camera on the next free sensor mount (windshield).
  await user.click(screen.getByRole("button", { name: "Select Left camera" }));
  fireEvent.keyDown(window, { key: "m" });
  await waitFor(() =>
    expect(screen.getByText(/Passenger car · Windshield/)).toBeInTheDocument(),
  );
  // Undo frees it again (the mount status disappears; the chooser's option
  // list legitimately still names every free position).
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(document.querySelector(".mount-status")).toBeNull();
  // A part nothing accepts still surfaces a helpful banner instead of silence.
  const mirror = screen.getAllByRole("button", { name: /Add Side mirror/ })[0];
  await user.click(mirror);
  await user.click(screen.getByRole("button", { name: "Select Side mirror" }));
  fireEvent.keyDown(window, { key: "m" });
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(/No free mount/),
  );
});
