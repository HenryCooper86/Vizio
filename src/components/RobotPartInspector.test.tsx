import { expect, it, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEditor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import { ItemList } from "./ItemList";
import { Inspector } from "./Inspector";

beforeAll(() => {
  class Pointer extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  window.PointerEvent = Pointer as typeof PointerEvent;
});
function Harness({ locked = false }: { locked?: boolean }) {
  const p = createProject(),
    r = makeComponent("humanoid", { x: 0, y: 0 });
  r.id = "robot";
  r.locked = locked;
  p.vehicle = null;
  p.items = [r];
  const e = useEditor(p);
  return (
    <>
      <ItemList editor={e} />
      <Inspector editor={e} close={() => {}} embedded />
      <button onClick={e.undo}>Undo test</button>
      <output data-testid="pose">{JSON.stringify(e.project.items[0])}</output>
    </>
  );
}
it("edits a named part, cancels numeric drafts and undoes a complete slider gesture", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(
    screen.getByRole("button", { name: "Expand Humanoid robot parts" }),
  );
  await user.click(screen.getByRole("treeitem", { name: "Left forearm" }));
  const input = screen.getByRole("spinbutton", {
    name: "Elbow flexion (degrees)",
  });
  await user.clear(input);
  await user.type(input, "60{Enter}");
  expect(screen.getByTestId("pose")).toHaveTextContent(
    '"left-elbow.flexion":60',
  );
  await user.clear(input);
  await user.type(input, "100{Escape}");
  expect(input).toHaveValue(60);
  const slider = screen.getByRole("slider", { name: "Elbow flexion" });
  fireEvent.pointerDown(slider, { pointerId: 1 });
  fireEvent.change(slider, { target: { value: "90" } });
  fireEvent.change(slider, { target: { value: "110" } });
  fireEvent.pointerCancel(slider, { pointerId: 2 });
  fireEvent.pointerUp(slider, { pointerId: 1 });
  expect(input).toHaveValue(110);
  await user.click(screen.getByText("Undo test"));
  expect(input).toHaveValue(60);
  await user.click(screen.getByRole("button", { name: "Reset Elbow flexion" }));
  expect(input).toHaveValue(0);
  await user.click(
    screen.getByRole("button", { name: "Select whole Humanoid robot" }),
  );
  expect(
    screen.queryByRole("spinbutton", { name: "Elbow flexion (degrees)" }),
  ).toBeNull();
});
it("exposes fixed parts and disables locked joint edits", async () => {
  const user = userEvent.setup();
  render(<Harness locked />);
  await user.click(
    screen.getByRole("button", { name: "Expand Humanoid robot parts" }),
  );
  await user.click(screen.getByRole("treeitem", { name: "Torso" }));
  expect(screen.getByText(/This part is fixed/)).toBeVisible();
  await user.click(screen.getByRole("treeitem", { name: "Left forearm" }));
  expect(
    screen.getByRole("spinbutton", { name: "Elbow flexion (degrees)" }),
  ).toBeDisabled();
});
