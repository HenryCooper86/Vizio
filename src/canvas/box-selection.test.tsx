import { expect, it, beforeAll } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { useState } from "react";
import {
  useEditor,
  type Editor,
  type RemovalFeedback,
} from "../editor/useEditor";
import { createProject, makeComponent, makeNote } from "../model/projects";
import type { Connection, Project } from "../model/types";
import { Canvas } from "./Canvas";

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

/**
 * Real editor driving a real Canvas with screen coordinates equal to the
 * world. The editor lives above the Canvas so unmounting the canvas — a
 * view switch — can be observed on a still-alive editor, as in the app.
 */
function studio(project: Project): {
  editor: Editor;
  unmountCanvas: () => void;
} {
  const handle = {} as {
    editor: Editor;
    unmountCanvas: () => void;
  };
  function Workspace() {
    const editor = useEditor(project);
    const [mounted, setMounted] = useState(true);
    handle.editor = editor;
    handle.unmountCanvas = () => setMounted(false);
    return mounted ? <Canvas editor={editor} /> : null;
  }
  render(<Workspace />);
  act(() => handle.editor.setViewport({ x: 0, y: 0, zoom: 1 }));
  return handle;
}

function concept() {
  const p = createProject("Marquee");
  p.vehicle = null;
  const camera = makeComponent("camera", { x: 100, y: 100 }),
    ecu = makeComponent("ecu", { x: 300, y: 100 }),
    battery = makeComponent("battery", { x: 500, y: 100 }),
    note = makeNote({ x: 100, y: 320 });
  Object.assign(camera, { width: 60, height: 40 });
  Object.assign(ecu, { width: 80, height: 60 });
  Object.assign(battery, { width: 84, height: 58 });
  p.items = [camera, ecu, battery, note];
  return { p, camera, ecu, battery, note };
}

const surface = () => screen.getByLabelText("Concept canvas");
const marqueeRect = () => document.querySelector('[data-marquee="true"]');
const down = (x: number, y: number, props = {}) =>
  fireEvent.pointerDown(surface(), {
    clientX: x,
    clientY: y,
    button: 0,
    pointerId: 1,
    ...props,
  });
const drag = (x: number, y: number, props = {}) =>
  fireEvent.pointerMove(surface(), {
    clientX: x,
    clientY: y,
    pointerId: 1,
    ...props,
  });
const up = (x: number, y: number, props = {}) =>
  fireEvent.pointerUp(surface(), {
    clientX: x,
    clientY: y,
    button: 0,
    pointerId: 1,
    ...props,
  });
function rectangle(x1: number, y1: number, x2: number, y2: number, props = {}) {
  down(x1, y1, props);
  drag(x2, y2);
  up(x2, y2, props);
}
function clickItem(label: string) {
  const hit = document.querySelector(`[data-hit-label="${label}"]`)!;
  fireEvent.pointerDown(hit, { button: 0, pointerId: 1 });
  fireEvent.pointerUp(hit, { button: 0, pointerId: 1 });
}

it("selects whole assets in either drag direction, showing the marquee only while dragging", () => {
  const { p, camera, ecu } = concept();
  const box = studio(p);
  down(90, 90);
  drag(150, 120);
  expect(marqueeRect()).toBeTruthy();
  up(200, 150);
  expect(marqueeRect()).toBeNull();
  expect(box.editor.selectedIds).toEqual([camera.id]);
  // Right to left over the camera and the compute unit.
  rectangle(400, 200, 90, 90);
  expect(box.editor.selectedIds).toEqual([camera.id, ecu.id]);
});

it("matches assets through zoom and pan", () => {
  const { p, camera } = concept();
  const box = studio(p);
  act(() => box.editor.setViewport({ x: 100, y: 50, zoom: 2 }));
  // The camera occupies world (100..160, 100..140) → screen (300..420, 250..330).
  rectangle(310, 260, 410, 320);
  expect(box.editor.selectedIds).toEqual([camera.id]);
});

it("selects the robot root and clears the part selection when the rectangle touches a limb", () => {
  const p = createProject();
  const robot = makeComponent("humanoid", { x: 100, y: 100 });
  robot.id = "robot";
  p.vehicle = null;
  p.items = [robot];
  const box = studio(p);
  const hand = document.querySelector(
    '[data-item-id="robot"] [data-robot-part-id="left-hand"]',
  )!;
  fireEvent.pointerDown(hand, { button: 0, pointerId: 1 });
  expect(box.editor.partSelection?.partId).toBe("left-hand");
  rectangle(50, 50, 400, 500);
  expect(box.editor.selectedIds).toEqual(["robot"]);
  expect(box.editor.partSelection).toBeNull();
});

it("Shift unions the rectangle without toggling prior roots off", () => {
  const { p, camera, ecu } = concept();
  const box = studio(p);
  clickItem("Camera");
  expect(box.editor.selectedIds).toEqual([camera.id]);
  rectangle(90, 90, 400, 200, { shiftKey: true });
  expect(box.editor.selectedIds).toEqual([camera.id, ecu.id]);
  // Without Shift the same rectangle replaces the selection.
  rectangle(90, 90, 400, 200);
  expect(box.editor.selectedIds).toEqual([camera.id, ecu.id]);
  rectangle(280, 90, 400, 200);
  expect(box.editor.selectedIds).toEqual([ecu.id]);
});

it("clears on a blank click or an empty rectangle, but not with Shift", () => {
  const { p, camera } = concept();
  const box = studio(p);
  clickItem("Camera");
  rectangle(620, 40, 700, 150);
  expect(box.editor.selectedIds).toEqual([]);
  clickItem("Camera");
  down(700, 600);
  up(700, 600);
  expect(box.editor.selectedIds).toEqual([]);
  clickItem("Camera");
  rectangle(620, 40, 700, 150, { shiftKey: true });
  expect(box.editor.selectedIds).toEqual([camera.id]);
});

it("treats movements below the 4px threshold as a click", () => {
  const { p, camera } = concept();
  const box = studio(p);
  clickItem("Camera");
  expect(box.editor.selectedIds).toEqual([camera.id]);
  down(700, 600);
  drag(702, 600);
  drag(703, 602);
  expect(marqueeRect()).toBeNull();
  up(703, 602);
  expect(box.editor.selectedIds).toEqual([]);
  // Exactly four pixels crosses the threshold and becomes a rectangle.
  down(700, 600);
  drag(704, 600);
  expect(marqueeRect()).toBeTruthy();
  up(704, 600);
  expect(box.editor.selectedIds).toEqual([]);
});

it("selects locked assets whole while deletion protection stays intact", () => {
  const { p, camera } = concept();
  camera.locked = true;
  const box = studio(p);
  rectangle(90, 90, 200, 150);
  expect(box.editor.selectedIds).toEqual([camera.id]);
  const outcome: { feedback: RemovalFeedback | null } = { feedback: null };
  act(() => {
    outcome.feedback = box.editor.removeSelection();
  });
  expect(outcome.feedback?.keptLocked).toBe(1);
  expect(box.editor.project.items.some((i) => i.id === camera.id)).toBe(true);
});

it("includes the vehicle platform in the rectangle", () => {
  const p = createProject();
  p.items = [];
  Object.assign(p.vehicle!, { x: 430, y: 160, width: 200, height: 100 });
  const box = studio(p);
  rectangle(450, 170, 500, 200);
  expect(box.editor.selectedIds).toEqual([p.vehicle!.id]);
});

it("includes notes in the rectangle", () => {
  const { p, note } = concept();
  const box = studio(p);
  rectangle(110, 330, 200, 420);
  expect(box.editor.selectedIds).toEqual([note.id]);
});

it("matches rotated assets by their rotated bounds", () => {
  const p = createProject();
  p.vehicle = null;
  const camera = makeComponent("camera", { x: 200, y: 200 });
  Object.assign(camera, { width: 60, height: 40, rotation: 90 });
  p.items = [camera];
  const box = studio(p);
  // Rotated by 90° the envelope is (210..250, 190..250); the probe sits
  // inside it but outside the unrotated box (200..260, 200..240).
  rectangle(212, 244, 218, 250);
  expect(box.editor.selectedIds).toEqual([camera.id]);
  rectangle(150, 150, 160, 160);
  expect(box.editor.selectedIds).toEqual([]);
});

it("Escape and cancelled drags preserve the selection and the next drag still works", () => {
  const { p, camera, ecu } = concept();
  const box = studio(p);
  clickItem("Camera");
  down(250, 60);
  drag(400, 200);
  expect(marqueeRect()).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(marqueeRect()).toBeNull();
  up(400, 200);
  expect(box.editor.selectedIds).toEqual([camera.id]);
  down(250, 60);
  drag(400, 200);
  fireEvent.pointerCancel(surface(), { pointerId: 1 });
  // A stray release after the cancel must not commit the old rectangle.
  up(400, 200);
  expect(box.editor.selectedIds).toEqual([camera.id]);
  expect(box.editor.partSelection).toBeNull();
  rectangle(280, 90, 400, 200);
  expect(box.editor.selectedIds).toEqual([ecu.id]);
});

it("ignores foreign pointers while a marquee is active", () => {
  const { p, camera } = concept();
  const box = studio(p);
  down(90, 90);
  drag(150, 120);
  fireEvent.pointerMove(surface(), {
    clientX: 500,
    clientY: 500,
    pointerId: 2,
  });
  fireEvent.pointerUp(surface(), { clientX: 500, clientY: 500, pointerId: 2 });
  expect(box.editor.selectedIds).toEqual([]);
  up(150, 120);
  expect(box.editor.selectedIds).toEqual([camera.id]);
});

it("keeps middle-button and Space drags as pan", () => {
  const { p } = concept();
  const box = studio(p);
  fireEvent.pointerDown(surface(), {
    button: 1,
    pointerId: 1,
    clientX: 200,
    clientY: 200,
  });
  drag(300, 260);
  up(300, 260);
  expect(box.editor.viewport).toEqual({ x: 100, y: 60, zoom: 1 });
  expect(marqueeRect()).toBeNull();
  fireEvent.keyDown(window, { code: "Space" });
  down(100, 100);
  drag(160, 140);
  up(160, 140);
  fireEvent.keyUp(window, { code: "Space" });
  expect(box.editor.viewport).toEqual({ x: 160, y: 100, zoom: 1 });
  expect(box.editor.selectedIds).toEqual([]);
});

it("records no undo entry for a selection; delete then undo restores assets and links", () => {
  const p = createProject();
  p.vehicle = null;
  const lidar = makeComponent("lidar", { x: 100, y: 100 }),
    ecu = makeComponent("ecu", { x: 300, y: 100 });
  p.items = [lidar, ecu];
  const wire: Connection = {
    id: "wire",
    source: lidar.id,
    target: ecu.id,
    kind: "data",
    label: "",
    arrow: true,
    color: "#8499AB",
  };
  p.connections = [wire];
  const box = studio(p);
  rectangle(90, 90, 400, 200);
  expect(box.editor.selectedIds).toEqual([lidar.id, ecu.id]);
  expect(box.editor.canUndo).toBe(false);
  act(() => {
    box.editor.removeSelection();
  });
  expect(box.editor.project.items).toHaveLength(0);
  expect(box.editor.project.connections).toHaveLength(0);
  act(() => {
    box.editor.undo();
  });
  expect(box.editor.project.items.map((i) => i.id)).toEqual([lidar.id, ecu.id]);
  expect(box.editor.project.connections.map((e) => e.id)).toEqual(["wire"]);
});

it("commits a marquee whose move and release land in the same frame", () => {
  const { p, camera, ecu } = concept();
  const box = studio(p);
  down(90, 90);
  // No render happens between the final move and the release; the committed
  // rectangle must still reflect where the pointer actually stopped.
  act(() => {
    fireEvent.pointerMove(surface(), {
      clientX: 400,
      clientY: 200,
      pointerId: 1,
    });
    fireEvent.pointerUp(surface(), {
      clientX: 400,
      clientY: 200,
      pointerId: 1,
    });
  });
  expect(box.editor.selectedIds).toEqual([camera.id, ecu.id]);
  expect(marqueeRect()).toBeNull();
});

it("honors a release that lands past the last pointer move", () => {
  const { p, camera, ecu } = concept();
  const box = studio(p);
  // The marquee appears for the short move, but the committed rectangle must
  // still reach the release point rather than stopping at the last move.
  down(90, 90);
  drag(150, 120);
  expect(marqueeRect()).toBeTruthy();
  up(400, 200);
  expect(marqueeRect()).toBeNull();
  expect(box.editor.selectedIds).toEqual([camera.id, ecu.id]);
});

it("commits a rectangle for a press and release with no move in between", () => {
  const { p, camera, ecu } = concept();
  const box = studio(p);
  down(90, 90);
  up(400, 200);
  expect(box.editor.selectedIds).toEqual([camera.id, ecu.id]);
});

it("Escape cancels an active marquee even while a toolbar button keeps focus", () => {
  const { p, camera, ecu } = concept();
  const box = studio(p);
  clickItem("Camera");
  const toggle = screen.getByRole("button", { name: "Toggle grid" });
  toggle.focus();
  down(250, 60);
  drag(400, 200);
  expect(marqueeRect()).toBeTruthy();
  fireEvent.keyDown(toggle, { key: "Escape" });
  expect(marqueeRect()).toBeNull();
  up(400, 200);
  expect(box.editor.selectedIds).toEqual([camera.id]);
  rectangle(280, 90, 400, 200);
  expect(box.editor.selectedIds).toEqual([ecu.id]);
});

it("unmounting mid-marquee releases ownership without touching the selection", () => {
  const { p, camera } = concept();
  const box = studio(p);
  clickItem("Camera");
  down(250, 60);
  drag(400, 200);
  expect(box.editor.isGesturing).toBe(true);
  act(() => box.unmountCanvas());
  expect(box.editor.isGesturing).toBe(false);
  expect(box.editor.selectedIds).toEqual([camera.id]);
  // Ownership is truly released: the editor accepts commands again.
  let added: Project | undefined;
  act(() => {
    added = box.editor.dispatch({
      type: "add",
      item: makeNote({ x: 0, y: 0 }),
    });
  });
  expect(added?.items).toHaveLength(p.items.length + 1);
  expect(box.editor.canUndo).toBe(true);
});

it("a second pointer cannot open a marquee over an item drag in progress", () => {
  const { p, camera } = concept();
  const box = studio(p);
  const hit = document.querySelector('[data-hit-label="Camera"]')!;
  fireEvent.pointerDown(hit, {
    button: 0,
    pointerId: 1,
    clientX: 120,
    clientY: 120,
  });
  // A touch on blank canvas while the mouse drag owns the gesture.
  down(250, 60, { pointerId: 2 });
  drag(400, 200, { pointerId: 2 });
  up(400, 200, { pointerId: 2 });
  expect(marqueeRect()).toBeNull();
  expect(box.editor.selectedIds).toEqual([camera.id]);
  fireEvent.pointerMove(surface(), {
    clientX: 220,
    clientY: 160,
    pointerId: 1,
  });
  fireEvent.pointerUp(surface(), {
    clientX: 220,
    clientY: 160,
    pointerId: 1,
  });
  // The owning pointer's drag completed normally and landed in history.
  expect(
    box.editor.project.items.find((i) => i.id === camera.id)?.x,
  ).toBeGreaterThan(100);
  expect(box.editor.canUndo).toBe(true);
});
