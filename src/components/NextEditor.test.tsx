import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";
import { useEditor } from "../editor/useEditor";
import { createStarterProject } from "../model/projects";
import { Inspector } from "./Inspector";
it("edits spatial position through the 3D inspector", async () => {
  const user = userEvent.setup();
  function Harness() {
    const e = useEditor(createStarterProject());
    return (
      <>
        <button onClick={() => e.setSelection(e.project.items[0].id)}>
          Pick lidar
        </button>
        <Inspector editor={e} mode="3d" close={() => {}} />
        <output aria-label="Saved spatial height">{e.project.items[0].pose3d?.y ?? "unset"}</output>
      </>
    );
  }
  render(<Harness />);
  await user.click(screen.getByRole("button", { name: "Pick lidar" }));
  const field = screen.getByRole("spinbutton", { name: "3D Height" });
  await user.clear(field);
  await user.type(field, "2.4");
  await user.tab();
  expect(screen.getByLabelText("Saved spatial height")).toHaveTextContent("2.4");
});
it("groups a multi-selection and restores it with undo after bulk deletion", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("indexedDB", new IDBFactory());
  render(<App />);
  await screen.findByRole("button", { name: "Select Front radar" });
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  fireEvent.click(screen.getByRole("button", { name: "Select Left camera" }), {
    shiftKey: true,
  });
  expect(
    screen.getByRole("heading", { name: "2 objects selected" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Group selection" }));
  await user.click(screen.getByRole("button", { name: "Delete selection" }));
  expect(
    screen.queryByRole("button", { name: "Select Front radar" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await user.click(screen.getByRole("button", { name: "Select Front radar" }));
  expect(
    screen.getByRole("heading", { name: "2 objects selected" }),
  ).toBeInTheDocument();
});
