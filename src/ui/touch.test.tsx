import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import type { SaveResult } from "../storage/store";
import { Diagram } from "./Diagram";
import { canvasToScreen, screenToCanvas } from "./viewport";

type Props = Parameters<typeof Diagram>[0];

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });
const partOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!;
const partEl = (c: HTMLElement, id: string) => c.querySelector(`[data-part="${id}"]`) as SVGGElement;
const bodyOf = (c: HTMLElement, id: string) => partEl(c, id).querySelector("[data-body]") as SVGRectElement;
const pinEl = (c: HTMLElement, part: string, pin: string) =>
  c.querySelector(`[data-pin="${part}:${pin}"]`) as SVGGElement;
const wireCount = (c: HTMLElement) => c.querySelectorAll("[data-wire]").length;
const undoBtn = () => screen.getByRole("button", { name: "Undo" });

/** A finger: touch pointer `id` at (x, y). */
const finger = (id: number, x: number, y: number) => ({
  clientX: x,
  clientY: y,
  pointerId: id,
  pointerType: "touch",
  button: 0,
  isPrimary: id === 1,
});
const mouse = (x: number, y: number) => ({
  clientX: x,
  clientY: y,
  pointerId: 1,
  pointerType: "mouse",
  button: 0,
  isPrimary: true,
});

function viewportOf(c: HTMLElement) {
  const t = c.querySelector("[data-viewport]")!.getAttribute("transform")!;
  const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t)!;
  return { x: Number(m[1]), y: Number(m[2]), zoom: Number(m[3]) };
}

function setup(over: Partial<Props> = {}) {
  const design = over.design ?? obstacleCar();
  const props: Props = {
    design,
    warnings: [],
    selection: null,
    highlight: null,
    readOnly: false,
    onSelect: vi.fn(),
    onPreview: vi.fn(),
    onCommit: vi.fn(),
    onApply: vi.fn(),
    ...over,
  };
  const r = render(<Diagram {...props} />);
  const svg = r.container.querySelector("svg[data-canvas]") as SVGSVGElement;
  return { ...r, props, design, svg, uno: partOf(design, "arduino-uno-r3") };
}

function appSetup() {
  const design = obstacleCar();
  const r = render(<App initial={design} store={okStore()} />);
  const svg = r.container.querySelector("svg[data-canvas]") as SVGSVGElement;
  const uno = partOf(design, "arduino-uno-r3");
  const pos = () => partEl(r.container, uno.id).getAttribute("transform")!;
  return { ...r, svg, uno, pos, design };
}

describe("one finger", () => {
  it("one finger on empty canvas pans", () => {
    const { container, svg, props } = setup();
    const before = viewportOf(container);
    fireEvent.pointerDown(svg, finger(1, 10, 10));
    fireEvent.pointerMove(svg, finger(1, 40, 30));
    fireEvent.pointerUp(svg, finger(1, 40, 30));
    expect(viewportOf(container)).toEqual({ ...before, x: before.x + 30, y: before.y + 20 });
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("a tap on empty canvas clears the selection on lift", () => {
    const { svg, props } = setup();
    fireEvent.pointerDown(svg, finger(1, 500, 500));
    expect(props.onSelect).not.toHaveBeenCalled();
    fireEvent.pointerUp(svg, finger(1, 500, 500));
    expect(props.onSelect).toHaveBeenCalledWith(null);
  });

  it("a drag starting on a pin pans and makes no wire", () => {
    const { container, svg, props, uno } = setup();
    const before = viewportOf(container);
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), finger(1, 100, 100));
    fireEvent.pointerMove(svg, finger(1, 150, 120));
    expect(container.querySelector("[data-draft]")).toBeNull();
    fireEvent.pointerUp(svg, finger(1, 150, 120));
    expect(viewportOf(container)).toEqual({ ...before, x: before.x + 50, y: before.y + 20 });
    expect(props.onApply).not.toHaveBeenCalled();
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("a drag on an unselected part pans; the part stays put", () => {
    const { container, svg, props, uno } = setup();
    const before = viewportOf(container);
    const at = partEl(container, uno.id).getAttribute("transform");
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerMove(svg, finger(1, 360, 340));
    fireEvent.pointerUp(svg, finger(1, 360, 340));
    expect(viewportOf(container)).toEqual({ ...before, x: before.x + 60, y: before.y + 40 });
    expect(partEl(container, uno.id).getAttribute("transform")).toBe(at);
    expect(props.onPreview).not.toHaveBeenCalled();
    expect(props.onCommit).not.toHaveBeenCalled();
  });

  it("a pan that starts on a part selects nothing", () => {
    const { container, svg, props, uno } = setup();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerMove(svg, finger(1, 360, 340));
    fireEvent.pointerUp(svg, finger(1, 360, 340));
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("a tap selects a part only on lift", () => {
    const { container, props, uno } = setup();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    expect(props.onSelect).not.toHaveBeenCalled();
    fireEvent.pointerUp(bodyOf(container, uno.id), finger(1, 300, 300));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "part", id: uno.id });
  });

  it("a tap on a wire selects it on lift", () => {
    const { container, props, design } = setup();
    const w = design.wires[0];
    const hit = container.querySelector(`[data-wire="${w.id}"] [data-hit]`)!;
    fireEvent.pointerDown(hit, finger(1, 400, 400));
    expect(props.onSelect).not.toHaveBeenCalled();
    fireEvent.pointerUp(hit, finger(1, 400, 400));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "wire", id: w.id });
  });

  it("read-only: a drag on a selected part pans", () => {
    const design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    const { container, svg, props } = setup({ design, readOnly: true, selection: { kind: "part", id: uno.id } });
    const before = viewportOf(container);
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerMove(svg, finger(1, 330, 300));
    fireEvent.pointerUp(svg, finger(1, 330, 300));
    expect(viewportOf(container).x).toBe(before.x + 30);
    expect(props.onPreview).not.toHaveBeenCalled();
  });

  it("a drag on a selected part moves it as one undo step", async () => {
    const { container, svg, uno, pos } = appSetup();
    const start = pos();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), finger(1, 300, 300));
    const before = viewportOf(container);
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(2, 300, 300));
    fireEvent.pointerMove(svg, finger(2, 320, 300));
    fireEvent.pointerMove(svg, finger(2, 360, 340));
    fireEvent.pointerUp(svg, finger(2, 360, 340));
    expect(pos()).toBe(`translate(${uno.x + 60} ${uno.y + 40})`);
    expect(viewportOf(container)).toEqual(before);
    await userEvent.click(undoBtn());
    expect(pos()).toBe(start);
    expect(undoBtn()).toBeDisabled();
  });
});

describe("a fingertip wobbles", () => {
  it("a tap that wobbles 6 px still selects the part", () => {
    const { container, svg, props, uno } = setup();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerMove(svg, finger(1, 306, 300));
    fireEvent.pointerUp(svg, finger(1, 306, 300));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "part", id: uno.id });
  });

  it("a 6 px wobble on a selected part leaves it where it was, with no undo step", () => {
    const { container, svg, uno, pos } = appSetup();
    const start = pos();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(2, 300, 300));
    fireEvent.pointerMove(svg, finger(2, 304, 304));
    fireEvent.pointerMove(svg, finger(2, 306, 300));
    fireEvent.pointerUp(svg, finger(2, 306, 300));
    expect(pos()).toBe(start);
    expect(undoBtn()).toBeDisabled();
  });

  it("a 12 px touch drag still pans", () => {
    const { container, svg, props } = setup();
    const before = viewportOf(container);
    fireEvent.pointerDown(svg, finger(1, 10, 10));
    fireEvent.pointerMove(svg, finger(1, 22, 10));
    fireEvent.pointerUp(svg, finger(1, 22, 10));
    expect(viewportOf(container)).toEqual({ ...before, x: before.x + 12 });
    expect(props.onSelect).not.toHaveBeenCalled();
  });
});

describe("lost fingers", () => {
  it("a finger's capture moving from a part to the canvas doesn't end the pan", () => {
    const { container, svg, uno } = setup();
    const before = viewportOf(container);
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.lostPointerCapture(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerMove(svg, finger(1, 330, 300));
    expect(viewportOf(container).x).toBe(before.x + 30);
  });

  it("a cancelled finger puts a part move back", () => {
    const { container, svg, uno, pos } = appSetup();
    const start = pos();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(2, 300, 300));
    fireEvent.pointerMove(svg, finger(2, 360, 340));
    fireEvent.pointerCancel(svg, finger(2, 360, 340));
    expect(pos()).toBe(start);
    expect(undoBtn()).toBeDisabled();
  });
});

describe("two fingers", () => {
  it("pinch zooms about the midpoint", () => {
    const { container, svg } = setup();
    const v0 = viewportOf(container);
    const under = screenToCanvas(v0, { x: 150, y: 100 });
    fireEvent.pointerDown(svg, finger(1, 100, 100));
    fireEvent.pointerDown(svg, finger(2, 200, 100));
    fireEvent.pointerMove(svg, finger(1, 50, 100));
    fireEvent.pointerMove(svg, finger(2, 250, 100));
    const v1 = viewportOf(container);
    expect(v1.zoom).toBeCloseTo(v0.zoom * 2);
    const now = canvasToScreen(v1, under);
    expect(Math.abs(now.x - 150)).toBeLessThan(1);
    expect(Math.abs(now.y - 100)).toBeLessThan(1);
  });

  it("pinch pans with the midpoint", () => {
    const { container, svg } = setup();
    const v0 = viewportOf(container);
    const under = screenToCanvas(v0, { x: 150, y: 100 });
    fireEvent.pointerDown(svg, finger(1, 100, 100));
    fireEvent.pointerDown(svg, finger(2, 200, 100));
    fireEvent.pointerMove(svg, finger(1, 130, 140));
    fireEvent.pointerMove(svg, finger(2, 230, 140));
    const v1 = viewportOf(container);
    expect(v1.zoom).toBeCloseTo(v0.zoom);
    const now = canvasToScreen(v1, under);
    expect(Math.abs(now.x - 180)).toBeLessThan(1);
    expect(Math.abs(now.y - 140)).toBeLessThan(1);
  });

  it("pinch stays within the zoom limits", () => {
    const { container, svg } = setup();
    fireEvent.pointerDown(svg, finger(1, 100, 100));
    fireEvent.pointerDown(svg, finger(2, 110, 100));
    fireEvent.pointerMove(svg, finger(2, 900, 100));
    expect(viewportOf(container).zoom).toBe(4);
  });

  it("a second finger cancels a part move", () => {
    const { container, svg, uno, pos } = appSetup();
    const start = pos();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(2, 300, 300));
    fireEvent.pointerMove(svg, finger(2, 360, 340));
    expect(pos()).not.toBe(start);
    fireEvent.pointerDown(svg, finger(3, 500, 300));
    expect(pos()).toBe(start);
    fireEvent.pointerMove(svg, finger(2, 400, 400));
    fireEvent.pointerUp(svg, finger(2, 400, 400));
    fireEvent.pointerUp(svg, finger(3, 500, 300));
    expect(pos()).toBe(start);
    expect(undoBtn()).toBeDisabled();
  });

  it("a second finger stops a tap from selecting", () => {
    const { container, svg, props, uno } = setup();
    fireEvent.pointerDown(bodyOf(container, uno.id), finger(1, 300, 300));
    fireEvent.pointerDown(svg, finger(2, 400, 300));
    fireEvent.pointerUp(svg, finger(2, 400, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), finger(1, 300, 300));
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("lifting one finger of a pinch keeps panning without a jump", () => {
    const { container, svg, props } = setup();
    fireEvent.pointerDown(svg, finger(1, 100, 100));
    fireEvent.pointerDown(svg, finger(2, 200, 100));
    fireEvent.pointerMove(svg, finger(2, 300, 100));
    const v1 = viewportOf(container);
    fireEvent.pointerUp(svg, finger(2, 300, 100));
    expect(viewportOf(container)).toEqual(v1);
    fireEvent.pointerMove(svg, finger(1, 101, 100));
    expect(viewportOf(container)).toEqual({ ...v1, x: v1.x + 1 });
    fireEvent.pointerMove(svg, finger(1, 130, 120));
    expect(viewportOf(container)).toEqual({ ...v1, x: v1.x + 30, y: v1.y + 20 });
    fireEvent.pointerUp(svg, finger(1, 130, 120));
    expect(viewportOf(container)).toEqual({ ...v1, x: v1.x + 30, y: v1.y + 20 });
    expect(props.onSelect).not.toHaveBeenCalled();
  });
});

describe("mouse", () => {
  it("mouse drag from a pin still drafts a wire", () => {
    const { container, svg, uno, design } = appSetup();
    const driver = partOf(design, "l298n");
    const before = wireCount(container);
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), mouse(100, 100));
    fireEvent.pointerMove(svg, mouse(200, 150));
    expect(container.querySelector("[data-draft]")).not.toBeNull();
    fireEvent.pointerMove(pinEl(container, driver.id, "ena"), mouse(300, 200));
    fireEvent.pointerUp(pinEl(container, driver.id, "ena"), mouse(300, 200));
    expect(wireCount(container)).toBe(before + 1);
  });

  it("a 4 px mouse drag on the canvas still pans", () => {
    const { container, svg, props } = setup();
    const before = viewportOf(container);
    fireEvent.pointerDown(svg, mouse(10, 10));
    fireEvent.pointerMove(svg, mouse(14, 10));
    fireEvent.pointerUp(svg, mouse(14, 10));
    expect(viewportOf(container)).toEqual({ ...before, x: before.x + 4 });
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("a mouse press on a part still selects it at once", () => {
    const { container, props, uno } = setup();
    fireEvent.pointerDown(bodyOf(container, uno.id), mouse(300, 300));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "part", id: uno.id });
  });
});
