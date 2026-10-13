import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEditor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import { RobotPartTree } from "./RobotPartTree";
it("navigates semantic parts by keyboard and selects without a whole-item command", async () => {
  function Harness() {
    const p = createProject(),
      item = makeComponent("humanoid", { x: 0, y: 0 });
    item.id = "r";
    p.items = [item];
    const e = useEditor(p);
    return (
      <>
        <RobotPartTree editor={e} item={item} />
        <output>{e.partSelection?.partId}</output>
      </>
    );
  }
  const u = userEvent.setup();
  render(<Harness />);
  await u.click(
    screen.getByRole("button", { name: "Expand Humanoid robot parts" }),
  );
  const torso = screen.getByRole("treeitem", { name: "Torso" });
  await u.click(torso);
  await u.keyboard("{End}{Enter}");
  expect(screen.getByRole("treeitem", { name: "Right hand" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await u.keyboard("{Home}{ArrowLeft}");
  expect(torso).toHaveAttribute("aria-expanded", "false");
  await u.keyboard("{ArrowRight}");
  expect(torso).toHaveAttribute("aria-expanded", "true");
  expect(screen.getAllByRole("treeitem").length).toBe(15);
});
