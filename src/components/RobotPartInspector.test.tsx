import { expect, it, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { useEditor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import { ItemList } from "./ItemList";
import { Inspector } from "./Inspector";
import type { ComponentItem } from "../model/types";
import type { MaterialRegionMap } from "../model/materials";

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

const materialRegions: MaterialRegionMap = {
  robot: [
    { id: "body", label: "Body" },
    { id: "finish:dark", label: "Asset trim" },
    { id: "body", label: "Body", partId: "head" },
    { id: "finish:glass", label: "Glass", partId: "head" },
    { id: "body", label: "Body", partId: "torso" },
  ],
};
function MaterialHarness({
  prepare,
  available = true,
}: {
  prepare?: (robot: ComponentItem) => void;
  available?: boolean;
}) {
  const project = createProject("Robot materials");
  const robot = makeComponent("humanoid", { x: 0, y: 0 });
  robot.id = "robot";
  robot.materials = {
    body: { preset: "steel", finish: "satin", color: "#246bce" },
  };
  robot.physical = { body: "dynamic", massKg: 5, friction: 0 };
  prepare?.(robot);
  project.vehicle = null;
  project.items = [robot];
  const editor = useEditor(project);
  return (
    <>
      <ItemList editor={editor} />
      <Inspector
        editor={editor}
        mode="3d"
        embedded
        close={() => {}}
        poseEnabled={available}
        materialRegions={materialRegions}
      />
      <button onClick={editor.undo}>Undo materials</button>
      <button
        onClick={() =>
          editor.dispatch({
            type: "setMaterial",
            ids: ["robot"],
            region: "body",
            patch: { preset: "plastic", color: "#22aa55", finish: "polished" },
          })
        }
      >
        Change asset material
      </button>
      <output data-testid="material-document">
        {JSON.stringify(editor.project.items[0])}
      </output>
    </>
  );
}
const materialDocument = (): ComponentItem =>
  JSON.parse(screen.getByTestId("material-document").textContent!);
async function selectHead(user: UserEvent) {
  await user.click(
    screen.getByRole("button", { name: "Expand Humanoid robot parts" }),
  );
  await user.click(screen.getByRole("treeitem", { name: "Head" }));
  await user.selectOptions(
    screen.getByLabelText("Material region"),
    screen.getByRole("option", { name: "Body" }),
  );
}

it("edits only the selected part's material fields without changing its asset, pose or physics", async () => {
  const user = userEvent.setup();
  render(<MaterialHarness />);
  await selectHead(user);
  expect(screen.queryByRole("option", { name: "Asset trim" })).toBeNull();
  await user.selectOptions(screen.getByLabelText("Material preset"), "plastic");
  await user.selectOptions(screen.getByLabelText("Surface finish"), "matte");
  const color = screen.getByLabelText("Material color");
  fireEvent.change(color, { target: { value: "#cc3377" } });
  fireEvent.blur(color);
  const changed = materialDocument();
  expect(changed.partMaterials).toEqual({
    head: { body: { preset: "plastic", finish: "matte", color: "#cc3377" } },
  });
  expect(changed.materials).toEqual({
    body: { preset: "steel", finish: "satin", color: "#246bce" },
  });
  expect(changed.physical).toEqual({ body: "dynamic", massKg: 5, friction: 0 });
  expect(changed.articulation).toBeUndefined();
  await user.click(screen.getByRole("treeitem", { name: "Torso" }));
  expect(screen.getByLabelText("Material preset")).toHaveValue("");
  expect(materialDocument().partMaterials?.head?.body?.color).toBe("#cc3377");
});

it("inherits asset fields independently and restores only the selected part on reset", async () => {
  const user = userEvent.setup();
  render(
    <MaterialHarness
      prepare={(robot) => {
        robot.partMaterials = {
          head: { body: { color: "#cc3377" } },
          torso: { body: { preset: "rubber" } },
        };
      }}
    />,
  );
  await selectHead(user);
  expect(screen.getByLabelText("Material preset")).toHaveValue("");
  expect(screen.getByLabelText("Surface finish")).toHaveValue("");
  await user.click(
    screen.getByRole("button", { name: "Change asset material" }),
  );
  expect(
    screen.getByRole("option", { name: "Inherit asset: Plastic" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Material color")).toHaveValue("#cc3377");
  await user.click(
    screen.getByRole("button", { name: "Reset part materials" }),
  );
  expect(materialDocument().partMaterials).toEqual({
    torso: { body: { preset: "rubber" } },
  });
  expect(screen.getByLabelText("Material color")).toHaveValue("#22aa55");
  await user.click(screen.getByRole("button", { name: "Undo materials" }));
  expect(materialDocument().partMaterials?.head?.body?.color).toBe("#cc3377");
  expect(materialDocument().partMaterials?.torso?.body?.preset).toBe("rubber");
});

it("offers whole-asset reset when only per-part overrides remain", async () => {
  const user = userEvent.setup();
  render(
    <MaterialHarness
      prepare={(robot) => {
        delete robot.materials;
        robot.partMaterials = { head: { body: { preset: "rubber" } } };
      }}
    />,
  );
  await selectHead(user);
  await user.click(
    screen.getByRole("button", { name: "Select whole Humanoid robot" }),
  );
  await user.click(screen.getByRole("button", { name: "Reset all materials" }));
  expect(materialDocument().partMaterials).toBeUndefined();
  expect(materialDocument().physical?.massKg).toBe(5);
  await user.click(screen.getByRole("button", { name: "Undo materials" }));
  expect(materialDocument().partMaterials?.head?.body?.preset).toBe("rubber");
});

it("prevents part material edits while the robot is locked or its editing view is unavailable", async () => {
  const user = userEvent.setup();
  const { unmount } = render(
    <MaterialHarness
      prepare={(robot) => {
        robot.locked = true;
      }}
    />,
  );
  await user.click(
    screen.getByRole("button", { name: "Expand Humanoid robot parts" }),
  );
  await user.click(screen.getByRole("treeitem", { name: "Head" }));
  expect(screen.queryByLabelText("Material preset")).toBeNull();
  unmount();
  render(<MaterialHarness available={false} />);
  await selectHead(user);
  expect(screen.getByLabelText("Material region")).toBeDisabled();
  expect(screen.queryByLabelText("Material preset")).toBeNull();
});
