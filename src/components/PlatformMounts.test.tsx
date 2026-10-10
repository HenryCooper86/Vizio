import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlatformMounts } from "./PlatformMounts";
import { registerModel, forgetModel } from "../assets/modelStore";
import type { MountPoint } from "../assets/interactions";

it("edits a platform's mount layout through the inspector panel", async () => {
  registerModel({
    id: "editor-platform",
    name: "Editor platform",
    kind: "vehicle",
    createdAt: "2026-10-10T00:00:00.000Z",
    sizeBytes: 4096,
  });
  const onChange = vi.fn();
  render(<PlatformMounts modelId="editor-platform" onChange={onChange} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /Platform mounts/ }));
  // Starts from the shared custom layout.
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Name of mount roof")).toHaveValue("Roof");
  // Renaming commits the whole layout.
  await user.clear(screen.getByLabelText("Name of mount roof"));
  await user.type(screen.getByLabelText("Name of mount roof"), "Lidar rail");
  const renamed = onChange.mock.calls.at(-1)![0] as MountPoint[];
  expect(renamed.find((m) => m.id === "roof")?.label).toBe("Lidar rail");
  // Adding appends a fresh mount; deleting removes one.
  await user.click(screen.getByRole("button", { name: /Add mount/ }));
  const added = onChange.mock.calls.at(-1)![0] as MountPoint[];
  expect(added).toHaveLength(7);
  await user.click(
    screen.getByRole("button", { name: "Delete mount Trunk lid" }),
  );
  const removed = onChange.mock.calls.at(-1)![0] as MountPoint[];
  expect(removed.map((m) => m.id)).not.toContain("trunk");
  // Axis edits recompute the derived 2D anchors (envelope half-width 0.95 →
  // a quarter of the way across maps to anchor 75).
  const x = screen.getByLabelText("x position of mount roof");
  await user.clear(x);
  await user.type(x, "0.475");
  const moved = onChange.mock.calls.at(-1)![0] as MountPoint[];
  const roof = moved.find((m) => m.id === "roof")!;
  expect(roof.pose.x).toBeCloseTo(0.475, 5);
  expect(roof.anchor.top.x).toBeCloseTo(75, 0);
  forgetModel("editor-platform");
});
