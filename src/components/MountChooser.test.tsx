import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useEditor, type Editor } from "../editor/useEditor";
import { createTemplate } from "../model/templates";
import { MountChooser } from "./MountChooser";
import type { ComponentItem, Point } from "../model/types";

const noop = () => {};
function Fixture({ anchor }: { anchor: Point }) {
  const project = createTemplate("helmet");
  const camera = project.items.find(
    (i) => i.kind === "component" && i.asset === "microcamera",
  ) as ComponentItem;
  const host = project.items.find(
    (i) => i.kind === "component" && i.asset === "motorcyclehelmet",
  )!;
  delete camera.mount;
  const editor = useEditor(project);
  return (
    <section>
      <button
        onClick={() =>
          editor.setMountPrompt({ itemId: camera.id, hostId: host.id })
        }
      >
        Open mount chooser
      </button>
      <MountChooser editor={editor} anchor={anchor} onHover={noop} />
    </section>
  );
}

it("keeps the entire mount chooser inside the canvas when opened at the bottom right edge", () => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  const geometry = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("mount-chooser"))
        return { width: 224, height: 187 } as DOMRect;
      if (this.tagName === "SECTION")
        return { width: 320, height: 600 } as DOMRect;
      return original.call(this);
    });
  try {
    render(<Fixture anchor={{ x: 315, y: 595 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Open mount chooser" }));
    expect(
      screen.getByRole("dialog", { name: "Mount Micro camera" }),
    ).toHaveStyle({ left: "88px", top: "405px" });
    expect(screen.getByRole("dialog")).toHaveFocus();
  } finally {
    geometry.mockRestore();
  }
});

it("repositions an open chooser when its canvas shrinks", () => {
  let width = 600;
  const geometry = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      return (
        this.classList.contains("mount-chooser")
          ? { width: 224, height: 187 }
          : { width, height: 600 }
      ) as DOMRect;
    });
  try {
    render(<Fixture anchor={{ x: 315, y: 595 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Open mount chooser" }));
    expect(screen.getByRole("dialog")).toHaveStyle({
      left: "205px",
      top: "405px",
    });
    width = 320;
    fireEvent(window, new Event("resize"));
    expect(screen.getByRole("dialog")).toHaveStyle({
      left: "88px",
      top: "405px",
    });
  } finally {
    geometry.mockRestore();
  }
});

it("ignores commits from a chooser that outlived its document generation", () => {
  const project = createTemplate("helmet");
  const camera = project.items.find(
    (i) => i.kind === "component" && i.asset === "microcamera",
  ) as ComponentItem;
  const host = project.items.find(
    (i) => i.kind === "component" && i.asset === "motorcyclehelmet",
  )!;
  delete camera.mount;
  const dispatch = vi.fn(() => project);
  const editor = {
    project,
    mountPrompt: { itemId: camera.id, hostId: host.id },
    generation: 3,
    dispatch,
  } as unknown as Editor;
  const props = { anchor: { x: 40, y: 40 } as Point, onHover: () => {} };
  const { rerender } = render(<MountChooser editor={editor} {...props} />);
  // The document was replaced while this chooser stayed pending.
  rerender(
    <MountChooser editor={{ ...editor, generation: 4 } as Editor} {...props} />,
  );
  fireEvent.click(screen.getAllByRole("option")[0]);
  expect(dispatch).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
