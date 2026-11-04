import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import App from "../App";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { addCable, addPart, deletePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { getPart } from "../parts/catalog";
import type { SaveResult } from "../storage/store";
import { renderToStaticMarkup } from "react-dom/server";
import { createRef } from "react";
import { Diagram, type DiagramControls } from "./Diagram";
import { cablePath } from "./CableView";
import { partBox, portPoint, pinPoint } from "./layout";
import { PartBox } from "./PartBox";
import type { Selection } from "./useDesign";

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });
const ptr = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true });
const partOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!;
const partEl = (c: HTMLElement, id: string) => c.querySelector(`[data-part="${id}"]`) as SVGGElement;
const bodyOf = (c: HTMLElement, id: string) => partEl(c, id).querySelector("[data-body]") as SVGRectElement;
const pinEl = (c: HTMLElement, part: string, pin: string) =>
  c.querySelector(`[data-pin="${part}:${pin}"]`) as SVGGElement;
const wireCount = (c: HTMLElement) => c.querySelectorAll("[data-wire]").length;
const undoBtn = () => screen.getByRole("button", { name: "Undo" });
// The diagram's polite live region (the top bar has its own status for saving).
const status = () => document.querySelector("[data-announce]")!;

function appSetup(design: Design = obstacleCar()) {
  const r = render(<App initial={design} store={okStore()} />);
  const svg = r.container.querySelector("svg[data-canvas]") as SVGSVGElement;
  return {
    ...r,
    design,
    svg,
    uno: partOf(design, "arduino-uno-r3"),
    driver: partOf(design, "l298n"),
  };
}

/** The part elements the diagram marks with a warning. */
const warned = (c: HTMLElement) =>
  [...c.querySelectorAll("[data-part][data-warning]")].map((e) => e.getAttribute("data-part")).sort();

function diagramSetup(over: Partial<Parameters<typeof Diagram>[0]> = {}) {
  const design = over.design ?? obstacleCar();
  const props: Parameters<typeof Diagram>[0] = {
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

describe("keyboard wiring", () => {
  it("keyboard connect creates one wire and one undo step", async () => {
    const user = userEvent.setup();
    const { container } = appSetup();
    const before = wireCount(container);
    const d9 = screen.getByRole("button", { name: "Arduino Uno R3, pin D9" });
    act(() => d9.focus());
    await user.keyboard("{Enter}");
    expect(status()).toHaveTextContent("Choose the other pin");
    const ena = screen.getByRole("button", { name: "L298N motor driver, pin ENA" });
    act(() => ena.focus());
    await user.keyboard(" ");
    expect(wireCount(container)).toBe(before + 1);
    expect(status()).toHaveTextContent(/Wire added/);
    await user.click(undoBtn());
    expect(wireCount(container)).toBe(before);
    expect(undoBtn()).toBeDisabled();
  });

  it("Escape cancels a pending wire", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    const before = wireCount(container);
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    expect(pinEl(container, uno.id, "d9")).toHaveAttribute("data-pending", "true");
    expect(pinEl(container, uno.id, "d9")).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("{Escape}");
    expect(pinEl(container, uno.id, "d9")).not.toHaveAttribute("data-pending");
    expect(status()).toHaveTextContent("Wire cancelled");
    // The next pin starts a new wire instead of finishing the old one.
    act(() => screen.getByRole("button", { name: "L298N motor driver, pin ENA" }).focus());
    await user.keyboard("{Enter}");
    expect(wireCount(container)).toBe(before);
    expect(status()).toHaveTextContent("Choose the other pin");
    expect(undoBtn()).toBeDisabled();
  });

  // A66: the pending ring is dashed, so it doesn't read as the (solid) focus ring.
  it("draws the pending ring dashed", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    expect(pinEl(container, uno.id, "d9").querySelector(".pin-ring")).toHaveAttribute("stroke-dasharray");
    expect(pinEl(container, uno.id, "d8").querySelector(".pin-ring")).not.toHaveAttribute("stroke-dasharray");
  });

  // A70: only the waiting pin is a pressed toggle; the others are plain buttons.
  it("puts aria-pressed on the pending pin only", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    expect(container.querySelectorAll("[data-pin][aria-pressed]")).toHaveLength(0);
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    expect(pinEl(container, uno.id, "d9")).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelectorAll("[data-pin][aria-pressed]")).toHaveLength(1);
  });

  // A67: Escape in a text field belongs to the field, not to the pending wire.
  it("Escape in a text field leaves the pending wire waiting", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    fireEvent.keyDown(screen.getByLabelText("Design name"), { key: "Escape" });
    expect(pinEl(container, uno.id, "d9")).toHaveAttribute("data-pending", "true");
  });

  // A89: Escape that closes the Export menu stops there.
  it("Escape that closes the Export menu leaves the pending wire waiting", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Export" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(pinEl(container, uno.id, "d9")).toHaveAttribute("data-pending", "true");
  });

  // A89: an Escape something else already handled (preventDefault) isn't the diagram's.
  it("ignores an Escape that was already handled", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    e.preventDefault();
    act(() => {
      window.dispatchEvent(e);
    });
    expect(pinEl(container, uno.id, "d9")).toHaveAttribute("data-pending", "true");
  });

  // A68: a pending pin whose part went away (undo, another tab) is dropped.
  it("drops the pending pin when its part goes away", async () => {
    const user = userEvent.setup();
    const { container, props, rerender, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3");
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    expect(pinEl(container, uno.id, "d9")).toHaveAttribute("data-pending", "true");
    rerender(<Diagram {...props} design={deletePart(design, uno.id)} />);
    rerender(<Diagram {...props} design={design} />);
    expect(pinEl(container, uno.id, "d9")).not.toHaveAttribute("data-pending");
    act(() => screen.getByRole("button", { name: "L298N motor driver, pin ENA" }).focus());
    await user.keyboard("{Enter}");
    expect(status()).toHaveTextContent("Choose the other pin");
  });

  it("pins use a roving tabindex: one tab stop per part, arrows move within it", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    const pins = [...partEl(container, uno.id).querySelectorAll("[data-pin]")];
    expect(pins.filter((p) => p.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(pins.filter((p) => p.getAttribute("tabindex") === "-1")).toHaveLength(pins.length - 1);
    act(() => (pins[0] as SVGGElement).focus());
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(pins[1]);
    expect(pins[1]).toHaveAttribute("tabindex", "0");
    expect(pins[0]).toHaveAttribute("tabindex", "-1");
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(pins[0]);
  });

  it("a pin to itself or a duplicate wire is a no-op", async () => {
    const user = userEvent.setup();
    const { container } = appSetup();
    const before = wireCount(container);
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D4" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "L298N motor driver, pin IN1" }).focus());
    await user.keyboard("{Enter}"); // D4–IN1 already exists
    expect(wireCount(container)).toBe(before);
    expect(undoBtn()).toBeDisabled();
  });
});

describe("pointer wiring", () => {
  it("dragging from one pin to another adds one wire", async () => {
    const { container, svg, uno, driver } = appSetup();
    const before = wireCount(container);
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    expect(container.querySelector("[data-draft]")).not.toBeNull();
    fireEvent.pointerMove(pinEl(container, driver.id, "ena"), ptr(300, 200));
    expect(pinEl(container, driver.id, "ena")).toHaveAttribute("data-target", "true");
    fireEvent.pointerUp(pinEl(container, driver.id, "ena"), ptr(300, 200));
    expect(wireCount(container)).toBe(before + 1);
    expect(container.querySelector("[data-draft]")).toBeNull();
    await userEvent.click(undoBtn());
    expect(wireCount(container)).toBe(before);
    expect(undoBtn()).toBeDisabled();
  });

  it("releasing on empty space cancels", () => {
    const { container, svg, uno } = appSetup();
    const before = wireCount(container);
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    fireEvent.pointerUp(svg, ptr(200, 150));
    expect(wireCount(container)).toBe(before);
    expect(container.querySelector("[data-draft]")).toBeNull();
    expect(undoBtn()).toBeDisabled();
  });

  it("Escape cancels a wire drag", () => {
    const { container, svg, uno, driver } = appSetup();
    const before = wireCount(container);
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector("[data-draft]")).toBeNull();
    fireEvent.pointerUp(pinEl(container, driver.id, "ena"), ptr(300, 200));
    expect(wireCount(container)).toBe(before);
  });

  it("a click on a pin selects it", () => {
    const { container, uno } = appSetup();
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), ptr(100, 100));
    fireEvent.pointerUp(pinEl(container, uno.id, "d9"), ptr(100, 100));
    expect(screen.getByText("D9 · digital, PWM, 5 V logic")).toBeInTheDocument();
  });
});

describe("lost pointer capture (R28)", () => {
  it("pointercancel during a part drag puts the part back", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3");
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(360, 340));
    fireEvent.pointerCancel(svg, ptr(360, 340));
    expect(vi.mocked(props.onPreview).mock.lastCall![0]).toBe(design);
    expect(props.onCommit).toHaveBeenCalledTimes(1);
  });

  it("lostpointercapture ends every gesture so the canvas never sticks", () => {
    const { container, svg, props, design } = diagramSetup();
    const uno = partOf(design, "arduino-uno-r3");
    const driver = partOf(design, "l298n");

    // Part drag
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(360, 340));
    fireEvent.lostPointerCapture(svg, { pointerId: 1 });
    expect(vi.mocked(props.onPreview).mock.lastCall![0]).toBe(design);

    // Wire
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    expect(container.querySelector("[data-draft]")).not.toBeNull();
    fireEvent.lostPointerCapture(svg, { pointerId: 1 });
    expect(container.querySelector("[data-draft]")).toBeNull();
    fireEvent.pointerUp(pinEl(container, driver.id, "ena"), ptr(300, 200));
    expect(props.onApply).not.toHaveBeenCalled();

    // Pan
    fireEvent.pointerDown(svg, ptr(10, 10));
    fireEvent.pointerMove(svg, ptr(60, 10));
    expect(svg).toHaveClass("is-panning");
    fireEvent.lostPointerCapture(svg, { pointerId: 1 });
    expect(svg).not.toHaveClass("is-panning");

    // A new gesture still starts.
    vi.mocked(props.onPreview).mockClear();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(340, 300));
    expect(props.onPreview).toHaveBeenCalled();
  });
});

describe("deleting", () => {
  it("Delete removes selected part and its wires", async () => {
    const { container, driver, design } = appSetup();
    const attached = design.wires.filter((w) => w.a.part === driver.id || w.b.part === driver.id).length;
    expect(attached).toBeGreaterThan(0);
    fireEvent.pointerDown(bodyOf(container, driver.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, driver.id), ptr(300, 300));
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(partEl(container, driver.id)).toBeNull();
    expect(wireCount(container)).toBe(design.wires.length - attached);
    await userEvent.click(undoBtn());
    expect(partEl(container, driver.id)).not.toBeNull();
    expect(wireCount(container)).toBe(design.wires.length);
    expect(undoBtn()).toBeDisabled();
  });

  it("Backspace removes the selected wire", () => {
    const { container, design } = appSetup();
    const w = design.wires[0];
    const hit = container.querySelector(`[data-wire="${w.id}"] [data-hit]`)!;
    fireEvent.pointerDown(hit, ptr(1, 1));
    fireEvent.pointerUp(hit, ptr(1, 1));
    fireEvent.keyDown(document.body, { key: "Backspace" });
    expect(container.querySelector(`[data-wire="${w.id}"]`)).toBeNull();
  });

  it("Delete does nothing while typing in a field", async () => {
    const user = userEvent.setup();
    const { container, driver } = appSetup();
    fireEvent.pointerDown(bodyOf(container, driver.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, driver.id), ptr(300, 300));
    await user.click(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Delete}{Backspace}");
    expect(partEl(container, driver.id)).not.toBeNull();
  });

  it("Delete does nothing in read-only mode", () => {
    const design = obstacleCar();
    const driver = partOf(design, "l298n");
    const { props } = diagramSetup({ design, readOnly: true, selection: { kind: "part", id: driver.id } });
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(props.onApply).not.toHaveBeenCalled();
  });
});

describe("selection card", () => {
  it("rename commits on blur and reverts on Escape", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), ptr(300, 300));
    const name = screen.getByRole("textbox", { name: "Name" });
    expect(name).toHaveValue("Arduino Uno R3");
    await user.clear(name);
    await user.type(name, "Brain");
    expect(within(partEl(container, uno.id) as unknown as HTMLElement).queryByText("Brain")).toBeNull();
    await user.tab(); // blur commits
    expect(within(partEl(container, uno.id) as unknown as HTMLElement).getByText("Brain")).toBeInTheDocument();
    expect(undoBtn()).toBeEnabled();

    await user.click(name);
    await user.clear(name);
    await user.type(name, "Something else{Escape}");
    expect(name).toHaveValue("Brain");
    await user.tab();
    expect(within(partEl(container, uno.id) as unknown as HTMLElement).getByText("Brain")).toBeInTheDocument();
    await user.click(undoBtn());
    expect(undoBtn()).toBeDisabled(); // only the one rename was recorded
  });

  it("rename commits on Enter", async () => {
    const user = userEvent.setup();
    const { container, uno } = appSetup();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), ptr(300, 300));
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Brain{Enter}");
    expect(within(partEl(container, uno.id) as unknown as HTMLElement).getByText("Brain")).toBeInTheDocument();
  });

  it('toggling L298N "5V regulator jumper fitted" is one undo step and changes warnings', async () => {
    const user = userEvent.setup();
    const { container, driver } = appSetup();
    const warnedBefore = warned(container);
    fireEvent.pointerDown(bodyOf(container, driver.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, driver.id), ptr(300, 300));
    const box = screen.getByRole("checkbox", { name: "5V regulator jumper fitted" });
    const help = getPart("l298n")!.settings!.find((s) => s.id === "reg5v")!.help;
    expect(box).toHaveAccessibleDescription(help);
    expect(box).toBeChecked();
    await user.click(box);
    expect(box).not.toBeChecked();
    expect(warned(container)).not.toEqual(warnedBefore);
    await user.click(undoBtn());
    expect(screen.getByRole("checkbox", { name: "5V regulator jumper fitted" })).toBeChecked();
    expect(warned(container)).toEqual(warnedBefore);
    expect(undoBtn()).toBeDisabled();
  });

  it("number settings commit valid input and revert invalid input", async () => {
    const user = userEvent.setup();
    const r = addPart(newDesign("T"), "lm2596", { x: 0, y: 0 });
    const { container } = appSetup(r.design);
    fireEvent.pointerDown(bodyOf(container, r.partId!), ptr(10, 10));
    fireEvent.pointerUp(bodyOf(container, r.partId!), ptr(10, 10));
    const input = screen.getByRole("spinbutton", { name: /Output voltage/ });
    expect(input).toHaveValue(5);
    expect(input).toHaveAttribute("min", "1.25");
    expect(input).toHaveAttribute("max", "35");
    expect(input).toHaveAttribute("step", "0.1");
    expect(input).toHaveAccessibleDescription(/trimmer/);
    await user.clear(input);
    await user.type(input, "99{Enter}");
    expect(input).toHaveValue(5);
    expect(undoBtn()).toBeDisabled();
    await user.clear(input);
    await user.type(input, "6.5");
    await user.tab();
    expect(input).toHaveValue(6.5);
    expect(undoBtn()).toBeEnabled();
  });

  it("choice settings use a select", async () => {
    const user = userEvent.setup();
    const r = addPart(newDesign("T"), "aa-pack-4", { x: 0, y: 0 });
    const { container } = appSetup(r.design);
    fireEvent.pointerDown(bodyOf(container, r.partId!), ptr(10, 10));
    fireEvent.pointerUp(bodyOf(container, r.partId!), ptr(10, 10));
    const select = screen.getByRole("combobox", { name: "Cell type" });
    await user.selectOptions(select, "nimh");
    expect(select).toHaveValue("nimh");
    expect(undoBtn()).toBeEnabled();
  });

  it("Duplicate and Delete buttons", async () => {
    const user = userEvent.setup();
    const { container, uno, design } = appSetup();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), ptr(300, 300));
    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(container.querySelectorAll("[data-part]")).toHaveLength(design.parts.length + 1);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(container.querySelectorAll("[data-part]")).toHaveLength(design.parts.length);
    expect(partEl(container, uno.id)).not.toBeNull(); // the copy was selected and deleted
  });

  it("pin card describes D9 as PWM", () => {
    const design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    diagramSetup({ design, selection: { kind: "pin", ref: { part: uno.id, pin: "d9" } } });
    expect(screen.getByText("D9 · digital, PWM, 5 V logic")).toBeInTheDocument();
  });

  it("pin card describes power and ground pins in plain words", () => {
    const design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    const sel = (pin: string): Selection => ({ kind: "pin", ref: { part: uno.id, pin } });
    const { rerender, props } = diagramSetup({ design, selection: sel("5v") });
    expect(screen.getByText("5V · power, 5 V")).toBeInTheDocument();
    rerender(<Diagram {...props} selection={sel("gnd1")} />);
    expect(screen.getByText("GND · ground")).toBeInTheDocument();
    rerender(<Diagram {...props} selection={sel("a4")} />);
    expect(screen.getByText("A4 · digital, analog input, I2C SDA, 5 V logic")).toBeInTheDocument();
  });

  it("wire card shows from and to, and deletes", async () => {
    const user = userEvent.setup();
    const { container, design } = appSetup();
    const w = design.wires.find((x) => x.b.pin === "in1")!; // Uno D4 → L298N IN1
    const hit = container.querySelector(`[data-wire="${w.id}"] [data-hit]`)!;
    fireEvent.pointerDown(hit, ptr(1, 1));
    fireEvent.pointerUp(hit, ptr(1, 1));
    expect(screen.getByText("Arduino Uno R3 · D4 → L298N motor driver · IN1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(container.querySelector(`[data-wire="${w.id}"]`)).toBeNull();
  });

  it("read-only shows the information without editing controls", () => {
    const design = obstacleCar();
    const driver = partOf(design, "l298n");
    diagramSetup({ design, readOnly: true, selection: { kind: "part", id: driver.id } });
    expect(screen.getByRole("heading", { name: "L298N motor driver" })).toBeInTheDocument();
    expect(screen.getByText("5V regulator jumper fitted")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull();
  });

  it("names with markup show as text in the card", () => {
    let design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    design = { ...design, parts: design.parts.map((p) => (p.id === uno.id ? { ...p, name: "<b>x</b>" } : p)) };
    const { container } = diagramSetup({ design, readOnly: true, selection: { kind: "part", id: uno.id } });
    expect(screen.getByRole("heading", { name: "<b>x</b>" })).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
  });

  it("the card goes away when its part is deleted", () => {
    let design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    const { rerender, props } = diagramSetup({ design, selection: { kind: "part", id: uno.id } });
    expect(screen.getByRole("textbox", { name: "Name" })).toBeInTheDocument();
    design = deletePart(design, uno.id);
    rerender(<Diagram {...props} design={design} />);
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
  });
});

describe("fix round 1 (R29)", () => {
  /** Press Tab until `match` is focused (keyboard only), failing after `max` presses. */
  async function tabTo(user: ReturnType<typeof userEvent.setup>, match: (el: Element) => boolean, max = 200) {
    for (let i = 0; i < max; i++) {
      await user.tab();
      if (document.activeElement && match(document.activeElement)) return document.activeElement as HTMLElement;
    }
    throw new Error("never reached by Tab");
  }
  const named = (name: string | RegExp) => (el: Element) => {
    const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
    return typeof name === "string" ? label === name : name.test(label);
  };

  it("keyboard only: Tab to the L298N part, Enter, toggle the 5V regulator jumper", async () => {
    const user = userEvent.setup();
    const { container, driver } = appSetup();
    const warnedBefore = warned(container);
    const btn = await tabTo(user, named("L298N motor driver, select part"));
    expect(btn).toHaveAttribute("role", "button");
    // The part button comes before that part's pin tab stop.
    const stops = [...partEl(container, driver.id).querySelectorAll('[tabindex="0"]')];
    expect(stops[0]).toBe(btn);
    expect(stops[1]).toHaveAttribute("data-pin");
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "L298N motor driver" }));
    const box = await tabTo(user, (el) => el === screen.queryByRole("checkbox", { name: "5V regulator jumper fitted" }), 10);
    expect(box).toBeChecked();
    await user.keyboard(" ");
    expect(screen.getByRole("checkbox", { name: "5V regulator jumper fitted" })).not.toBeChecked();
    expect(warned(container)).not.toEqual(warnedBefore);
    expect(undoBtn()).toBeEnabled();
  });

  it("Space on a part button selects it too", async () => {
    const user = userEvent.setup();
    appSetup();
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, select part" }).focus());
    await user.keyboard(" ");
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Arduino Uno R3");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Arduino Uno R3" }));
  });

  it("keyboard only: from a pin card, select an attached wire and delete it", async () => {
    const user = userEvent.setup();
    const { container, design } = appSetup();
    const right = design.parts.find((p) => p.name === "Right motor")!;
    const wire = design.wires.find((w) => w.b.part === right.id && w.b.pin === "m1")!;
    await tabTo(user, named(/^Right motor, pin /));
    expect(screen.getByText("To L298N motor driver · OUT3")).toBeInTheDocument();
    const select = await tabTo(user, named(/^Select wire/), 10);
    expect(select).toHaveTextContent("Select wire");
    await user.keyboard("{Enter}");
    expect(container.querySelector(`[data-wire="${wire.id}"]`)).toHaveAttribute("data-selected", "true");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Power wire" }));
    await tabTo(user, (el) => el.textContent === "Delete", 10);
    await user.keyboard("{Enter}");
    expect(container.querySelector(`[data-wire="${wire.id}"]`)).toBeNull();
    expect(wireCount(container)).toBe(design.wires.length - 1);
  });

  it("keyboard only: select the Uno (not last) by its part button, delete the D5 wire from the part card (R30)", async () => {
    const user = userEvent.setup();
    const { container, uno, design } = appSetup();
    expect(design.parts[design.parts.length - 1].id).not.toBe(uno.id);
    const wire = design.wires.find((w) => w.a.part === uno.id && w.a.pin === "d5")!;
    await tabTo(user, named("Arduino Uno R3, select part"));
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Arduino Uno R3" }));
    expect(screen.getByText("D5 → L298N motor driver · IN2")).toBeInTheDocument();
    await tabTo(user, named(/^Delete wire from D5 /), 40);
    await user.keyboard("{Enter}");
    expect(container.querySelector(`[data-wire="${wire.id}"]`)).toBeNull();
    expect(wireCount(container)).toBe(design.wires.length - 1);
    await user.click(undoBtn());
    expect(container.querySelector(`[data-wire="${wire.id}"]`)).not.toBeNull();
    expect(undoBtn()).toBeDisabled();
  });

  it("the part card lists every attached wire with Select wire and Delete wire", async () => {
    const user = userEvent.setup();
    const { container, driver, design } = appSetup();
    const attached = design.wires.filter((w) => w.a.part === driver.id || w.b.part === driver.id);
    fireEvent.pointerDown(bodyOf(container, driver.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, driver.id), ptr(300, 300));
    const list = screen.getByRole("list", { name: "Wires" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(attached.length);
    expect(within(list).getAllByRole("button", { name: /^Select wire/ })).toHaveLength(attached.length);
    expect(within(list).getAllByRole("button", { name: /^Delete wire/ })).toHaveLength(attached.length);
    expect(within(list).getByText("IN1 → Arduino Uno R3 · D4")).toBeInTheDocument();
    await user.click(within(list).getByRole("button", { name: "Select wire from IN1 to Arduino Uno R3 · D4" }));
    const w = design.wires.find((x) => x.b.part === driver.id && x.b.pin === "in1")!;
    expect(container.querySelector(`[data-wire="${w.id}"]`)).toHaveAttribute("data-selected", "true");
  });

  it("the pin card's Delete wire removes that wire", async () => {
    const user = userEvent.setup();
    const { container, uno, design } = appSetup();
    fireEvent.pointerDown(pinEl(container, uno.id, "d4"), ptr(1, 1));
    fireEvent.pointerUp(pinEl(container, uno.id, "d4"), ptr(1, 1));
    expect(screen.getByText("To L298N motor driver · IN1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Delete wire/ }));
    expect(wireCount(container)).toBe(design.wires.length - 1);
    expect(screen.getByText("Not connected.")).toBeInTheDocument();
  });

  it("read-only pin card lists wires without Delete wire", () => {
    const design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    diagramSetup({ design, readOnly: true, selection: { kind: "pin", ref: { part: uno.id, pin: "d4" } } });
    expect(screen.getByRole("button", { name: /^Select wire/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete wire/ })).toBeNull();
  });

  it("every part on screen has a part button; the export has none", () => {
    const { container } = diagramSetup();
    expect(container.querySelectorAll("[data-part-select]")).toHaveLength(obstacleCar().parts.length);
    const html = renderToStaticMarkup(<svg><PartBox part={obstacleCar().parts[1]} /></svg>);
    expect(html).not.toContain("data-part-select");
    expect(html).not.toContain("tabindex");
    expect(html).not.toContain("role=");
  });

  it("a name being typed is kept when another part is clicked", async () => {
    const user = userEvent.setup();
    const { container, uno, driver } = appSetup();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), ptr(300, 300));
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Brain");
    fireEvent.pointerDown(bodyOf(container, driver.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, driver.id), ptr(300, 300));
    expect(within(partEl(container, uno.id) as unknown as HTMLElement).getByText("Brain")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("L298N motor driver");
    await user.click(undoBtn());
    expect(undoBtn()).toBeDisabled(); // one apply
  });

  it("an Escape-reverted or unchanged draft isn't committed when the card goes away", async () => {
    const user = userEvent.setup();
    const { container, uno, driver } = appSetup();
    fireEvent.pointerDown(bodyOf(container, uno.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, uno.id), ptr(300, 300));
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.type(name, "x{Escape}");
    fireEvent.pointerDown(bodyOf(container, driver.id), ptr(300, 300));
    fireEvent.pointerUp(bodyOf(container, driver.id), ptr(300, 300));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "x{Backspace}"); // back to unchanged
    fireEvent.pointerDown(svgOf(container), ptr(5, 5));
    fireEvent.pointerUp(svgOf(container), ptr(5, 5));
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    expect(within(partEl(container, uno.id) as unknown as HTMLElement).getByText("Arduino Uno R3")).toBeInTheDocument();
    expect(undoBtn()).toBeDisabled();
  });

  it("a number being typed is kept when another part is clicked", async () => {
    const user = userEvent.setup();
    let d = addPart(newDesign("T"), "lm2596", { x: 0, y: 0 });
    const reg = d.partId!;
    d = addPart(d.design, "sg90", { x: 400, y: 0 });
    const { container } = appSetup(d.design);
    fireEvent.pointerDown(bodyOf(container, reg), ptr(10, 10));
    fireEvent.pointerUp(bodyOf(container, reg), ptr(10, 10));
    const input = screen.getByRole("spinbutton", { name: /Output voltage/ });
    await user.clear(input);
    await user.type(input, "6.5");
    fireEvent.pointerDown(bodyOf(container, d.partId!), ptr(410, 10));
    fireEvent.pointerUp(bodyOf(container, d.partId!), ptr(410, 10));
    expect(screen.queryByRole("spinbutton", { name: /Output voltage/ })).toBeNull();
    fireEvent.pointerDown(bodyOf(container, reg), ptr(10, 10));
    fireEvent.pointerUp(bodyOf(container, reg), ptr(10, 10));
    expect(screen.getByRole("spinbutton", { name: /Output voltage/ })).toHaveValue(6.5);
    await user.click(undoBtn());
    expect(undoBtn()).toBeDisabled(); // one apply
  });

  it("a draft for a part that was deleted doesn't bring it back", async () => {
    const user = userEvent.setup();
    const design = obstacleCar();
    const uno = partOf(design, "arduino-uno-r3");
    const onApply = vi.fn();
    const { rerender, props } = diagramSetup({ design, onApply, selection: { kind: "part", id: uno.id } });
    await user.type(screen.getByRole("textbox", { name: "Name" }), "zz");
    rerender(<Diagram {...props} design={deletePart(design, uno.id)} />);
    expect(onApply).not.toHaveBeenCalled();
  });
});

const svgOf = (c: HTMLElement) => c.querySelector("svg[data-canvas]") as SVGSVGElement;

describe("cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  const portEl = (c: HTMLElement, part: string, port: string) =>
    c.querySelector(`[data-port="${part}:${port}"]`) as SVGGElement;
  const cableCount = (c: HTMLElement) => c.querySelectorAll("[data-cable]").length;

  /** A test supply and a test load, each with one free USB-C port, and a four-port hub. */
  function ported(cabled = false) {
    let d = newDesign("Ports");
    const supply = addPart(d, "test-supply", { x: 0, y: 0 });
    const load = addPart(supply.design, "test-load", { x: 400, y: 0 });
    const hub = addPart(load.design, "test-hub", { x: 0, y: 300 });
    d = hub.design;
    if (cabled) d = addCable(d, { part: supply.partId!, port: "usb" }, { part: load.partId!, port: "usb" }).design;
    return { design: d, supply: supply.partId!, load: load.partId!, hub: hub.partId! };
  }

  it("dragging from a port to a port adds one cable (one undo step)", async () => {
    const { design, supply, load } = ported();
    const { container, svg } = appSetup(design);
    fireEvent.pointerDown(portEl(container, supply, "usb"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    expect(container.querySelector("[data-draft]")).not.toBeNull();
    fireEvent.pointerMove(portEl(container, load, "usb"), ptr(300, 200));
    expect(portEl(container, load, "usb")).toHaveAttribute("data-target", "true");
    fireEvent.pointerUp(portEl(container, load, "usb"), ptr(300, 200));
    expect(cableCount(container)).toBe(1);
    expect(container.querySelector("[data-draft]")).toBeNull();
    const cable = container.querySelector("[data-cable]")!;
    expect(cable).toHaveAttribute("role", "button");
    expect(cable).toHaveAttribute("aria-label", "Cable: Test supply USB-C out to Test load USB-C in");
    expect(cable).toHaveAttribute("data-selected", "true");
    // Both sockets now show as plugged in.
    expect(portEl(container, supply, "usb").querySelector("rect")).not.toHaveAttribute("stroke-dasharray");
    await userEvent.click(undoBtn());
    expect(cableCount(container)).toBe(0);
    expect(undoBtn()).toBeDisabled();
  });

  it("cable labels are drawn after the part boxes", () => {
    const { design } = ported(true);
    const { container } = appSetup(design);
    const parts = container.querySelector('[data-layer="parts"]')!;
    const labels = container.querySelector('[data-layer="cable-labels"]')!;
    expect(labels).not.toBeNull();
    expect(parts.compareDocumentPosition(labels) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(labels.querySelector("[data-label]")).toHaveTextContent("Cable");
    // Screen readers hear the cable's own aria-label, not its name again as
    // loose text.
    expect(labels).toHaveAttribute("aria-hidden", "true");
  });

  it("a label over a pin lets the pointer through to it", () => {
    const { design: cabled, supply, load } = ported(true);
    const a = portPoint(cabled, { part: supply, port: "usb" })!;
    const b = portPoint(cabled, { part: load, port: "usb" })!;
    const { mid } = cablePath(a, b);
    // Put a third part so that its GND pin sits exactly under the label's centre.
    const probe = addPart(cabled, "test-load", { x: 0, y: 0 });
    const off = pinPoint(probe.design, { part: probe.partId!, pin: "gnd" })!;
    const third = addPart(cabled, "test-load", { x: mid.x - off.x, y: mid.y - off.y });
    const pin = pinPoint(third.design, { part: third.partId!, pin: "gnd" })!;
    expect(pin).toMatchObject({ x: mid.x, y: mid.y });
    const { container } = appSetup(third.design);
    // jsdom has no hit testing, so a drag fired at the pin would pass either
    // way. What lets the pointer through is pointer-events: none, on the
    // label and on the layer that holds it.
    const label = container.querySelector("[data-cable-label]")!;
    expect(label).toHaveAttribute("pointer-events", "none");
    expect(container.querySelector('[data-layer="cable-labels"]')).toHaveAttribute("pointer-events", "none");
  });

  it("keyboard: Enter on a port, then another, adds a cable", async () => {
    const user = userEvent.setup();
    const { design, supply } = ported();
    const { container } = appSetup(design);
    act(() => screen.getByRole("button", { name: "USB-C out port" }).focus());
    await user.keyboard("{Enter}");
    expect(status()).toHaveTextContent("Choose the other port");
    expect(portEl(container, supply, "usb")).toHaveAttribute("aria-pressed", "true");
    act(() => screen.getByRole("button", { name: "USB-C in port" }).focus());
    await user.keyboard(" ");
    expect(cableCount(container)).toBe(1);
    expect(status()).toHaveTextContent("Cable added from Test supply USB-C out to Test load USB-C in.");
    expect(portEl(container, supply, "usb")).not.toHaveAttribute("aria-pressed");
    await user.click(undoBtn());
    expect(cableCount(container)).toBe(0);
    expect(undoBtn()).toBeDisabled();
  });

  // A66: a pending port gets its own dashed outline, apart from the focus look.
  it("outlines a pending port with a dashed ring", async () => {
    const user = userEvent.setup();
    const { design, supply, load } = ported();
    const { container } = appSetup(design);
    expect(portEl(container, supply, "usb").querySelector(".port-pending")).toBeNull();
    act(() => screen.getByRole("button", { name: "USB-C out port" }).focus());
    await user.keyboard("{Enter}");
    expect(portEl(container, supply, "usb").querySelector(".port-pending")).toHaveAttribute("stroke-dasharray");
    expect(portEl(container, load, "usb").querySelector(".port-pending")).toBeNull();
  });

  it("port to pin is refused with the message", async () => {
    const user = userEvent.setup();
    const { design, supply, load } = ported();
    const { container, svg } = appSetup(design);
    const message = "Ports connect to ports, pins to pins.";
    // Keyboard, port first.
    act(() => screen.getByRole("button", { name: "USB-C out port" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "Test load, pin GND" }).focus());
    await user.keyboard("{Enter}");
    expect(status()).toHaveTextContent(message);
    // Keyboard, pin first.
    act(() => screen.getByRole("button", { name: "Test supply, pin OUT" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "USB-C in port" }).focus());
    await user.keyboard("{Enter}");
    expect(status()).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "USB-C in port" })).not.toHaveAttribute("aria-pressed");
    expect(cableCount(container)).toBe(0);
    expect(wireCount(container)).toBe(0);
    expect(undoBtn()).toBeDisabled();
  });

  // Its own tests, so the status holds the message only if the drag set it.
  it.each([
    ["a port onto a pin", "supply", "usb", "load", "gnd"],
    ["a pin onto a port", "supply", "out", "load", "usb"],
  ] as const)("dragging %s is refused with the message", (_n, from, fromId, to, toId) => {
    const { design, supply, load } = ported();
    const ends = { supply, load };
    const { container, svg } = appSetup(design);
    const message = "Ports connect to ports, pins to pins.";
    const el = (side: "supply" | "load", id: string) =>
      id === "usb" ? portEl(container, ends[side], id) : pinEl(container, ends[side], id);
    expect(status()).not.toHaveTextContent(message);
    fireEvent.pointerDown(el(from, fromId), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    fireEvent.pointerMove(el(to, toId), ptr(300, 200));
    expect(el(to, toId)).not.toHaveAttribute("data-target");
    fireEvent.pointerUp(el(to, toId), ptr(300, 200));
    expect(status()).toHaveTextContent(message);
    expect(cableCount(container)).toBe(0);
    expect(wireCount(container)).toBe(0);
    expect(undoBtn()).toBeDisabled();
  });

  it("a busy port is refused with the message", async () => {
    const user = userEvent.setup();
    const { design, hub, load } = ported(true);
    const { container, svg } = appSetup(design);
    act(() => screen.getByRole("button", { name: "USB-C a port" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "USB-C in port" }).focus());
    await user.keyboard("{Enter}");
    expect(status()).toHaveTextContent("That port already has a cable.");
    expect(cableCount(container)).toBe(1);
    // Escape a pending cable, then drag onto the busy port: it says the same.
    act(() => screen.getByRole("button", { name: "USB-C b port" }).focus());
    await user.keyboard("{Enter}{Escape}");
    expect(status()).toHaveTextContent("Cable cancelled.");
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.pointerDown(portEl(container, hub, "b"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    fireEvent.pointerMove(portEl(container, load, "usb"), ptr(300, 200));
    expect(portEl(container, load, "usb")).not.toHaveAttribute("data-target");
    fireEvent.pointerUp(portEl(container, load, "usb"), ptr(300, 200));
    expect(status()).toHaveTextContent("That port already has a cable.");
    expect(cableCount(container)).toBe(1);
    expect(undoBtn()).toBeDisabled();
  });

  // Like wires, cables aren't tab stops (a busy design would have dozens); the
  // pin table and a click select them, and Enter still works on one in focus.
  it("a cable isn't a tab stop, but Enter on it in focus selects it", () => {
    const { design } = ported(true);
    const { container } = appSetup(design);
    const id = design.cables[0].id;
    const cable = container.querySelector(`[data-cable="${id}"]`) as SVGGElement;
    expect(cable).toHaveAttribute("tabindex", "-1");
    expect(cable).toHaveAttribute("role", "button");
    act(() => cable.focus());
    fireEvent.keyDown(cable, { key: "Enter" });
    expect(container.querySelector(`[data-cable="${id}"]`)).toHaveAttribute("data-selected", "true");
  });

  it("Delete removes a selected cable", async () => {
    const { design } = ported(true);
    const { container } = appSetup(design);
    const id = design.cables[0].id;
    const hit = container.querySelector(`[data-cable="${id}"] [data-hit]`)!;
    fireEvent.pointerDown(hit, ptr(1, 1));
    fireEvent.pointerUp(hit, ptr(1, 1));
    expect(container.querySelector(`[data-cable="${id}"]`)).toHaveAttribute("data-selected", "true");
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(container.querySelector(`[data-cable="${id}"]`)).toBeNull();
    await userEvent.click(undoBtn());
    expect(container.querySelector(`[data-cable="${id}"]`)).not.toBeNull();
  });

  it("read-only: no cables can be made", async () => {
    const user = userEvent.setup();
    const { design, supply, load } = ported();
    const { container, svg, props } = diagramSetup({ design, readOnly: true });
    fireEvent.pointerDown(portEl(container, supply, "usb"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    expect(container.querySelector("[data-draft]")).toBeNull();
    fireEvent.pointerUp(portEl(container, load, "usb"), ptr(300, 200));
    expect(props.onSelect).toHaveBeenLastCalledWith({ kind: "port", ref: { part: supply, port: "usb" } });
    act(() => screen.getByRole("button", { name: "USB-C out port" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "USB-C in port" }).focus());
    await user.keyboard("{Enter}");
    expect(props.onApply).not.toHaveBeenCalled();
    // Nor deleted.
    const cabled = ported(true).design;
    const ro = diagramSetup({ design: cabled, readOnly: true, selection: { kind: "cable", id: cabled.cables[0].id } });
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(ro.props.onApply).not.toHaveBeenCalled();
  });

  it("a cable is drawn above the wires and below the parts, labelled above them only when zoomed in", () => {
    const { design } = ported(true);
    const controls = createRef<DiagramControls>();
    const { container } = diagramSetup({ design, controls });
    const layers = [...container.querySelectorAll("[data-layer]")].map((l) => l.getAttribute("data-layer"));
    expect(layers).toEqual(["wires", "cables", "parts", "cable-labels"]);
    const label = () => container.querySelector("[data-cable-label]");
    // No fixture cable type joins two USB-C ports, so it is just "Cable".
    expect(label()).toHaveTextContent("Cable");
    act(() => controls.current!.zoomOut()); // 0.8
    expect(label()).not.toBeNull();
    act(() => controls.current!.zoomOut()); // 0.64
    expect(label()).toBeNull();
    expect(container.querySelector("[data-cable]")).not.toBeNull();
  });

  const SAME = "A cable can't join two ports of the same part.";

  it("two ports of one part by keyboard says so", async () => {
    const user = userEvent.setup();
    const { design } = ported();
    const { container } = appSetup(design);
    act(() => screen.getByRole("button", { name: "USB-C a port" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "USB-C b port" }).focus());
    await user.keyboard("{Enter}");
    expect(status()).toHaveTextContent(SAME);
    expect(cableCount(container)).toBe(0);
  });

  it("two ports of one part by drag says so", () => {
    const { design, hub } = ported();
    const { container, svg } = appSetup(design);
    expect(status()).not.toHaveTextContent(SAME);
    fireEvent.pointerDown(portEl(container, hub, "c"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    fireEvent.pointerMove(portEl(container, hub, "d"), ptr(300, 200));
    fireEvent.pointerUp(portEl(container, hub, "d"), ptr(300, 200));
    expect(status()).toHaveTextContent(SAME);
    expect(cableCount(container)).toBe(0);
  });

  it("deleting a cable by keyboard focuses its first end's part button", () => {
    const { design, supply } = ported(true);
    const { container } = appSetup(design);
    fireEvent.pointerDown(container.querySelector("[data-cable]")!, ptr(10, 10));
    fireEvent.pointerUp(container.querySelector("[data-cable]")!, ptr(10, 10));
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(cableCount(container)).toBe(0);
    expect(document.activeElement).toBe(partEl(container, supply).querySelector("[data-part-select]"));
  });

  it("the cable card's Delete focuses the cable's first end's part button", async () => {
    const { design, supply } = ported(true);
    const { container } = appSetup(design);
    fireEvent.pointerDown(container.querySelector("[data-cable]")!, ptr(10, 10));
    fireEvent.pointerUp(container.querySelector("[data-cable]")!, ptr(10, 10));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(cableCount(container)).toBe(0);
    expect(document.activeElement).toBe(partEl(container, supply).querySelector("[data-part-select]"));
  });

  it("the wire card's Delete focuses its first pin's part button", async () => {
    const { container, svg, design } = appSetup();
    const wire = container.querySelector("[data-wire]")!;
    const first = design.wires.find((w) => w.id === wire.getAttribute("data-wire"))!.a.part;
    fireEvent.pointerDown(wire, ptr(10, 10));
    fireEvent.pointerUp(svg, ptr(10, 10));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(container.querySelector(`[data-wire="${wire.getAttribute("data-wire")}"]`)).toBeNull();
    expect(document.activeElement).toBe(partEl(container, first).querySelector("[data-part-select]"));
  });

  it("a broken cable whose first end is gone hands focus to the other end's part", async () => {
    const { design: base, load } = ported();
    const design = { ...base, cables: [{ id: "c1", a: { part: "gone", port: "usb" }, b: { part: load, port: "usb" } }] };
    const button = (c: HTMLElement) => partEl(c, load).querySelector("[data-part-select]");
    // By the card's Delete.
    const card = diagramSetup({ design, selection: { kind: "cable", id: "c1" } });
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(card.props.onApply).toHaveBeenCalled();
    expect(document.activeElement).toBe(button(card.container));
    card.unmount();
    // By the Delete key.
    const key = diagramSetup({ design, selection: { kind: "cable", id: "c1" } });
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(key.props.onApply).toHaveBeenCalled();
    expect(document.activeElement).toBe(button(key.container));
  });

  it("deleting a wire by keyboard focuses its first pin's part button", () => {
    const { container, svg, design } = appSetup();
    const wire = container.querySelector("[data-wire]")!;
    const first = design.wires.find((w) => w.id === wire.getAttribute("data-wire"))!.a.part;
    fireEvent.pointerDown(wire, ptr(10, 10));
    fireEvent.pointerUp(svg, ptr(10, 10));
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(document.activeElement).toBe(partEl(container, first).querySelector("[data-part-select]"));
  });
});
