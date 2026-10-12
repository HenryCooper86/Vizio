import { beforeAll, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Canvas } from "./Canvas";
import { useEditor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import type { Project } from "../model/types";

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
function fixture() {
  const p = createProject();
  p.vehicle = null;
  p.items = [
    {
      ...makeComponent("horizonmono6", { x: 50, y: 80 }),
      id: "a",
      label: "Recorder",
    },
    {
      ...makeComponent("rdkx5", { x: 400, y: 220 }),
      id: "b",
      label: "Compute",
    },
    {
      ...makeComponent("rdkx5", { x: 600, y: 80 }),
      id: "c",
      label: "Spare compute",
    },
  ];
  return p;
}
function Harness({ project = fixture() }: { project?: Project }) {
  const editor = useEditor(project);
  return (
    <>
      <Canvas editor={editor} />
      <button onClick={editor.undo}>Undo</button>
      <button onClick={editor.redo}>Redo</button>
      <button onClick={() => editor.setViewport({ x: 0, y: 0, zoom: 0.2 })}>
        Small viewport
      </button>
      <output data-testid="project">{JSON.stringify(editor.project)}</output>
      <output data-testid="selection">{editor.selection}</output>
      <output data-testid="viewport">{JSON.stringify(editor.viewport)}</output>
    </>
  );
}
const project = () =>
  JSON.parse(screen.getByTestId("project").textContent!) as Project;
const port = (label: string) => screen.getByRole("button", { name: label });
function tap(el: Element) {
  fireEvent.pointerDown(el, { pointerId: 1, button: 0 });
  fireEvent.pointerUp(el, { pointerId: 1, button: 0 });
}
it("connects labeled ports directly and saves the uniquely shared medium in one undo step", () => {
  render(<Harness />);
  const from = port("Recorder · Ethernet");
  const to = port("Compute · Ethernet");
  tap(from);
  expect(screen.getByLabelText("Connection preview")).toBeInTheDocument();
  tap(to);
  expect(project().connections[0]).toMatchObject({
    source: "a",
    sourcePort: "ethernet",
    target: "b",
    targetPort: "ethernet",
    kind: "data",
    technology: "Ethernet",
  });
  expect(screen.queryByLabelText("Connection preview")).toBeNull();
  fireEvent.click(screen.getByText("Undo"));
  expect(project().connections).toHaveLength(0);
  fireEvent.click(screen.getByText("Redo"));
  expect(project().connections).toHaveLength(1);
});
it("supports keyboard connection and leaves unknown mediums unspecified", () => {
  render(<Harness />);
  fireEvent.keyDown(port("Recorder · Vehicle power"), { key: "Enter" });
  fireEvent.keyDown(port("Compute · USB Type-C PD"), { key: "Enter" });
  expect(project().connections[0]).toMatchObject({
    kind: "power",
    sourcePort: "power-in",
    targetPort: "power-in",
  });
  expect(project().connections[0].technology).toBeUndefined();
});
it("cancels a pending connection with Escape without changing the project", () => {
  render(<Harness />);
  tap(port("Recorder · Ethernet"));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByLabelText("Connection preview")).toBeNull();
  expect(project().connections).toHaveLength(0);
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  expect(project().connections).toHaveLength(1);
});
it("does not create a connection when kinds differ", () => {
  render(<Harness />);
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · USB Type-C PD"));
  expect(project().connections).toHaveLength(0);
});
it("reconnects a selected wire end and keeps its ID", () => {
  render(<Harness />);
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  const id = project().connections[0].id;
  tap(screen.getByRole("button", { name: "Reconnect target" }));
  tap(port("Spare compute · Ethernet"));
  expect(project().connections[0]).toMatchObject({
    id,
    source: "a",
    target: "c",
    targetPort: "ethernet",
  });
  fireEvent.click(screen.getByText("Undo"));
  expect(project().connections[0].target).toBe("b");
});
it("connects a captured drag to the port under the pointer", () => {
  render(<Harness />);
  const from = port("Recorder · Ethernet"),
    to = port("Compute · Ethernet");
  const original = document.elementFromPoint;
  document.elementFromPoint = () => to;
  try {
    fireEvent.pointerDown(from, {
      pointerId: 1,
      button: 0,
      clientX: 50,
      clientY: 50,
    });
    fireEvent.pointerMove(screen.getByLabelText("Concept canvas"), {
      pointerId: 1,
      clientX: 300,
      clientY: 200,
    });
    expect(to).toHaveClass("hot");
    fireEvent.pointerUp(screen.getByLabelText("Concept canvas"), {
      pointerId: 1,
      clientX: 300,
      clientY: 200,
    });
    expect(project().connections[0]).toMatchObject({
      source: "a",
      target: "b",
    });
  } finally {
    document.elementFromPoint = original;
  }
});
it("cancels a captured drag on interruption and can start again", () => {
  render(<Harness />);
  fireEvent.pointerDown(port("Recorder · Ethernet"), {
    pointerId: 1,
    button: 0,
  });
  fireEvent.pointerCancel(screen.getByLabelText("Concept canvas"), {
    pointerId: 1,
  });
  expect(screen.queryByLabelText("Connection preview")).toBeNull();
  expect(project().connections).toHaveLength(0);
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  expect(project().connections).toHaveLength(1);
});
it.each(["pointercancel", "Escape"])(
  "waits for the second tap to finish and cancels it on %s",
  (interruption) => {
    render(<Harness />);
    tap(port("Recorder · Ethernet"));
    const target = port("Compute · Ethernet");
    fireEvent.pointerDown(target, { pointerId: 1, button: 0 });
    expect(project().connections).toHaveLength(0);
    if (interruption === "Escape") fireEvent.keyDown(window, { key: "Escape" });
    else fireEvent.pointerCancel(target, { pointerId: 1 });
    fireEvent.pointerUp(target, { pointerId: 1, button: 0 });
    expect(project().connections).toHaveLength(0);
    expect(screen.queryByLabelText("Connection preview")).toBeNull();
    tap(port("Recorder · Ethernet"));
    tap(target);
    expect(project().connections).toHaveLength(1);
  },
);
it("leaves a wire unchanged when the second reconnection tap is cancelled", () => {
  render(<Harness />);
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  const original = project().connections[0];
  fireEvent.keyDown(screen.getByRole("button", { name: "Reconnect target" }), {
    key: "Enter",
  });
  expect(screen.getByLabelText("Connection preview")).toBeInTheDocument();
  const target = port("Spare compute · Ethernet");
  fireEvent.pointerDown(target, { pointerId: 1, button: 0 });
  expect(project().connections[0]).toEqual(original);
  fireEvent.pointerCancel(target, { pointerId: 1 });
  fireEvent.pointerUp(target, { pointerId: 1, button: 0 });
  expect(project().connections[0]).toEqual(original);
  expect(screen.queryByLabelText("Connection preview")).toBeNull();
});
it.each(["Space", "middle button"])(
  "pans a pending connection with %s and can then finish it",
  (control) => {
    render(<Harness />);
    tap(port("Recorder · Ethernet"));
    const canvas = screen.getByLabelText("Concept canvas");
    const before = JSON.parse(screen.getByTestId("viewport").textContent!);
    if (control === "Space")
      fireEvent.keyDown(window, { code: "Space", key: " " });
    fireEvent.pointerDown(canvas, {
      pointerId: 1,
      button: control === "Space" ? 0 : 1,
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 1,
      clientX: 300,
      clientY: 250,
    });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    if (control === "Space")
      fireEvent.keyUp(window, { code: "Space", key: " " });
    const after = JSON.parse(screen.getByTestId("viewport").textContent!);
    expect(after).toMatchObject({ x: before.x + 100, y: before.y + 50 });
    expect(screen.getByLabelText("Connection preview")).toBeInTheDocument();
    expect(project().connections).toHaveLength(0);
    tap(port("Compute · Ethernet"));
    expect(project().connections).toHaveLength(1);
  },
);
it("reconnects with the keyboard without manufacturing a pointer gesture", () => {
  render(<Harness />);
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  const original = SVGElement.prototype.setPointerCapture;
  SVGElement.prototype.setPointerCapture = () => {
    throw new Error("No active pointer for keyboard input");
  };
  try {
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reconnect target" }),
      { key: "Enter" },
    );
    fireEvent.keyDown(port("Spare compute · Ethernet"), { key: "Enter" });
    expect(project().connections[0].target).toBe("c");
  } finally {
    SVGElement.prototype.setPointerCapture = original;
  }
});
it("selects the existing connection when the same ports are connected again", () => {
  render(<Harness />);
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  const first = project().connections[0].id;
  tap(port("Recorder · Ethernet"));
  tap(port("Spare compute · Ethernet"));
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  expect(project().connections).toHaveLength(2);
  expect(screen.getByTestId("selection").textContent).toBe(first);
});
it("treats visible ports as connection controls while the note tool is active", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
  tap(port("Recorder · Ethernet"));
  tap(port("Compute · Ethernet"));
  expect(project().connections).toHaveLength(1);
  expect(project().items).toHaveLength(3);
});
it("separates tiny asset port hit targets at minimum zoom", () => {
  const p = fixture();
  p.items[0] = {
    ...makeComponent("microcamera", { x: 300, y: 200 }),
    id: "a",
    label: "Camera",
    width: 8,
    height: 8,
  };
  render(<Harness project={p} />);
  fireEvent.click(screen.getByText("Small viewport"));
  const x = (name: string) =>
    Number(
      port(name)
        .getAttribute("transform")!
        .match(/translate\(([^ ]+)/)![1],
    );
  // At 20% zoom the 8px asset is 1.6px wide; its controls still need distinct hit areas.
  expect(
    (x("Camera · Sensor data") - x("Camera · Power in")) * 0.2,
  ).toBeGreaterThanOrEqual(28);
});
