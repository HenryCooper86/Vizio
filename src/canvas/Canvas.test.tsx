import { it, expect, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App";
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
it("groups drag updates into one undo and finishes an outside release", () => {
  render(<App />);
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
it("cancels an interrupted drag without leaving the next gesture stuck", () => {
  render(<App />);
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
it("places a note and connects source and target clicks", () => {
  render(<App />);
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
