import { expect, it, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useEditor } from "../editor/useEditor";
import { makeComponent, createProject } from "../model/projects";
import { Canvas } from "./Canvas";
import { RobotPartControls } from "./RobotPartControls";
beforeAll(() => {
  SVGElement.prototype.setPointerCapture = () => {};
  SVGElement.prototype.releasePointerCapture = () => {};
});
it("selects a posed hand beyond the neutral box, then clears on blank canvas", () => {
  function Harness() {
    const p = createProject(),
      r = makeComponent("humanoid", { x: 100, y: 100 });
    r.id = "r";
    r.articulation = { version: 1, values: { "left-shoulder.roll": -90 } };
    p.vehicle = null;
    p.items = [r];
    const e = useEditor(p);
    return (
      <>
        <Canvas editor={e} />
        <output data-testid="selection">
          {JSON.stringify(e.partSelection)}
        </output>
      </>
    );
  }
  render(<Harness />);
  const hand = document.querySelector(
    '[data-item-id="r"] [data-robot-part-id="left-hand"]',
  )!;
  fireEvent.pointerDown(hand, { button: 0, pointerId: 1 });
  expect(screen.getByTestId("selection")).toHaveTextContent("left-hand");
  fireEvent.pointerDown(screen.getByLabelText("Concept canvas"), {
    button: 0,
    pointerId: 1,
  });
  expect(screen.getByTestId("selection")).toHaveTextContent("null");
});
it("offers a ring for a face-on joint and omits it for an edge-on joint", () => {
  function Harness({ control }: { control: string }) {
    const p = createProject(),
      r = makeComponent("humanoid", { x: 0, y: 0 });
    p.items = [r];
    const e = useEditor(p);
    return (
      <svg>
        <RobotPartControls
          editor={e}
          item={r}
          partId="left-upper-arm"
          activeControlId={control}
        />
      </svg>
    );
  }
  const v = render(<Harness control="left-shoulder.roll" />);
  expect(screen.getByLabelText("Drag Shoulder roll")).toBeInTheDocument();
  v.rerender(<Harness control="left-shoulder.pitch" />);
  expect(screen.queryByLabelText("Drag Shoulder pitch")).toBeNull();
});
