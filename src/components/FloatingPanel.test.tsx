import { useState } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { FloatingPanel } from "./FloatingPanel";
import { useWorkspace } from "../workspace/useWorkspace";
import type { PanelRect } from "../workspace/panels";

beforeAll(() => {
  class TestPointer extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, props: PointerEventInit = {}) {
      super(type, props);
      this.pointerId = props.pointerId ?? 1;
      this.pointerType = props.pointerType ?? "mouse";
    }
  }
  window.PointerEvent = TestPointer as typeof PointerEvent;
});
afterEach(() => vi.restoreAllMocks());
function Harness({
  bounds = { width: 800, height: 600 },
  snapTargets = [],
}: {
  bounds?: { width: number; height: number };
  snapTargets?: PanelRect[];
} = {}) {
  const [rect, setRect] = useState({ x: 12, y: 12, width: 280, height: 240 });
  const [visible, setVisible] = useState(true),
    [collapsed, setCollapsed] = useState(false);
  return (
    <>
      <FloatingPanel
        id="properties"
        title="Properties"
        icon={null}
        rect={rect}
        bounds={bounds}
        snapTargets={snapTargets}
        visible={visible}
        collapsed={collapsed}
        zIndex={1}
        onRectChange={setRect}
        onHide={() => setVisible(false)}
        onCollapse={() => setCollapsed((v) => !v)}
        onBringForward={() => {}}
      >
        <input aria-label="A property" defaultValue="Draft" />
      </FloatingPanel>
      <output aria-label="Panel rectangle">{JSON.stringify(rect)}</output>
      <button onClick={() => setVisible(true)}>Reopen panel</button>
    </>
  );
}
const rect = () =>
  JSON.parse(screen.getByLabelText("Panel rectangle").textContent!);
const drag = (el: Element, x: number, y: number) => {
  fireEvent.pointerDown(el, {
    pointerId: 1,
    button: 0,
    clientX: 100,
    clientY: 100,
  });
  fireEvent.pointerMove(el, { pointerId: 1, clientX: x, clientY: y });
};

it("commits a title drag once without changing content", () => {
  render(<Harness />);
  const handle = screen.getByRole("button", { name: "Move Properties panel" });
  drag(handle, 150, 125);
  expect(rect().x).toBe(12);
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect()).toEqual({ x: 62, y: 37, width: 280, height: 240 });
  expect(screen.getByLabelText("A property")).toHaveValue("Draft");
});

it("cancels an interrupted drag and permits the next gesture", () => {
  render(<Harness />);
  const handle = screen.getByRole("button", { name: "Move Properties panel" });
  drag(handle, 180, 160);
  fireEvent.pointerCancel(handle, { pointerId: 1 });
  expect(rect().x).toBe(12);
  drag(handle, 125, 120);
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect()).toEqual({ x: 37, y: 32, width: 280, height: 240 });
});

it("cancels a panel gesture when workspace bounds change", () => {
  const view = render(<Harness />);
  const handle = screen.getByRole("button", { name: "Move Properties panel" });
  drag(handle, 180, 160);
  view.rerender(<Harness bounds={{ width: 390, height: 600 }} />);
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect()).toEqual({ x: 12, y: 12, width: 280, height: 240 });
});

it("does not start a title drag from a header control", () => {
  render(<Harness />);
  const control = screen.getByRole("button", { name: "Hide Properties panel" });
  drag(control, 200, 200);
  fireEvent.pointerUp(control, { pointerId: 1 });
  expect(rect()).toEqual({ x: 12, y: 12, width: 280, height: 240 });
});

it("keeps resized panels bounded and usable", () => {
  render(<Harness />);
  const handle = screen.getByRole("button", {
    name: "Resize Properties panel",
  });
  drag(handle, 0, 0);
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect()).toEqual({ x: 12, y: 12, width: 240, height: 160 });
  drag(handle, 9000, 9000);
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect()).toEqual({ x: 12, y: 12, width: 776, height: 576 });
});

it("uses keyboard handles without propagating editor item shortcuts", () => {
  let editorNudges = 0;
  render(
    <div onKeyDown={() => editorNudges++}>
      <Harness />
    </div>,
  );
  fireEvent.keyDown(
    screen.getByRole("button", { name: "Move Properties panel" }),
    { key: "ArrowRight" },
  );
  fireEvent.keyDown(
    screen.getByRole("button", { name: "Resize Properties panel" }),
    { key: "ArrowDown" },
  );
  expect(rect()).toEqual({ x: 28, y: 12, width: 280, height: 256 });
  expect(editorNudges).toBe(0);
});

it("collapses and hides without discarding fields or expanded geometry", () => {
  render(<Harness />);
  fireEvent.change(screen.getByLabelText("A property"), {
    target: { value: "Keep draft" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Collapse Properties panel" }),
  );
  expect(
    screen.queryByRole("button", { name: "Resize Properties panel" }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Expand Properties panel" }),
  );
  expect(rect().height).toBe(240);
  fireEvent.click(
    screen.getByRole("button", { name: "Hide Properties panel" }),
  );
  expect(screen.queryByRole("textbox", { name: "A property" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reopen panel" }));
  expect(screen.getByLabelText("A property")).toHaveValue("Keep draft");
});

it("reopens panels and restores visibility after temporary focus mode", () => {
  const { result } = renderHook(() =>
    useWorkspace({ width: 800, height: 600 }, false),
  );
  act(() => result.current.hide("checks"));
  act(() => result.current.setFocus(true));
  expect(result.current.isVisible("properties")).toBe(false);
  act(() => result.current.setFocus(false));
  expect(result.current.isVisible("properties")).toBe(true);
  expect(result.current.isVisible("checks")).toBe(false);
  act(() => result.current.show("checks"));
  expect(result.current.isVisible("checks")).toBe(true);
});

it("shows only the active compact panel and retains desktop choices", () => {
  const { result, rerender } = renderHook(
    ({ compact }) => useWorkspace({ width: 800, height: 600 }, compact),
    { initialProps: { compact: false } },
  );
  rerender({ compact: true });
  expect(result.current.isVisible("library")).toBe(false);
  act(() => result.current.show("checks"));
  act(() => result.current.show("properties"));
  expect(result.current.isVisible("checks")).toBe(false);
  expect(result.current.isVisible("properties")).toBe(true);
  rerender({ compact: false });
  expect(result.current.isVisible("checks")).toBe(true);
  expect(result.current.isVisible("library")).toBe(true);
});

it("resets core panels and brings an interacted panel forward", () => {
  const { result } = renderHook(() =>
    useWorkspace({ width: 800, height: 600 }, false),
  );
  act(() => result.current.show("assistant"));
  act(() => result.current.hide("properties"));
  act(() => result.current.reset());
  expect(result.current.isVisible("properties")).toBe(true);
  expect(result.current.isVisible("assistant")).toBe(true);
  act(() => result.current.bringForward("checks"));
  expect(result.current.zIndex("checks")).toBeGreaterThan(
    result.current.zIndex("assistant"),
  );
});

it("keeps workspace controls usable when preference writes are blocked", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("full");
  });
  const { result } = renderHook(() =>
    useWorkspace({ width: 800, height: 600 }, false),
  );
  act(() => result.current.hide("library"));
  expect(result.current.isVisible("library")).toBe(false);
  act(() => result.current.show("library"));
  expect(result.current.isVisible("library")).toBe(true);
});

it.each(["Move", "Resize"])(
  "cancels %s pointer gestures with Escape while focus stays outside the panel",
  (mode) => {
    render(<Harness />);
    const outside = screen.getByRole("button", { name: "Reopen panel" });
    outside.focus();
    const handle = screen.getByRole("button", {
      name: `${mode} Properties panel`,
    });
    drag(handle, 180, 160);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(rect()).toEqual({ x: 12, y: 12, width: 280, height: 240 });
    drag(handle, 125, 120);
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(rect()).toEqual(
      mode === "Move"
        ? { x: 37, y: 32, width: 280, height: 240 }
        : { x: 12, y: 12, width: 305, height: 260 },
    );
  },
);
it("dismisses a compact library after insertion while retaining its desktop visibility", () => {
  const { result, rerender } = renderHook(
    ({ compact }) => useWorkspace({ width: 800, height: 600 }, compact),
    { initialProps: { compact: true } },
  );
  act(() => result.current.show("library"));
  act(() => result.current.dismissCompact("library"));
  expect(result.current.isVisible("library")).toBe(false);
  expect(result.current.prefs.panels.library.visible).toBe(true);
  rerender({ compact: false });
  expect(result.current.isVisible("library")).toBe(true);
});

it("previews a snap, commits it only on release, and pulls away independently", () => {
  const target = { x: 400, y: 300, width: 280, height: 240 };
  render(<Harness snapTargets={[target]} />);
  const handle = screen.getByRole("button", { name: "Move Properties panel" });
  const panel = screen.getByRole("region", { name: "Properties" });
  drag(handle, 204, 392);
  expect(panel).toHaveStyle({ left: "110px", top: "300px" });
  expect(rect().x).toBe(12);
  expect(document.querySelector(".panel-snap-guides")).toBeInTheDocument();
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect()).toEqual({ x: 110, y: 300, width: 280, height: 240 });
  expect(document.querySelector(".panel-snap-guides")).toBeNull();
  drag(handle, 70, 100);
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect().x).toBe(80);
  expect(target).toEqual({ x: 400, y: 300, width: 280, height: 240 });
});

it("cancels a snapped preview and clears its guides with Escape", () => {
  render(
    <Harness snapTargets={[{ x: 400, y: 300, width: 280, height: 240 }]} />,
  );
  const handle = screen.getByRole("button", { name: "Move Properties panel" });
  drag(handle, 204, 392);
  expect(document.querySelector(".panel-snap-guides")).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Escape" });
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(rect()).toEqual({ x: 12, y: 12, width: 280, height: 240 });
  expect(document.querySelector(".panel-snap-guides")).toBeNull();
});

it("snaps touch drags and cancels interrupted touches without saving the preview", () => {
  render(
    <Harness snapTargets={[{ x: 400, y: 300, width: 280, height: 240 }]} />,
  );
  const handle = screen.getByRole("button", { name: "Move Properties panel" });
  for (const cancelled of [true, false]) {
    fireEvent.pointerDown(handle, {
      pointerId: 7,
      pointerType: "touch",
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 7,
      pointerType: "touch",
      clientX: 204,
      clientY: 392,
    });
    expect(screen.getByRole("region", { name: "Properties" })).toHaveStyle({
      left: "110px",
      top: "300px",
    });
    if (cancelled)
      fireEvent.pointerCancel(handle, { pointerId: 7, pointerType: "touch" });
    else fireEvent.pointerUp(handle, { pointerId: 7, pointerType: "touch" });
    expect(rect().x).toBe(cancelled ? 12 : 110);
    expect(document.querySelector(".panel-snap-guides")).toBeNull();
  }
});

it("offers only other visible panel edges as snap targets, using collapsed header heights", () => {
  const { result, rerender } = renderHook(
    ({ compact }) => useWorkspace({ width: 1200, height: 900 }, compact),
    { initialProps: { compact: false } },
  );
  act(() => result.current.hide("checks"));
  act(() => result.current.hide("items"));
  act(() => result.current.collapse("properties"));
  expect(result.current.snapTargets("library")).toEqual([
    { x: 908, y: 12, width: 280, height: 48 },
  ]);
  act(() => result.current.show("assistant"));
  expect(result.current.snapTargets("library")).toHaveLength(2);
  act(() => result.current.setFocus(true));
  expect(result.current.snapTargets("library")).toEqual([]);
  act(() => result.current.setFocus(false));
  rerender({ compact: true });
  expect(result.current.snapTargets("assistant")).toEqual([]);
});
