// Wiring by touch: tap one pin, then another. A tap near pins picks one only
// when it is clearly the nearest; otherwise the diagram zooms in and wires
// nothing. The first pin shows in a hint strip at the top of the diagram.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { addPart, deletePart, renameDesign, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { encodeShare } from "../share/share";
import type { SaveResult } from "../storage/store";
import { designStorageKey, loadDesign, saveDesign } from "../storage/store";
import { Diagram, type DiagramControls } from "./Diagram";
import { SAVE_DEBOUNCE_MS } from "./useDesign";
import { screenToCanvas } from "./viewport";

type Props = Parameters<typeof Diagram>[0];
type Point = { x: number; y: number };

const COVERED_MESSAGE = "That pin is covered — move the view to reach it.";
const CANT_TELL_MESSAGE = "Can't tell which pin — move the view or tap closer.";

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });
const partOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!;
const partEl = (c: HTMLElement, id: string) => c.querySelector(`[data-part="${id}"]`) as SVGGElement;
const bodyOf = (c: HTMLElement, id: string) => partEl(c, id).querySelector("[data-body]") as SVGRectElement;
const pinEl = (c: HTMLElement, part: string, pin: string) =>
  c.querySelector(`[data-pin="${part}:${pin}"]`) as SVGGElement;
const portEl = (c: HTMLElement, part: string, port: string) =>
  c.querySelector(`[data-port="${part}:${port}"]`) as SVGGElement;
const wireCount = (c: HTMLElement) => c.querySelectorAll("[data-wire]").length;
const cableCount = (c: HTMLElement) => c.querySelectorAll("[data-cable]").length;
const svgOf = (c: HTMLElement) => c.querySelector("svg[data-canvas]") as SVGSVGElement;
const hint = () => document.querySelector("[data-wire-hint]") as HTMLElement | null;
const announced = () => document.querySelector("[data-announce]")!;
const card = () => document.querySelector(".selection-card") as HTMLElement | null;
const undoBtn = () => screen.getByRole("button", { name: "Undo" });
const pendingPins = (c: HTMLElement) => c.querySelectorAll("[data-pending]").length;

/** A finger: touch pointer `id` at (x, y). */
const finger = (id: number, x: number, y: number) => ({
  clientX: x,
  clientY: y,
  pointerId: id,
  pointerType: "touch",
  button: 0,
  isPrimary: id === 1,
});

/**
 * A finger tap on `el` at (x, y): down on the element, up on the canvas (which
 * holds the pointer capture). Returns whether the pointerdown was let through
 * (false: the diagram called preventDefault).
 */
function tap(c: HTMLElement, el: Element, x = 300, y = 300, id = 1): boolean {
  const allowed = fireEvent.pointerDown(el, finger(id, x, y));
  fireEvent.pointerUp(svgOf(c), finger(id, x, y));
  return allowed;
}

function viewportOf(c: HTMLElement) {
  const t = c.querySelector("[data-viewport]")!.getAttribute("transform")!;
  const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t)!;
  return { x: Number(m[1]), y: Number(m[2]), zoom: Number(m[3]) };
}

type Box = { left: number; top: number; right: number; bottom: number };
const rectOf = ({ left, top, right, bottom }: Box) =>
  ({ x: left, y: top, left, top, right, bottom, width: right - left, height: bottom - top, toJSON() {} }) as DOMRect;
const CANVAS: Box = { left: 0, top: 0, right: 1000, bottom: 800 };

/**
 * jsdom has no layout: every rect sits at (0, 0). Lay out the canvas at
 * CANVAS, the named pins and ports (by their data-pin / data-port value) at
 * these screen points, and anything matching a `covers` selector at its box.
 */
function placeEnds(at: Record<string, Point>, covers: Record<string, Box> = {}) {
  return vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.matches("svg[data-canvas]")) return rectOf(CANVAS);
    for (const [sel, box] of Object.entries(covers)) if (this.matches(sel)) return rectOf(box);
    const end = this.closest("[data-pin], [data-port]");
    const key = end?.getAttribute("data-pin") ?? end?.getAttribute("data-port");
    const p = (key && at[key]) || { x: 0, y: 0 };
    return rectOf({ left: p.x, top: p.y, right: p.x, bottom: p.y });
  });
}
afterEach(() => vi.restoreAllMocks());

/** An Uno and an HC-SR04 with nothing wired. */
function unoAndSensor(): { design: Design; uno: string; sensor: string } {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 240, y: 240 });
  const sensor = addPart(uno.design, "hc-sr04", { x: 240, y: 0 });
  return { design: sensor.design, uno: uno.partId!, sensor: sensor.partId! };
}

function appSetup(design: Design) {
  const r = render(<App initial={design} store={okStore()} />);
  return { ...r, svg: svgOf(r.container) };
}

function diagramSetup(over: Partial<Props> = {}) {
  const design = over.design ?? unoAndSensor().design;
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
  return { ...r, props, design, svg: svgOf(r.container) };
}

describe("tap one pin, then another", () => {
  it("tap VCC then 5V makes one wire, one undo step, and opens the wire card naming both ends", () => {
    const { design, uno, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    expect(pinEl(container, sensor, "vcc")).toHaveAttribute("data-pending", "true");
    expect(card()).toBeNull(); // no card on the first tap
    tap(container, pinEl(container, uno, "5v"), 320, 340);
    expect(wireCount(container)).toBe(1);
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
    expect(within(card()!).getByText("Wire")).toBeInTheDocument();
    expect(card()).toHaveTextContent("HC-SR04 ultrasonic sensor");
    expect(card()).toHaveTextContent("VCC");
    expect(card()).toHaveTextContent("Arduino Uno R3");
    expect(card()).toHaveTextContent("5V");
    fireEvent.click(undoBtn());
    expect(wireCount(container)).toBe(0);
    expect(undoBtn()).toBeDisabled();
  });

  it("the hint names the first pin from the placed part and catalog label", () => {
    const { design, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    expect(hint()).toHaveTextContent("HC-SR04 ultrasonic sensor · VCC — tap the other pin");
    expect(within(hint()!).getByRole("button", { name: "Details" })).toBeInTheDocument();
    expect(within(hint()!).getByRole("button", { name: "Cancel wire" })).toBeInTheDocument();
    expect(announced()).toHaveTextContent("HC-SR04 ultrasonic sensor · VCC — tap the other pin");
  });

  it("the hint uses the part's own name once it is renamed", () => {
    const { design: d, sensor } = unoAndSensor();
    const { container } = appSetup(renamePart(d, sensor, "Front eye"));
    tap(container, pinEl(container, sensor, "trig"));
    expect(hint()).toHaveTextContent("Front eye · Trig — tap the other pin");
  });

  it("Details opens the pin card and keeps the wire pending", () => {
    const { design, uno, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    fireEvent.click(within(hint()!).getByRole("button", { name: "Details" }));
    expect(within(card()!).getByText("Pin")).toBeInTheDocument();
    expect(card()).toHaveTextContent("HC-SR04 ultrasonic sensor");
    expect(pinEl(container, sensor, "vcc")).toHaveAttribute("data-pending", "true");
    expect(hint()).not.toBeNull();
    tap(container, pinEl(container, uno, "5v"));
    expect(wireCount(container)).toBe(1);
  });

  it("Cancel clears the pending wire", () => {
    const { design, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    fireEvent.click(within(hint()!).getByRole("button", { name: "Cancel wire" }));
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
  });

  it("Cancel is named for the wire it cancels, with a message showing or not", () => {
    const { container, svg, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const sensor = partOf(design, "hc-sr04").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    tap(container, pinEl(container, sensor, "vcc"), 400, 400);
    expect(within(hint()!).getByRole("button", { name: "Cancel wire" })).toHaveTextContent(/^Cancel$/);
    tap(container, svg, 205, 200); // ambiguous: a message under the waiting pin
    expect(hint()).toHaveTextContent("Zoomed in — tap the pin you want.");
    expect(within(hint()!).getByRole("button", { name: "Cancel wire" })).toHaveTextContent(/^Cancel$/);
    expect(within(hint()!).queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("with only a message showing, the strip's button is Dismiss", () => {
    const { container, svg, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    tap(container, svg, 205, 200); // ambiguous: zooms, nothing waits
    const dismiss = within(hint()!).getByRole("button", { name: "Dismiss" });
    expect(dismiss).toHaveTextContent(/^Dismiss$/);
    expect(within(hint()!).queryByRole("button", { name: /^Cancel/ })).toBeNull();
    fireEvent.click(dismiss);
    expect(hint()).toBeNull();
  });

  it("the focus that follows a tap opens no card and keeps the pin pending", () => {
    const { design, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    const vcc = pinEl(container, sensor, "vcc");
    // Stopping the pointerdown stops a phone's emulated mouse events.
    expect(tap(container, vcc)).toBe(false);
    act(() => vcc.focus()); // what the emulated mousedown would do
    expect(card()).toBeNull();
    expect(vcc).toHaveAttribute("data-pending", "true");
    expect(hint()).not.toBeNull();
  });

  it("tapping the same pin cancels", () => {
    const { design, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    tap(container, pinEl(container, sensor, "vcc"));
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
    expect(wireCount(container)).toBe(0);
    expect(card()).toBeNull();
  });

  it("tapping empty canvas cancels", () => {
    const { design, sensor } = unoAndSensor();
    const { container, svg } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    tap(container, svg, 500, 500);
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
  });

  it("tapping a part cancels and selects it", () => {
    const { design, uno, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    tap(container, bodyOf(container, uno), 500, 500);
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
    expect(partEl(container, uno)).toHaveAttribute("data-selected", "true");
    expect(card()).toHaveTextContent("Arduino Uno R3");
  });

  it("a failed second tap (duplicate wire) shows the message and clears pending", () => {
    const car = obstacleCar(); // the sensor's VCC is already wired to the Uno's 5V
    const uno = partOf(car, "arduino-uno-r3").id;
    const sensor = partOf(car, "hc-sr04").id;
    const { container } = appSetup(car);
    const before = wireCount(container);
    tap(container, pinEl(container, sensor, "vcc"));
    tap(container, pinEl(container, uno, "5v"));
    expect(wireCount(container)).toBe(before);
    expect(pendingPins(container)).toBe(0);
    expect(announced()).toHaveTextContent("Those pins are already connected.");
    expect(hint()).toHaveTextContent("Those pins are already connected.");
    expect(within(hint()!).queryByRole("button", { name: "Details" })).toBeNull();
    // The next tap starts a new wire, and the message goes.
    tap(container, pinEl(container, uno, "d9"));
    expect(hint()).toHaveTextContent("Arduino Uno R3 · D9 — tap the other pin");
  });
});

describe("what else clears a pending wire", () => {
  it("Undo clears a pending wire and a later tap starts fresh", () => {
    const { design, uno, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    tap(container, pinEl(container, uno, "5v"));
    expect(wireCount(container)).toBe(1);
    tap(container, pinEl(container, sensor, "gnd"));
    expect(pinEl(container, sensor, "gnd")).toHaveAttribute("data-pending", "true");
    fireEvent.click(undoBtn());
    expect(wireCount(container)).toBe(0);
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
    // Not a wire from the stale GND: a new pending pin.
    tap(container, pinEl(container, uno, "gnd1"));
    expect(wireCount(container)).toBe(0);
    expect(hint()).toHaveTextContent("Arduino Uno R3 · GND — tap the other pin");
  });

  it("Redo clears a pending wire", () => {
    const { design, uno, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    tap(container, pinEl(container, uno, "5v"));
    fireEvent.click(undoBtn());
    tap(container, pinEl(container, sensor, "gnd"));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(wireCount(container)).toBe(1);
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
  });

  it("the undo shortcut clears a pending wire too", () => {
    const { design, uno, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    tap(container, pinEl(container, uno, "5v"));
    tap(container, pinEl(container, sensor, "gnd"));
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(wireCount(container)).toBe(0);
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
  });

  it("cancelPending clears a wire waiting from a tap, and a later tap starts fresh", () => {
    const controls = createRef<DiagramControls>();
    const { container, props, design } = diagramSetup({ controls });
    const sensor = partOf(design, "hc-sr04").id;
    const uno = partOf(design, "arduino-uno-r3").id;
    tap(container, pinEl(container, sensor, "vcc"));
    act(() => controls.current!.cancelPending());
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
    tap(container, pinEl(container, uno, "5v"));
    expect(props.onApply).not.toHaveBeenCalled();
    expect(pinEl(container, uno, "5v")).toHaveAttribute("data-pending", "true");
  });

  it("a tap on a pin never finishes a wire started from the keyboard", () => {
    const { container, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const sensor = partOf(design, "hc-sr04").id;
    const d9 = pinEl(container, uno, "d9");
    act(() => d9.focus());
    fireEvent.keyDown(d9, { key: "Enter" });
    expect(d9).toHaveAttribute("data-pending", "true");
    tap(container, pinEl(container, sensor, "vcc"));
    expect(props.onApply).not.toHaveBeenCalled();
    expect(d9).not.toHaveAttribute("data-pending");
    expect(pinEl(container, sensor, "vcc")).toHaveAttribute("data-pending", "true");
    expect(hint()).toHaveTextContent("HC-SR04 ultrasonic sensor · VCC — tap the other pin");
  });

  it("cancelPending leaves a wire started from the keyboard alone", async () => {
    const controls = createRef<DiagramControls>();
    const { container, design } = diagramSetup({ controls });
    const uno = partOf(design, "arduino-uno-r3").id;
    const d9 = pinEl(container, uno, "d9");
    act(() => d9.focus());
    fireEvent.keyDown(d9, { key: "Enter" });
    expect(d9).toHaveAttribute("data-pending", "true");
    expect(hint()).toBeNull(); // the hint strip is for touch
    act(() => controls.current!.cancelPending());
    expect(d9).toHaveAttribute("data-pending", "true");
  });

  it("removing the pending pin's part clears the hint", () => {
    const { container, props, rerender, design } = diagramSetup();
    const sensor = partOf(design, "hc-sr04").id;
    tap(container, pinEl(container, sensor, "vcc"));
    expect(hint()).not.toBeNull();
    rerender(<Diagram {...props} design={deletePart(design, sensor)} />);
    expect(hint()).toBeNull();
    rerender(<Diagram {...props} design={design} />);
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
  });

  it("opening the drawer, Designs or Export cancels a pending wire", () => {
    const { design, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    const vcc = () => pinEl(container, sensor, "vcc");
    for (const name of ["Parts", "Export", "Designs"]) {
      tap(container, vcc());
      expect(vcc()).toHaveAttribute("data-pending", "true");
      fireEvent.click(screen.getByRole("button", { name }));
      expect(vcc()).not.toHaveAttribute("data-pending");
      expect(hint()).toBeNull();
      fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" });
      fireEvent.keyDown(window, { key: "Escape" });
    }
  });
});

describe("the open design changing", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("a copy with the same parts opens with nothing pending", () => {
    const car = obstacleCar();
    saveDesign(car);
    const { container } = render(<App initial={loadDesign(car.id)!} />);
    const sensor = partOf(car, "hc-sr04").id;
    // This tab renames; another tab saves first, so the tab is in conflict.
    const name = screen.getByRole("textbox", { name: "Design name" });
    fireEvent.change(name, { target: { value: "From A" } });
    fireEvent.blur(name);
    act(() => vi.advanceTimersByTime(10));
    saveDesign(renameDesign(loadDesign(car.id)!, "From B"));
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: designStorageKey(car.id), newValue: localStorage.getItem(designStorageKey(car.id)) }),
      );
    });
    act(() => vi.advanceTimersByTime(SAVE_DEBOUNCE_MS * 3));
    tap(container, pinEl(container, sensor, "trig"));
    expect(pinEl(container, sensor, "trig")).toHaveAttribute("data-pending", "true");
    fireEvent.click(screen.getByRole("button", { name: "Keep mine as a copy" }));
    expect(screen.getByRole("textbox", { name: "Design name" })).toHaveValue("From A (copy)");
    expect(pinEl(container, sensor, "trig")).not.toHaveAttribute("data-pending");
    expect(hint()).toBeNull();
  });

  it("loading the other tab's version (the same design) drops a pending wire", () => {
    const car = obstacleCar();
    saveDesign(car);
    const { container } = render(<App initial={loadDesign(car.id)!} />);
    const sensor = partOf(car, "hc-sr04").id;
    const name = screen.getByRole("textbox", { name: "Design name" });
    fireEvent.change(name, { target: { value: "From A" } });
    fireEvent.blur(name);
    act(() => vi.advanceTimersByTime(10));
    saveDesign(renameDesign(loadDesign(car.id)!, "From B"));
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: designStorageKey(car.id), newValue: localStorage.getItem(designStorageKey(car.id)) }),
      );
    });
    act(() => vi.advanceTimersByTime(SAVE_DEBOUNCE_MS * 3));
    tap(container, pinEl(container, sensor, "trig"));
    expect(pinEl(container, sensor, "trig")).toHaveAttribute("data-pending", "true");
    fireEvent.click(screen.getByRole("button", { name: "Load the other tab's version" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard and load" }));
    expect(screen.getByRole("textbox", { name: "Design name" })).toHaveValue("From B");
    expect(pinEl(container, sensor, "trig")).not.toHaveAttribute("data-pending");
    expect(hint()).toBeNull();
  });
});

describe("the design turning read-only", () => {
  afterEach(() => {
    window.location.hash = "";
  });

  it("opening this design's own shared link drops a pending wire", async () => {
    const { design, sensor } = unoAndSensor();
    const { container } = appSetup(design);
    tap(container, pinEl(container, sensor, "vcc"));
    expect(hint()).not.toBeNull();
    const link = await encodeShare(design, "http://x/");
    act(() => {
      window.location.hash = link.slice(link.indexOf("#"));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await screen.findByText("You're viewing a shared design.");
    expect(pinEl(container, sensor, "vcc")).not.toHaveAttribute("data-pending");
    expect(hint()).toBeNull();
  });
});

describe("hitting a pin with a finger", () => {
  it("a tap between two close pins zooms in and wires nothing", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    const before = viewportOf(container);
    const at = { x: 205, y: 200 };
    tap(container, svg, at.x, at.y);
    const after = viewportOf(container);
    expect(after.zoom).toBeCloseTo(before.zoom * 2);
    // The point under the finger stays under it.
    const c0 = screenToCanvas(before, at);
    const c1 = screenToCanvas(after, at);
    expect(c1.x).toBeCloseTo(c0.x);
    expect(c1.y).toBeCloseTo(c0.y);
    expect(pendingPins(container)).toBe(0);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(hint()).toHaveTextContent("Zoomed in — tap the pin you want.");
    expect(announced()).toHaveTextContent("Zoomed in — tap the pin you want.");
  });

  it("an ambiguous second tap keeps the first pin waiting", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const sensor = partOf(design, "hc-sr04").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    tap(container, pinEl(container, sensor, "vcc"), 400, 400);
    tap(container, svg, 205, 200);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(pinEl(container, sensor, "vcc")).toHaveAttribute("data-pending", "true");
    // The strip still names the waiting pin, with the zoom message under it.
    expect(hint()).toHaveTextContent("HC-SR04 ultrasonic sensor · VCC — tap the other pin");
    expect(hint()).toHaveTextContent("Zoomed in — tap the pin you want.");
    expect(within(hint()!).getByRole("button", { name: "Details" })).toBeInTheDocument();
    expect(within(hint()!).getByRole("button", { name: "Cancel wire" })).toBeInTheDocument();
  });

  it("an ambiguous tap at the highest zoom says it can't tell, and doesn't claim to zoom", () => {
    const controls = createRef<DiagramControls>();
    const { container, svg, props, design } = diagramSetup({ controls });
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    act(() => {
      for (let i = 0; i < 20; i++) controls.current!.zoomIn();
    });
    const before = viewportOf(container);
    expect(before.zoom).toBe(4);
    tap(container, svg, 205, 200);
    expect(viewportOf(container)).toEqual(before);
    expect(pendingPins(container)).toBe(0);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(hint()).toHaveTextContent(CANT_TELL_MESSAGE);
    expect(hint()).not.toHaveTextContent("Zoomed in");
    expect(announced()).toHaveTextContent(CANT_TELL_MESSAGE);
  });

  it("an ambiguous tap that zooms up to the highest zoom still says it zoomed", () => {
    const controls = createRef<DiagramControls>();
    const { container, svg, design } = diagramSetup({ controls });
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    act(() => {
      for (let i = 0; i < 20; i++) controls.current!.zoomIn();
      controls.current!.zoomOut(); // 3.2: doubling is clamped to 4, which still zooms
    });
    tap(container, svg, 205, 200);
    expect(viewportOf(container).zoom).toBe(4);
    expect(hint()).toHaveTextContent("Zoomed in — tap the pin you want.");
  });

  it("a near miss on the canvas picks the clear winner", () => {
    const { container, svg, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 220, y: 200 } });
    tap(container, svg, 203, 201);
    expect(pinEl(container, uno, "d9")).toHaveAttribute("data-pending", "true");
    expect(hint()).toHaveTextContent("Arduino Uno R3 · D9 — tap the other pin");
  });

  it("a tap on a pin's own circle off its centre, toward a close neighbour, zooms and picks nothing", () => {
    const { container, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    const before = viewportOf(container);
    const circle = pinEl(container, uno, "d9").querySelector("circle")!;
    tap(container, circle, 203.5, 200); // 3.5 px from D9, 6.5 px from D10
    expect(viewportOf(container).zoom).toBeCloseTo(before.zoom * 2);
    expect(pendingPins(container)).toBe(0);
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(hint()).toHaveTextContent("Zoomed in — tap the pin you want.");
  });

  it("a tap on a pin that wobbles 6 px still picks it", () => {
    const { container, svg, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 220, y: 200 } });
    fireEvent.pointerDown(pinEl(container, uno, "d9").querySelector("circle")!, finger(1, 200, 200));
    fireEvent.pointerMove(svg, finger(1, 204, 204));
    fireEvent.pointerUp(svg, finger(1, 204, 204));
    expect(pinEl(container, uno, "d9")).toHaveAttribute("data-pending", "true");
    expect(hint()).toHaveTextContent("Arduino Uno R3 · D9 — tap the other pin");
  });

  it("a centred tap on a pin still picks it", () => {
    const { container, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    tap(container, pinEl(container, uno, "d9").querySelector("circle")!, 200, 200);
    expect(pinEl(container, uno, "d9")).toHaveAttribute("data-pending", "true");
  });

  it("a tap on a pin's label far from any pin centre selects the part", () => {
    const { container, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    placeEnds({ [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } });
    tap(container, pinEl(container, uno, "d9").querySelector("text")!, 260, 200);
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "part", id: uno });
    expect(pendingPins(container)).toBe(0);
  });

  it("a tap on a part's header near its pins selects the part", () => {
    const { container, props, design } = diagramSetup();
    const sensor = partOf(design, "hc-sr04").id;
    placeEnds({ [`${sensor}:vcc`]: { x: 300, y: 300 }, [`${sensor}:trig`]: { x: 320, y: 300 } });
    const header = partEl(container, sensor).querySelector("[data-part-select]")!;
    tap(container, header, 302, 300);
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "part", id: sensor });
    tap(container, bodyOf(container, sensor), 301, 300);
    expect(props.onSelect).toHaveBeenLastCalledWith({ kind: "part", id: sensor });
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
  });

  it("a tap on a wire near its end selects the wire", () => {
    const car = obstacleCar();
    const { container, props } = diagramSetup({ design: car });
    const w = car.wires[0];
    placeEnds({ [`${w.a.part}:${w.a.pin}`]: { x: 300, y: 300 } });
    tap(container, container.querySelector(`[data-wire="${w.id}"]`)!, 302, 300);
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "wire", id: w.id });
    expect(pendingPins(container)).toBe(0);
  });

  /**
   * A pin that decides the tap is hidden: the view stays put (zooming in would
   * not uncover it), nothing is picked, and the strip and announcer say so.
   */
  const expectCovered = (c: HTMLElement, before: ReturnType<typeof viewportOf>) => {
    expect(viewportOf(c)).toEqual(before);
    expect(pendingPins(c)).toBeLessThanOrEqual(1); // a pin already waiting stays
    expect(hint()).toHaveTextContent(COVERED_MESSAGE);
    expect(hint()).not.toHaveTextContent("Zoomed in");
    expect(announced()).toHaveTextContent(COVERED_MESSAGE);
  };

  it("a hidden pin 3 px from the tap and a visible pin 10 px away: covered, no zoom, nothing wired", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const sensor = partOf(design, "hc-sr04").id;
    tap(container, pinEl(container, sensor, "vcc"), 400, 400);
    placeEnds(
      { [`${uno}:d9`]: { x: 190, y: 200 }, [`${uno}:d10`]: { x: 203, y: 200 } },
      { ".wire-hint": { left: 202, top: 190, right: 400, bottom: 210 } },
    );
    const before = viewportOf(container);
    tap(container, svg, 200, 200);
    expectCovered(container, before);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(pinEl(container, sensor, "vcc")).toHaveAttribute("data-pending", "true");
  });

  it("a clear winner that is hidden under the hint strip is covered, not the visible runner-up", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const sensor = partOf(design, "hc-sr04").id;
    tap(container, pinEl(container, sensor, "vcc"), 400, 400);
    // D10 (hidden) is 3 px away and D9 (visible) 12: D10 would win the margin test.
    placeEnds(
      { [`${uno}:d9`]: { x: 188, y: 200 }, [`${uno}:d10`]: { x: 203, y: 200 } },
      { ".wire-hint": { left: 202, top: 190, right: 400, bottom: 210 } },
    );
    const before = viewportOf(container);
    tap(container, svg, 200, 200);
    expectCovered(container, before);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(pinEl(container, sensor, "vcc")).toHaveAttribute("data-pending", "true");
  });

  it("a visible nearest pin with a hidden runner-up inside the margin is covered, not picked", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const sensor = partOf(design, "hc-sr04").id;
    tap(container, pinEl(container, sensor, "vcc"), 400, 400);
    placeEnds(
      { [`${uno}:d9`]: { x: 200, y: 200 }, [`${uno}:d10`]: { x: 210, y: 200 } },
      { ".wire-hint": { left: 206, top: 190, right: 400, bottom: 210 } },
    );
    const before = viewportOf(container);
    tap(container, svg, 204, 200); // 4 px from D9; D10, 6 px away, is under the strip
    expectCovered(container, before);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(pinEl(container, sensor, "vcc")).toHaveAttribute("data-pending", "true");
  });

  it("a pin under the selection card or outside the canvas is never picked", () => {
    const bench = unoAndSensor();
    const { container, svg, props, design } = diagramSetup({
      design: bench.design,
      selection: { kind: "part", id: bench.uno },
    });
    const uno = partOf(design, "arduino-uno-r3").id;
    const sensor = partOf(design, "hc-sr04").id;
    expect(card()).not.toBeNull();
    placeEnds(
      {
        [`${uno}:d9`]: { x: 200, y: 15 },
        [`${uno}:d10`]: { x: 200, y: -2 }, // above the canvas
        [`${sensor}:vcc`]: { x: 490, y: 300 },
        [`${sensor}:trig`]: { x: 507, y: 300 }, // under the card
      },
      { ".selection-card": { left: 505, top: 0, right: 800, bottom: 400 } },
    );
    const before = viewportOf(container);
    tap(container, svg, 200, 1); // D10 3 px away (off the canvas), D9 14
    expectCovered(container, before);
    expect(pendingPins(container)).toBe(0);
    tap(container, svg, 504, 300); // Trig 3 px away (under the card), VCC 14
    expectCovered(container, before);
    expect(pendingPins(container)).toBe(0);
    expect(props.onApply).not.toHaveBeenCalled();
  });

  it("a pin under the warnings badge is never picked", () => {
    const { design, uno } = unoAndSensor();
    const { container, svg } = appSetup(design);
    expect(document.querySelector(".warn-badge")).not.toBeNull();
    placeEnds(
      { [`${uno}:d9`]: { x: 188, y: 200 }, [`${uno}:d10`]: { x: 203, y: 200 } },
      { ".warn-badge": { left: 202, top: 190, right: 300, bottom: 210 } },
    );
    const before = viewportOf(container);
    tap(container, svg, 200, 200);
    expectCovered(container, before);
    expect(pendingPins(container)).toBe(0);
  });

  it("a pin under the open warnings list is never picked", () => {
    const { design, uno } = unoAndSensor();
    const { container, svg } = appSetup(design);
    fireEvent.click(document.querySelector(".warn-badge")!);
    expect(document.querySelector(".warn-list")).not.toBeNull();
    placeEnds(
      { [`${uno}:d9`]: { x: 188, y: 200 }, [`${uno}:d10`]: { x: 203, y: 200 } },
      { ".warn-list": { left: 202, top: 190, right: 300, bottom: 400 } },
    );
    const before = viewportOf(container);
    tap(container, svg, 200, 200);
    expectCovered(container, before);
    expect(pendingPins(container)).toBe(0);
  });

  it("a pin under the tutorial card is never picked", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    // The tutorial card is the app's, outside the diagram; docked at the bottom on a phone.
    const tutorial = document.createElement("section");
    tutorial.className = "tutorial-card is-docked";
    document.body.append(tutorial);
    try {
      // D10 (under the card) is 5 px from the tap and D9 (visible) 14: D10 would win.
      placeEnds(
        { [`${uno}:d9`]: { x: 186, y: 198 }, [`${uno}:d10`]: { x: 200, y: 203 } },
        { ".tutorial-card": { left: 0, top: 202, right: 1000, bottom: 800 } },
      );
      const before = viewportOf(container);
      tap(container, svg, 200, 198);
      expect(pendingPins(container)).toBe(0);
      expect(props.onApply).not.toHaveBeenCalled();
      expect(hint()?.textContent ?? "").not.toContain("tap the other pin");
      expectCovered(container, before);
    } finally {
      tutorial.remove();
    }
  });
});

describe("what is on top of a pin", () => {
  /**
   * jsdom has no elementFromPoint. Stand one in that answers `top(x, y)`, and
   * take it away again after the test.
   */
  function stubTopmost(top: (x: number, y: number) => Element | null) {
    const spy = vi.fn(top);
    Object.defineProperty(document, "elementFromPoint", { value: spy, configurable: true, writable: true });
    return spy;
  }
  afterEach(() => {
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    document.querySelectorAll("[data-test-overlay]").forEach((el) => el.remove());
  });
  const overlay = () => {
    const el = document.createElement("div");
    el.setAttribute("data-test-overlay", "");
    document.body.append(el);
    return el;
  };

  it("a pin whose centre is under something else is never picked", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const cover = overlay();
    const d9 = pinEl(container, uno, "d9");
    placeEnds({ [`${uno}:d9`]: { x: 188, y: 200 }, [`${uno}:d10`]: { x: 203, y: 200 } });
    // D10's centre is under an overlay the COVERS list doesn't know about.
    stubTopmost((x) => (x === 203 ? cover : d9.querySelector("circle")));
    const before = viewportOf(container);
    tap(container, svg, 200, 200); // D10 3 px away, D9 12
    expect(pendingPins(container)).toBe(0);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(hint()?.textContent ?? "").not.toContain("tap the other pin");
    expect(viewportOf(container)).toEqual(before);
    expect(hint()).toHaveTextContent(COVERED_MESSAGE);
  });

  it("a pin whose own circle is on top is still picked", () => {
    const { container, svg, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const d10 = pinEl(container, uno, "d10");
    const d9 = pinEl(container, uno, "d9");
    placeEnds({ [`${uno}:d9`]: { x: 188, y: 200 }, [`${uno}:d10`]: { x: 203, y: 200 } });
    stubTopmost((x) => (x === 203 ? d10 : d9).querySelector("circle"));
    tap(container, svg, 200, 200);
    expect(d10).toHaveAttribute("data-pending", "true");
    expect(hint()).toHaveTextContent("Arduino Uno R3 · D10 — tap the other pin");
  });

  it("only pins within 30 px of the tap are looked at", () => {
    const { container, svg, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3").id;
    const d10 = pinEl(container, uno, "d10");
    placeEnds({ [`${uno}:d9`]: { x: 240, y: 200 }, [`${uno}:d10`]: { x: 203, y: 200 } });
    const top = stubTopmost(() => d10.querySelector("circle"));
    tap(container, svg, 200, 200); // D10 3 px away, D9 40
    expect(top).toHaveBeenCalledWith(203, 200);
    expect(top).not.toHaveBeenCalledWith(240, 200);
    expect(d10).toHaveAttribute("data-pending", "true");
  });
});

describe("read-only", () => {
  it("read-only: a tapped pin is selected, nothing pending, pinch still zooms", () => {
    const { container, svg, props, design } = diagramSetup({ readOnly: true });
    const sensor = partOf(design, "hc-sr04").id;
    tap(container, pinEl(container, sensor, "vcc"));
    expect(props.onSelect).toHaveBeenCalledWith({ kind: "pin", ref: { part: sensor, pin: "vcc" } });
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toBeNull();
    const before = viewportOf(container);
    fireEvent.pointerDown(svg, finger(1, 100, 200));
    fireEvent.pointerDown(svg, finger(2, 200, 200));
    fireEvent.pointerMove(svg, finger(2, 300, 200));
    fireEvent.pointerUp(svg, finger(2, 300, 200));
    fireEvent.pointerUp(svg, finger(1, 100, 200));
    expect(viewportOf(container).zoom).toBeCloseTo(before.zoom * 2);
    expect(pendingPins(container)).toBe(0);
  });
});

describe("cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  /** A test supply and a test load, each with one free USB-C port. */
  function ported() {
    const supply = addPart(newDesign("Ports"), "test-supply", { x: 0, y: 0 });
    const load = addPart(supply.design, "test-load", { x: 400, y: 0 });
    return { design: load.design, supply: supply.partId!, load: load.partId! };
  }

  it("a pin then a port says they don't mix and clears pending", () => {
    const d = addPart(unoAndSensor().design, "test-supply", { x: 700, y: 0 });
    const { container } = appSetup(d.design);
    const uno = partOf(d.design, "arduino-uno-r3").id;
    tap(container, pinEl(container, uno, "d9"));
    tap(container, portEl(container, d.partId!, "usb"));
    expect(pendingPins(container)).toBe(0);
    expect(hint()).toHaveTextContent("Ports connect to ports, pins to pins.");
  });

  it("tap a port then a port makes a cable", () => {
    const { design, supply, load } = ported();
    const { container } = appSetup(design);
    tap(container, portEl(container, supply, "usb"));
    expect(portEl(container, supply, "usb")).toHaveAttribute("data-pending", "true");
    expect(hint()).toHaveTextContent("Test supply · USB-C out — tap the other port");
    expect(within(hint()!).getByRole("button", { name: "Cancel cable" })).toHaveTextContent(/^Cancel$/);
    tap(container, portEl(container, load, "usb"));
    expect(cableCount(container)).toBe(1);
    expect(container.querySelector("[data-cable]")).toHaveAttribute("data-selected", "true");
    expect(hint()).toBeNull();
    fireEvent.click(undoBtn());
    expect(cableCount(container)).toBe(0);
    expect(undoBtn()).toBeDisabled();
  });
});
