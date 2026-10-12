import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEditor } from "../editor/useEditor";
import { createProject } from "../model/projects";
import { VisualStyleControl } from "./VisualStyleControl";

function Fixture() {
  const editor = useEditor(createProject());
  return (
    <>
      <button>Previous control</button>
      <VisualStyleControl editor={editor} />
      <button>Next control</button>
    </>
  );
}

it("suppresses pointer focus decoration without blurring or interrupting style selection", async () => {
  const user = userEvent.setup();
  render(<Fixture />);
  const select = screen.getByRole("combobox", { name: "Visual style" });
  await user.click(screen.getByText("Style"));
  expect(select).toHaveFocus();
  expect(select).toHaveStyle({ outline: "none" });
  await user.selectOptions(select, "stylized");
  expect(select).toHaveValue("stylized");
  expect(select).toHaveFocus();
  expect(select).toHaveStyle({ outline: "none" });
});

it("keeps keyboard focus visible after a pointer gesture that never focuses the select", async () => {
  const user = userEvent.setup();
  render(<Fixture />);
  await user.click(screen.getByRole("button", { name: "Previous control" }));
  fireEvent.pointerDown(screen.getByText("Style"), { pointerId: 1 });
  fireEvent.pointerCancel(screen.getByText("Style"), { pointerId: 1 });
  await user.tab();
  const select = screen.getByRole("combobox", { name: "Visual style" });
  expect(select).toHaveFocus();
  expect(select).not.toHaveStyle({ outline: "none" });
});

it("restores keyboard focus decoration after pointer use and when tabbing back", async () => {
  const user = userEvent.setup();
  render(<Fixture />);
  const select = screen.getByRole("combobox", { name: "Visual style" });
  await user.click(select);
  expect(select).toHaveStyle({ outline: "none" });
  await user.keyboard("{ArrowDown}");
  expect(select).not.toHaveStyle({ outline: "none" });
  await user.click(select);
  expect(select).toHaveStyle({ outline: "none" });
  await user.tab();
  await user.tab({ shift: true });
  expect(select).toHaveFocus();
  expect(select).not.toHaveStyle({ outline: "none" });
});
