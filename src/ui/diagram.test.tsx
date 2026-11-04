import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import App from "../App";
import { runChecks, type Warning } from "../checks";
import { addCable, addPart, renamePart } from "../design/commands";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import type { SaveResult } from "../storage/store";
import { wireType } from "../tables/pinTable";
import { createRef } from "react";
import { Diagram, type DiagramControls } from "./Diagram";
import { ICON_NODES } from "./partIcons";
import { KIND_LOOK } from "./partLook";
import { pathOf, routeWires } from "./routing";
import type { Selection } from "./useDesign";

type Props = Parameters<typeof Diagram>[0];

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
  return { ...r, props, design, svg };
}

const partOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!;
const partEl = (c: HTMLElement, id: string) => c.querySelector(`[data-part="${id}"]`) as SVGGElement;
const bodyOf = (c: HTMLElement, id: string) => partEl(c, id).querySelector("[data-body]") as SVGRectElement;

function viewportOf(c: HTMLElement) {
  const t = c.querySelector("[data-viewport]")!.getAttribute("transform")!;
  const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t)!;
  return { x: Number(m[1]), y: Number(m[2]), zoom: Number(m[3]) };
}

const warning = (parts: string[], wires: string[] = []): Warning => ({
  id: "w",
  rule: "missing-ground",
  severity: "problem",
  what: "x",
  why: "y",
  fix: "z",
  parts,
  wires,
  estimate: false,
});

const ptr = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true });

describe("rendering", () => {
  it("renders a box per part with every non-reserved pin label", () => {
    const { container, design } = setup();
    expect(container.querySelectorAll("[data-part]")).toHaveLength(design.parts.length);
    const uno = partOf(design, "arduino-uno-r3");
    const box = within(partEl(container, uno.id) as unknown as HTMLElement);
    expect(box.getByText("D9")).toBeInTheDocument();
    for (const pin of resolvePins(getPart(uno.type)!, uno.settings)) {
      if (pin.kind !== "reserved") expect(box.getAllByText(pin.label).length).toBeGreaterThan(0);
    }
  });

  it("gives every pin a data-pin of part:pin, reserved pins muted", () => {
    const { container, design } = setup();
    const uno = partOf(design, "arduino-uno-r3");
    const pins = resolvePins(getPart(uno.type)!, uno.settings);
    for (const pin of pins) {
      const el = container.querySelector(`[data-pin="${uno.id}:${pin.id}"]`);
      expect(el).not.toBeNull();
      expect(el!.getAttribute("data-reserved")).toBe(pin.kind === "reserved" ? "true" : null);
    }
  });

  it("wires render with data-type", () => {
    const { container, design } = setup();
    const paths = [...container.querySelectorAll("path[data-type]")];
    expect(paths).toHaveLength(design.wires.length);
    const dash: Record<string, string | null> = {};
    for (const w of design.wires) {
      const p = container.querySelector(`[data-wire="${w.id}"] path[data-type]`)!;
      const type = wireType(design, w);
      expect(p.getAttribute("data-type")).toBe(type);
      dash[type] = p.getAttribute("stroke-dasharray");
      expect(p.getAttribute("stroke")).toBe({ power: "#C62828", ground: "#263238", signal: "#2E7D32" }[type]);
    }
    // Not color alone: power is solid, ground and signal have their own dashes.
    expect(dash.power).toBeNull();
    expect(dash.ground).toBeTruthy();
    expect(dash.signal).toBeTruthy();
    expect(dash.ground).not.toBe(dash.signal);
  });

  it("draws wires behind part boxes", () => {
    const { container } = setup();
    const wires = container.querySelector("[data-layer='wires']")!;
    const parts = container.querySelector("[data-layer='parts']")!;
    expect(wires.compareDocumentPosition(parts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("parts with warnings have data-warning", () => {
    const design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    const { container } = setup({ design, warnings: [warning([uno.id])] });
    expect(partEl(container, uno.id)).toHaveAttribute("data-warning", "true");
    for (const p of design.parts.filter((p) => p.id !== uno.id)) {
      expect(partEl(container, p.id)).not.toHaveAttribute("data-warning");
    }
  });

  it("marks the selected and highlighted parts", () => {
    const design = obstacleCar();
    const [a, b] = design.parts;
    const { container } = setup({
      design,
      selection: { kind: "part", id: a.id },
      highlight: { parts: [b.id], wires: [design.wires[0].id] },
    });
    expect(partEl(container, a.id)).toHaveAttribute("data-selected", "true");
    expect(partEl(container, b.id)).toHaveAttribute("data-highlighted", "true");
    expect(container.querySelector(`[data-wire="${design.wires[0].id}"]`)).toHaveAttribute("data-highlighted", "true");
  });

  it("text with markup renders as text", () => {
    let design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    design = renamePart(design, uno.id, "<b>x</b>");
    const { container } = setup({ design });
    expect(screen.getByText("<b>x</b>")).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
  });

  it("shows a hint when the design is empty", () => {
    setup({ design: newDesign("Empty") });
    expect(screen.getByText(/Add parts from the library on the left/)).toBeInTheDocument();
  });

  it("draws each part's icon and side edge in the colour of its kind", () => {
    const { container, design } = setup();
    const driver = partEl(container, partOf(design, "l298n").id);
    const icon = driver.querySelector("[data-part-icon]")!;
    expect(icon).not.toBeNull();
    expect(icon.getAttribute("stroke")).toBe(KIND_LOOK.Drivers.color);
    expect(icon.querySelectorAll("path, rect, circle").length).toBe(ICON_NODES["circuit-board"].length);
    expect(driver.querySelector("[data-icon-tile]")?.getAttribute("fill")).toBe(KIND_LOOK.Drivers.tint);
    expect(driver.querySelector("[data-kind-edge]")?.getAttribute("fill")).toBe(KIND_LOOK.Drivers.color);
  });

  it("keeps a board's dark header, with a white icon and no side edge", () => {
    const { container, design } = setup();
    const uno = partEl(container, partOf(design, "arduino-uno-r3").id);
    expect(uno.querySelector("[data-part-icon]")?.getAttribute("stroke")).toBe("#FFFFFF");
    expect(uno.querySelector("[data-kind-edge]")).toBeNull();
  });

  it("leaves room for the icon: names start after it and still fit", () => {
    const { container, design } = setup();
    const motor = partEl(container, partOf(design, "tt-gear-motor").id);
    const name = within(motor as unknown as HTMLElement).getByText("Left motor");
    expect(Number(name.getAttribute("x"))).toBeGreaterThanOrEqual(36);
    const d = addPart(newDesign("T"), "tb6612fng", { x: 0, y: 0 }).design;
    const { container: c2 } = setup({ design: d, warnings: [warning([d.parts[0].id])] });
    expect(c2.textContent).toContain("TB6612FNG"); // not cut, even with the warning triangle
  });
});

describe("pan and zoom", () => {
  it("has no zoom buttons of its own; the top bar drives zoom through its controls", () => {
    const controls = createRef<DiagramControls>();
    const onZoomChange = vi.fn();
    const { container } = setup({ controls, onZoomChange });
    expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
    const z0 = viewportOf(container).zoom;
    act(() => controls.current!.zoomIn());
    const z1 = viewportOf(container).zoom;
    expect(z1).toBeGreaterThan(z0);
    expect(onZoomChange).toHaveBeenLastCalledWith(z1, "control");
    act(() => controls.current!.zoomOut());
    act(() => controls.current!.zoomOut());
    expect(viewportOf(container).zoom).toBeLessThan(z1);
    act(() => controls.current!.resetZoom());
    expect(viewportOf(container).zoom).toBe(1);
    act(() => controls.current!.zoomIn());
    act(() => controls.current!.fit());
    expect(viewportOf(container)).toEqual({ x: 0, y: 0, zoom: 1 }); // jsdom has no layout size
    expect(onZoomChange).toHaveBeenLastCalledWith(1, "control");
  });

  it("wheel zooms at the pointer", () => {
    const { container, svg } = setup();
    const v0 = viewportOf(container);
    const at = { x: 300, y: 200 };
    const before = { x: (at.x - v0.x) / v0.zoom, y: (at.y - v0.y) / v0.zoom };
    fireEvent.wheel(svg, { deltaY: -200, clientX: at.x, clientY: at.y });
    const v1 = viewportOf(container);
    expect(v1.zoom).toBeGreaterThan(v0.zoom);
    expect((at.x - v1.x) / v1.zoom).toBeCloseTo(before.x, 4);
    expect((at.y - v1.y) / v1.zoom).toBeCloseTo(before.y, 4);
    fireEvent.wheel(svg, { deltaY: 100000, clientX: at.x, clientY: at.y });
    expect(viewportOf(container).zoom).toBe(0.25);
  });

  // A62: the wheel waits while a gesture is under way, so a dragged part doesn't jump.
  it("ignores the wheel during a drag", () => {
    const { container, svg, props, design } = setup();
    const uno = partOf(design, "arduino-uno-r3");
    const v0 = viewportOf(container);
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(320, 300));
    fireEvent.wheel(svg, { deltaY: -400, clientX: 320, clientY: 300 });
    expect(viewportOf(container)).toEqual(v0);
    fireEvent.pointerMove(svg, ptr(340, 300));
    const last = vi.mocked(props.onPreview).mock.lastCall![0].parts.find((p) => p.id === uno.id)!;
    expect(last.x).toBe(uno.x + 40);
    fireEvent.pointerUp(svg, ptr(340, 300));
    fireEvent.wheel(svg, { deltaY: -400, clientX: 320, clientY: 300 });
    expect(viewportOf(container).zoom).toBeGreaterThan(v0.zoom);
  });

  // A63: a resized canvas reports its new middle, for placing new parts.
  it("reports the middle of the view again when the canvas is resized", () => {
    const observers: { cb: ResizeObserverCallback; el?: Element }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        cb: ResizeObserverCallback;
        constructor(cb: ResizeObserverCallback) {
          this.cb = cb;
          observers.push({ cb });
        }
        observe(el: Element) {
          observers.find((o) => o.cb === this.cb)!.el = el;
        }
        unobserve() {}
        disconnect() {}
      },
    );
    try {
      const onCenterChange = vi.fn();
      const { container, svg } = setup({ onCenterChange });
      const o = observers.find((x) => x.el === svg)!;
      expect(o).toBeTruthy();
      svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON() {} }) as DOMRect;
      act(() => o.cb([], {} as ResizeObserver));
      const v = viewportOf(container);
      expect(onCenterChange).toHaveBeenLastCalledWith({ x: (400 - v.x) / v.zoom, y: (300 - v.y) / v.zoom });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("dragging empty space pans without changing the selection", () => {
    const { container, svg, props } = setup();
    const v0 = viewportOf(container);
    fireEvent.pointerDown(svg, ptr(10, 10));
    fireEvent.pointerMove(svg, ptr(60, 30));
    fireEvent.pointerUp(svg, ptr(60, 30));
    const v1 = viewportOf(container);
    expect(v1).toEqual({ x: v0.x + 50, y: v0.y + 20, zoom: v0.zoom });
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(props.onPreview).not.toHaveBeenCalled();
  });

  it("clicking empty space clears the selection", () => {
    const { svg, props, design } = setup({ selection: { kind: "part", id: "x" } as Selection });
    fireEvent.pointerDown(svg, ptr(5, 5));
    fireEvent.pointerUp(svg, ptr(5, 5));
    expect(props.onSelect).toHaveBeenCalledWith(null);
    expect(design).toBeTruthy();
  });
});

describe("moving parts", () => {
  it("clicking a part selects it without a history step", () => {
    const { container, props, design } = setup();
    const uno = partOf(design, "arduino-uno-r3");
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), ptr(300, 300));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "part", id: uno.id });
    expect(props.onPreview).not.toHaveBeenCalled();
    expect(props.onCommit).not.toHaveBeenCalled();
  });

  it("dragging previews from the start design and commits on release", () => {
    const { container, svg, props, design } = setup();
    const uno = partOf(design, "arduino-uno-r3");
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(320, 310));
    fireEvent.pointerMove(svg, ptr(350, 320));
    expect(props.onPreview).toHaveBeenCalledTimes(2);
    const last = vi.mocked(props.onPreview).mock.lastCall![0];
    const moved = last.parts.find((p) => p.id === uno.id)!;
    expect({ x: moved.x, y: moved.y }).toEqual({ x: uno.x + 50, y: uno.y + 20 });
    // Other parts are untouched: each preview starts from the drag-start design.
    expect(last.parts.filter((p) => p.id !== uno.id)).toEqual(design.parts.filter((p) => p.id !== uno.id));
    expect(props.onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(svg, ptr(350, 320));
    expect(props.onCommit).toHaveBeenCalledTimes(1);
    expect(viewportOf(container)).toEqual({ x: 0, y: 0, zoom: 1 }); // the drag didn't pan
  });

  it("draws simple routes while a part is dragged, full routes after", () => {
    const { container, svg, design } = setup();
    const uno = partOf(design, "arduino-uno-r3");
    const full = routeWires(design);
    const simple = routeWires(design, { simple: true });
    const w = design.wires.find((x) => pathOf(full.get(x.id)!) !== pathOf(simple.get(x.id)!))!;
    const drawn = () => container.querySelector(`[data-wire="${w.id}"] path[data-type]`)!.getAttribute("d");
    expect(drawn()).toBe(pathOf(full.get(w.id)!));
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(340, 320));
    expect(drawn()).toBe(pathOf(simple.get(w.id)!));
    fireEvent.pointerUp(svg, ptr(340, 320));
    expect(drawn()).toBe(pathOf(full.get(w.id)!));
  });

  it("Escape during a drag goes back to the start position", () => {
    const { container, svg, props, design } = setup();
    const uno = partOf(design, "arduino-uno-r3");
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(380, 360));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(vi.mocked(props.onPreview).mock.lastCall![0]).toBe(design);
    const previews = vi.mocked(props.onPreview).mock.calls.length;
    fireEvent.pointerMove(svg, ptr(400, 400));
    fireEvent.pointerUp(svg, ptr(400, 400));
    expect(props.onPreview).toHaveBeenCalledTimes(previews);
  });

  it("pointer down on a pin does not start a drag", () => {
    const { container, svg, props, design } = setup();
    const uno = partOf(design, "arduino-uno-r3");
    const pin = container.querySelector(`[data-pin="${uno.id}:d9"]`)!;
    fireEvent.pointerDown(pin, ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(350, 350));
    fireEvent.pointerUp(svg, ptr(350, 350));
    expect(props.onPreview).not.toHaveBeenCalled();
    expect(viewportOf(container)).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("read-only: no dragging, but selecting and panning still work", () => {
    const { container, svg, props, design } = setup({ readOnly: true });
    const uno = partOf(design, "arduino-uno-r3");
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(350, 350));
    fireEvent.pointerUp(svg, ptr(350, 350));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "part", id: uno.id });
    expect(props.onPreview).not.toHaveBeenCalled();
    expect(props.onCommit).not.toHaveBeenCalled();
    fireEvent.pointerDown(svg, ptr(10, 10));
    fireEvent.pointerMove(svg, ptr(30, 10));
    fireEvent.pointerUp(svg, ptr(30, 10));
    expect(viewportOf(container).x).toBe(20);
  });

  it("clicking a wire selects it", () => {
    const { container, props, design } = setup();
    const w = design.wires[0];
    const hit = container.querySelector(`[data-wire="${w.id}"] [data-hit]`)!;
    fireEvent.pointerDown(hit, ptr(1, 1));
    fireEvent.pointerUp(hit, ptr(1, 1));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "wire", id: w.id });
  });
});

describe("in the app", () => {
  const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });

  function appSetup() {
    const design = obstacleCar();
    const r = render(<App initial={design} store={okStore()} />);
    const svg = r.container.querySelector("svg[data-canvas]") as SVGSVGElement;
    const uno = partOf(design, "arduino-uno-r3");
    const pos = () => {
      const t = partEl(r.container, uno.id).getAttribute("transform")!;
      return t;
    };
    return { ...r, svg, uno, pos, design };
  }

  it("a drag is one undo step", async () => {
    const { container, svg, uno, pos } = appSetup();
    const start = pos();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(320, 300));
    fireEvent.pointerMove(svg, ptr(360, 340));
    fireEvent.pointerUp(svg, ptr(360, 340));
    expect(pos()).toBe(`translate(${uno.x + 60} ${uno.y + 40})`);
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(pos()).toBe(start);
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it("Escape leaves no history entry", () => {
    const { container, svg, uno, pos } = appSetup();
    const start = pos();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(360, 340));
    expect(pos()).not.toBe(start);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(pos()).toBe(start);
    fireEvent.pointerUp(svg, ptr(360, 340));
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  // A71: pressing another part unmounts the open card, which commits its
  // draft; that change doesn't touch the pressed part, so its drag goes on.
  it("a card's draft committed by pressing another part doesn't cancel that part's drag", () => {
    const { container, svg, uno, pos, design } = appSetup();
    const driver = partOf(design, "l298n");
    fireEvent.pointerDown(bodyOf(container, driver.id), ptr(600, 300));
    fireEvent.pointerUp(bodyOf(container, driver.id), ptr(600, 300));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Motor board" } });
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(320, 300));
    fireEvent.pointerMove(svg, ptr(360, 340));
    fireEvent.pointerUp(svg, ptr(360, 340));
    expect(pos()).toBe(`translate(${uno.x + 60} ${uno.y + 40})`);
    expect(within(partEl(container, driver.id) as unknown as HTMLElement).getByText("Motor board")).toBeInTheDocument();
  });

  it("undo during a drag ends the drag", async () => {
    const { container, svg, uno, pos } = appSetup();
    const start = pos();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(360, 340));
    act(() => {
      fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    });
    expect(pos()).toBe(start);
    fireEvent.pointerMove(svg, ptr(400, 400));
    fireEvent.pointerUp(svg, ptr(400, 400));
    expect(pos()).toBe(start);
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it("marks parts the checks warn about", () => {
    let design = newDesign("T");
    const r = addPart(design, "tt-gear-motor", { x: 0, y: 0 });
    design = r.design;
    expect(runChecks(design).some((w) => w.parts.includes(r.partId!))).toBe(true);
    const { container } = render(<App initial={design} store={okStore()} />);
    expect(partEl(container, r.partId!)).toHaveAttribute("data-warning", "true");
  });
});

describe("ports", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("a port renders as a labelled socket, dashed when empty", () => {
    let d = newDesign();
    const a = addPart(d, "test-hub", { x: 0, y: 0 });
    const b = addPart(a.design, "test-hub", { x: 400, y: 0 });
    const c = addCable(b.design, { part: a.partId!, port: "a" }, { part: b.partId!, port: "a" });
    d = c.design;
    const { container } = setup({ design: d });
    const used = container.querySelector(`[data-port="${a.partId}:a"]`)!;
    const empty = container.querySelector(`[data-port="${a.partId}:b"]`)!;
    expect(used.getAttribute("role")).toBe("button");
    expect(used.getAttribute("tabindex")).toBe("0");
    expect(used.getAttribute("aria-label")).toBe("USB-C a port");
    expect(within(used as unknown as HTMLElement).getByText("USB-C a")).toBeInTheDocument();
    expect(used.querySelector("rect")!.getAttribute("stroke-dasharray")).toBeNull();
    expect(empty.querySelector("rect")!.getAttribute("stroke-dasharray")).toBe("3 2");
  });
});
