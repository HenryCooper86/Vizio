import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";

/** Mount the studio through its async startup boundary. */
async function openStudio() {
  vi.stubGlobal("indexedDB", new IDBFactory());
  const view = render(<App />);
  await screen.findByRole("combobox", { name: "Asset collection" });
  return view;
}

it("switches native control focus styling between pointer and keyboard without losing selection", async () => {
  const user = userEvent.setup();
  await openStudio();
  const select = screen.getByRole("combobox", { name: "Asset collection" });
  await user.selectOptions(select, "compact");
  expect(select).toHaveValue("compact");
  expect(select).toHaveFocus();
  expect(document.documentElement).toHaveAttribute(
    "data-input-modality",
    "pointer",
  );
  fireEvent.pointerDown(select, { pointerType: "touch", pointerId: 1 });
  fireEvent.pointerCancel(select, { pointerId: 1 });
  await user.tab();
  expect(document.documentElement).toHaveAttribute(
    "data-input-modality",
    "keyboard",
  );
  fireEvent.pointerDown(select, { pointerType: "touch", pointerId: 2 });
  expect(document.documentElement).toHaveAttribute(
    "data-input-modality",
    "pointer",
  );
  fireEvent.pointerCancel(select, { pointerId: 2 });
  await user.tab();
  expect(document.documentElement).toHaveAttribute(
    "data-input-modality",
    "keyboard",
  );
});

it("recognizes keyboard input inside panels that stop propagation and removes listeners on unmount", async () => {
  const user = userEvent.setup();
  document.documentElement.dataset.inputModality = "keyboard";
  const view = await openStudio();
  await user.click(screen.getByRole("button", { name: "AI assistant" }));
  const message = await screen.findByRole(
    "textbox",
    { name: "Message" },
    { timeout: 3000 },
  );
  await user.click(message);
  expect(document.documentElement).toHaveAttribute(
    "data-input-modality",
    "pointer",
  );
  await user.type(message, "Review this concept");
  expect(message).toHaveValue("Review this concept");
  expect(document.documentElement).toHaveAttribute(
    "data-input-modality",
    "keyboard",
  );
  await user.click(message);
  view.unmount();
  fireEvent.pointerDown(document.body);
  expect(document.documentElement).toHaveAttribute(
    "data-input-modality",
    "keyboard",
  );
  delete document.documentElement.dataset.inputModality;
});
