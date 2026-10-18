import { it, expect, beforeAll, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";
import userEvent from "@testing-library/user-event";
import { createProject } from "../model/projects";
import { createProjectRepository } from "../storage/repository";
beforeAll(() => {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    constructor(type: string, props: PointerEventInit = {}) {
      super(type, props);
      this.pointerId = props.pointerId ?? 1;
    }
  }
  window.PointerEvent = TestPointerEvent as typeof PointerEvent;
  SVGElement.prototype.setPointerCapture = () => {};
  SVGElement.prototype.releasePointerCapture = () => {};
  SVGElement.prototype.hasPointerCapture = () => true;
});
const move = (el: Element, x: number, y: number) =>
  fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: 1 });
/** Mount the studio through its async startup boundary. */
async function openStudio() {
  vi.stubGlobal("indexedDB", new IDBFactory());
  render(<App />);
  await screen.findByRole("button", { name: "Select Front radar" });
}
it("groups drag updates into one undo and finishes an outside release", async () => {
  await openStudio();
  fireEvent.click(screen.getByRole("button", { name: "Select Front radar" }));
  const canvas = screen.getByLabelText("Concept canvas");
  const hit = document.querySelector('[data-hit-label="Front radar"]')!;
  fireEvent.pointerDown(hit, {
    clientX: 200,
    clientY: 200,
    pointerId: 1,
    button: 0,
  });
  move(canvas, 220, 200);
  move(canvas, 240, 200);
  fireEvent.pointerUp(canvas, { clientX: 1500, clientY: 200, pointerId: 1 });
  expect(
    screen.getByRole("spinbutton", { name: "X position" }),
  ).not.toHaveValue(508);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByRole("spinbutton", { name: "X position" })).toHaveValue(
    508,
  );
});

it("ignores pointer events from a pointer that does not own the gesture", async () => {
  await openStudio();
  fireEvent.click(screen.getByRole("button", { name: "Select Front radar" }));
  const canvas = screen.getByLabelText("Concept canvas");
  const hit = document.querySelector('[data-hit-label="Front radar"]')!;
  fireEvent.pointerDown(hit, {
    clientX: 200,
    clientY: 200,
    pointerId: 1,
    button: 0,
  });
  // A second finger may hover and lift; only the owning pointer mutates.
  fireEvent.pointerMove(canvas, { clientX: 500, clientY: 500, pointerId: 2 });
  fireEvent.pointerUp(canvas, { clientX: 500, clientY: 500, pointerId: 2 });
  expect(screen.getByRole("spinbutton", { name: "X position" })).toHaveValue(
    508,
  );
  move(canvas, 260, 220);
  fireEvent.pointerUp(canvas, { clientX: 300, clientY: 260, pointerId: 1 });
  expect(
    screen.getByRole("spinbutton", { name: "X position" }),
  ).not.toHaveValue(508);
});
it("cancels an interrupted drag without leaving the next gesture stuck", async () => {
  await openStudio();
  fireEvent.click(screen.getByRole("button", { name: "Select Front radar" }));
  const canvas = screen.getByLabelText("Concept canvas");
  const hit = document.querySelector('[data-hit-label="Front radar"]')!;
  fireEvent.pointerDown(hit, {
    clientX: 200,
    clientY: 200,
    pointerId: 1,
    button: 0,
  });
  move(canvas, 250, 220);
  fireEvent.pointerCancel(canvas, { pointerId: 1 });
  expect(screen.getByRole("spinbutton", { name: "X position" })).toHaveValue(
    508,
  );
  fireEvent.pointerDown(hit, {
    clientX: 200,
    clientY: 200,
    pointerId: 1,
    button: 0,
  });
  move(canvas, 260, 200);
  fireEvent.pointerUp(canvas, { pointerId: 1 });
  expect(
    screen.getByRole("spinbutton", { name: "X position" }),
  ).not.toHaveValue(508);
});
it("places a note and connects source and target clicks", async () => {
  await openStudio();
  const canvas = screen.getByLabelText("Concept canvas");
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
  fireEvent.pointerDown(canvas, {
    clientX: 100,
    clientY: 100,
    pointerId: 1,
    button: 0,
  });
  expect(
    screen.getByRole("textbox", { name: "Note text" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Connect components" }));
  fireEvent.pointerDown(
    document.querySelector('[data-hit-label="Front radar"]')!,
    { pointerId: 1, button: 0 },
  );
  fireEvent.pointerDown(
    document.querySelector('[data-hit-label="Central compute"]')!,
    { pointerId: 1, button: 0 },
  );
  expect(
    screen.getByRole("button", { name: "Select connection 4" }),
  ).toBeInTheDocument();
});

it("commits a pending label before selecting a different canvas component", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  const label = screen.getByRole("textbox", { name: "Component label" });
  await user.clear(label);
  await user.type(label, "Edited radar");
  await user.click(
    document.querySelector('[data-hit-label="Central compute"]')!,
  );
  expect(
    screen.getByRole("button", { name: "Select Edited radar" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(
    screen.getByRole("button", { name: "Select Front radar" }),
  ).toBeInTheDocument();
});
it("starts a drag from the position just committed in the inspector", async () => {
  const user = userEvent.setup();
  await openStudio();
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  const x = screen.getByRole("spinbutton", { name: "X position" });
  await user.clear(x);
  await user.type(x, "700");
  const hit = document.querySelector('[data-hit-label="Front radar"]')!;
  const canvas = screen.getByLabelText("Concept canvas");
  fireEvent.pointerDown(hit, {
    clientX: 200,
    clientY: 200,
    pointerId: 1,
    button: 0,
  });
  move(canvas, 240, 200);
  fireEvent.pointerUp(canvas, { pointerId: 1 });
  expect(Number((x as HTMLInputElement).value)).toBeGreaterThan(700);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(x).toHaveValue(700);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(x).toHaveValue(508);
});
it("offers mount positions after a drop on the platform and Escape keeps free placement", async () => {
  await openStudio();
  const canvas = screen.getByLabelText("Concept canvas");
  fireEvent.drop(canvas, {
    clientX: 500,
    clientY: 350,
    dataTransfer: { getData: () => "camera" },
  });
  const chooser = screen.getByRole("dialog", { name: "Mount Camera" });
  const options = within(chooser)
    .getAllByRole("option")
    .map((o) => o.textContent);
  expect(options).not.toContain("Roof");
  expect(options).toContain("Windshield");
  expect(
    within(chooser).getByRole("button", { name: "Keep free placement" }),
  ).toBeInTheDocument();
  fireEvent.keyDown(chooser, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Mount Camera" })).toBeNull();
  expect(
    screen.getByRole("combobox", {
      name: "Attach component to a mount position",
    }),
  ).toBeInTheDocument();
});
it("mounts a camera through the inspector and detaches back to free placement", async () => {
  await openStudio();
  const canvas = screen.getByLabelText("Concept canvas");
  fireEvent.drop(canvas, {
    clientX: 500,
    clientY: 350,
    dataTransfer: { getData: () => "camera" },
  });
  const chooser = screen.queryByRole("dialog", { name: "Mount Camera" });
  if (chooser) fireEvent.keyDown(chooser, { key: "Escape" });
  const attach = screen.getByRole("combobox", {
    name: "Attach component to a mount position",
  });
  const first = attach.querySelector(
    'option:not([value=""])',
  ) as HTMLOptionElement;
  fireEvent.change(attach, { target: { value: first.value } });
  expect(screen.getByRole("button", { name: /Detach/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Detach/ }));
  expect(screen.queryByRole("button", { name: /Detach/ })).toBeNull();
  expect(
    screen.getByRole("combobox", {
      name: "Attach component to a mount position",
    }),
  ).toBeInTheDocument();
});

it("lets Space activate a focused toolbar button instead of starting canvas pan", async () => {
  const user = userEvent.setup();
  await openStudio();
  const grid = screen.getByRole("button", { name: "Toggle grid" });
  grid.focus();
  expect(grid).toHaveAttribute("aria-pressed", "true");
  await user.keyboard(" ");
  expect(grid).toHaveAttribute("aria-pressed", "false");
  await user.keyboard(" ");
  expect(grid).toHaveAttribute("aria-pressed", "true");
});

it("shows onboarding only while the canvas has no vehicle or placed items", async () => {
  const user = userEvent.setup();
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  const project = createProject("Empty canvas");
  project.vehicle = null;
  const repository = createProjectRepository(factory, localStorage);
  await repository.save(project, null);
  repository.remember(project.id);
  render(<App />);

  expect(await screen.findByLabelText("Start a concept")).toBeVisible();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Vehicle type" }),
    "truck",
  );
  expect(
    screen.getByRole("button", { name: "Select Truck" }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Start a concept")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Side view" }));
  expect(screen.queryByLabelText("Start a concept")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.queryByLabelText("Start a concept")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByLabelText("Start a concept")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Redo" }));
  expect(screen.queryByLabelText("Start a concept")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Undo" }));

  await user.click(screen.getByRole("button", { name: "Add Camera" }));
  expect(
    screen.getByRole("button", { name: "Select Camera" }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Start a concept")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByLabelText("Start a concept")).toBeVisible();
});
