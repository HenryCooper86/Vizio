// At the part and wire caps, adding is refused and the maker is told why.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { MAX_PARTS, MAX_WIRES, type Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import type { SaveResult } from "../storage/store";
import { withParts, withWires } from "../test/limits";
import { Diagram } from "./Diagram";

const PARTS_LIMIT = "This design has reached the limit of 200 parts.";
const WIRES_LIMIT = "This design has reached the limit of 600 wires.";

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });
const ptr = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true });
const partOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!;
const pinEl = (c: HTMLElement, part: string, pin: string) =>
  c.querySelector(`[data-pin="${part}:${pin}"]`) as SVGGElement;
const partCount = (c: HTMLElement) => c.querySelectorAll("[data-part]").length;
const wireCount = (c: HTMLElement) => c.querySelectorAll("[data-wire]").length;
const undoBtn = () => screen.getByRole("button", { name: "Undo" });

function appSetup(design: Design) {
  const r = render(<App initial={design} store={okStore()} />);
  const svg = r.container.querySelector("svg[data-canvas]") as SVGSVGElement;
  return { ...r, svg, uno: partOf(design, "arduino-uno-r3"), driver: partOf(design, "l298n") };
}

describe("part cap", () => {
  it("adding a part from the library at the cap is refused with a notice", async () => {
    const { container } = appSetup(withParts(obstacleCar()));
    expect(partCount(container)).toBe(MAX_PARTS);
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await userEvent.click(within(lib).getByRole("button", { name: /Arduino Uno R3/ }));
    expect(partCount(container)).toBe(MAX_PARTS);
    expect(screen.getByText(PARTS_LIMIT)).toBeInTheDocument();
    expect(undoBtn()).toBeDisabled();
  });

  it("Duplicate at the cap is refused with a notice", async () => {
    const { container, uno } = appSetup(withParts(obstacleCar()));
    const body = container.querySelector(`[data-part="${uno.id}"] [data-body]`) as SVGRectElement;
    fireEvent.pointerDown(body, ptr(300, 300));
    fireEvent.pointerUp(body, ptr(300, 300));
    await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(partCount(container)).toBe(MAX_PARTS);
    expect(screen.getByText(PARTS_LIMIT)).toBeInTheDocument();
    expect(undoBtn()).toBeDisabled();
  });

  it("below the cap a part is added and no notice shows", async () => {
    const { container } = appSetup(withParts(obstacleCar(), MAX_PARTS - 1));
    const lib = screen.getByRole("complementary", { name: "Parts library" });
    await userEvent.click(within(lib).getByRole("button", { name: /Arduino Uno R3/ }));
    expect(partCount(container)).toBe(MAX_PARTS);
    expect(screen.queryByText(PARTS_LIMIT)).not.toBeInTheDocument();
  });
});

describe("wire cap", () => {
  it("a keyboard wire at the cap is refused with a notice", async () => {
    const user = userEvent.setup();
    const { container } = appSetup(withWires(obstacleCar()));
    expect(wireCount(container)).toBe(MAX_WIRES);
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "L298N motor driver, pin ENA" }).focus());
    await user.keyboard(" ");
    expect(wireCount(container)).toBe(MAX_WIRES);
    expect(screen.getByText(WIRES_LIMIT)).toBeInTheDocument();
    expect(document.querySelector("[data-announce]")).not.toHaveTextContent("Choose the other pin");
    expect(undoBtn()).toBeDisabled();
  });

  it("the diagram announces the cap itself when the app shows no notice", async () => {
    const user = userEvent.setup();
    const design = withWires(obstacleCar());
    const props = {
      design, warnings: [], selection: null, highlight: null, readOnly: false,
      onSelect: vi.fn(), onPreview: vi.fn(), onCommit: vi.fn(), onApply: vi.fn(),
    };
    render(<Diagram {...props} />);
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D9" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "L298N motor driver, pin ENA" }).focus());
    await user.keyboard(" ");
    expect(props.onApply).not.toHaveBeenCalled();
    expect(document.querySelector("[data-announce]")).toHaveTextContent(WIRES_LIMIT);
  });

  it("a dragged wire at the cap is refused with a notice", () => {
    const { container, svg, uno, driver } = appSetup(withWires(obstacleCar()));
    fireEvent.pointerDown(pinEl(container, uno.id, "d9"), ptr(100, 100));
    fireEvent.pointerMove(svg, ptr(200, 150));
    fireEvent.pointerMove(pinEl(container, driver.id, "ena"), ptr(300, 200));
    fireEvent.pointerUp(pinEl(container, driver.id, "ena"), ptr(300, 200));
    expect(wireCount(container)).toBe(MAX_WIRES);
    expect(screen.getByText(WIRES_LIMIT)).toBeInTheDocument();
  });

  it("a duplicate wire at the cap still says the pins are connected", async () => {
    const user = userEvent.setup();
    appSetup(withWires(obstacleCar()));
    act(() => screen.getByRole("button", { name: "Arduino Uno R3, pin D4" }).focus());
    await user.keyboard("{Enter}");
    act(() => screen.getByRole("button", { name: "L298N motor driver, pin IN1" }).focus());
    await user.keyboard("{Enter}"); // D4–IN1 already exists
    expect(document.querySelector("[data-announce]")).toHaveTextContent("Those pins are already connected.");
    expect(screen.queryByText(WIRES_LIMIT)).not.toBeInTheDocument();
  });
});
