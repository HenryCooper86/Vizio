import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { newDesign } from "../design/schema";
import { BottomPanel } from "./BottomPanel";
import { FRAME_MIN_ZOOM, framePins, htmlTarget, type Box } from "./tourTargets";
import { CLEAR_MARGIN } from "./touchPick";
import { PIN_SPACING } from "./layout";

const panel = () => (
  <BottomPanel
    design={newDesign("x")}
    selection={null}
    readOnly={false}
    currency="usd"
    onCurrency={() => {}}
    onSelect={() => {}}
    onApply={() => {}}
  />
);

const old = window.innerWidth;
const setWidth = (w: number) => {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
};
afterEach(() => setWidth(old));

describe("what a step points at", () => {
  it("the Power tab while another tab shows", () => {
    render(panel());
    const el = htmlTarget([{ kind: "power-tab" }], false, 800);
    expect(el).not.toBeNull();
    expect(el).toHaveAttribute("role", "tab");
    expect(el).toHaveTextContent("Power");
  });

  it("the Power panel once its tab is selected", async () => {
    render(panel());
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    const el = htmlTarget([{ kind: "power-tab" }], false, 1280);
    expect(el).toHaveAttribute("role", "tabpanel");
    expect(el).toHaveAttribute("data-tour", "power");
  });

  it("a part on the diagram", () => {
    const { container } = render(
      <svg>
        <g data-part="p:1" />
        <g data-part="p:2" />
      </svg>,
    );
    const el = htmlTarget([{ kind: "part", part: "p:2" }], false, 1280);
    expect(el).toBe(container.querySelector('[data-part="p:2"]'));
  });
});

describe("framing a step's pins above the docked card (390×667)", () => {
  // The diagram at 390×667 with a docked card: the free area is the diagram above the
  // card's top edge, less the 16 px margin all round.
  const free = { left: 16, top: 72, width: 358, height: 200 };
  // A pin's circle padded for a finger: 24 px all round.
  const pin = (x: number, y: number) => ({ left: x - 29, top: y - 29, width: 58, height: 58 });
  /** Where a box lands: zoomed by `factor` about the free area's centre, then panned. */
  const moved = (b: Box, r: { dx: number; dy: number; factor: number }) => {
    const cx = free.left + free.width / 2;
    const cy = free.top + free.height / 2;
    return {
      left: cx + (b.left - cx) * r.factor + r.dx,
      top: cy + (b.top - cy) * r.factor + r.dy,
      width: b.width * r.factor,
      height: b.height * r.factor,
    };
  };
  const within = (b: Box) =>
    b.left >= free.left - 1e-6 &&
    b.top >= free.top - 1e-6 &&
    b.left + b.width <= free.left + free.width + 1e-6 &&
    b.top + b.height <= free.top + free.height + 1e-6;

  it("the floor is the scale where neighbouring pins stop being told apart by a tap", () => {
    expect(FRAME_MIN_ZOOM).toBe(CLEAR_MARGIN / PIN_SPACING);
    expect(FRAME_MIN_ZOOM).toBe(0.4);
  });

  it("leaves pins that are already inside alone", () => {
    const pins = [pin(120, 120), pin(260, 200)];
    expect(framePins(pins, free, 1)).toEqual({ dx: 0, dy: 0, factor: 1, framed: 2 });
  });

  it("pans pins that fit at this zoom without zooming", () => {
    // Both under the card, 60 px apart.
    const pins = [pin(120, 420), pin(200, 480)];
    const r = framePins(pins, free, 1);
    expect(r.factor).toBe(1);
    expect(r.framed).toBe(2);
    for (const b of pins) expect(within(moved(b, r))).toBe(true);
  });

  it("zooms out for two pins 300 px apart in a free area 200 px high, never below the floor", () => {
    const pins = [pin(150, 150), pin(220, 450)];
    const r = framePins(pins, free, 1);
    expect(r.factor).toBeLessThan(1);
    expect(r.factor).toBeGreaterThanOrEqual(0.4);
    expect(r.framed).toBe(2);
    for (const b of pins) expect(within(moved(b, r))).toBe(true);
    // From a zoom of 0.5 the floor is a factor of 0.8.
    const half = framePins(pins, free, 0.5);
    expect(half.factor * 0.5).toBeGreaterThanOrEqual(0.4 - 1e-9);
  });

  it("frames the first pin and as many of the next, in order, as fit at the floor", () => {
    // 700 px apart: even at 0.4 that is 280 px, more than the 200 px free.
    const pins = [pin(150, 150), pin(160, 210), pin(220, 850), pin(200, 180)];
    const r = framePins(pins, free, 1);
    expect(r.framed).toBeLessThan(pins.length);
    expect(r.framed).toBe(2);
    expect(r.factor).toBeGreaterThanOrEqual(0.4);
    expect(within(moved(pins[0]!, r))).toBe(true);
    expect(within(moved(pins[1]!, r))).toBe(true);
  });

  it("never zooms in, even below the floor already", () => {
    const pins = [pin(150, 420)];
    const r = framePins(pins, free, 0.3);
    expect(r.factor).toBe(1);
    expect(within(moved(pins[0]!, r))).toBe(true);
  });

  it("with no pins, does nothing", () => {
    expect(framePins([], free, 1)).toEqual({ dx: 0, dy: 0, factor: 1, framed: 0 });
  });
});
