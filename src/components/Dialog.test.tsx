import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Dialog } from "./Dialog";
import userEvent from "@testing-library/user-event";
import { NumberField, TextField } from "./Fields";

it("keeps functional dialogs above a hidden floating panel", () => {
  render(
    <section hidden className="floating-panel">
      <Dialog title="Choose mount" onClose={() => {}}>
        Mount options
      </Dialog>
    </section>,
  );
  const dialog = screen.getByRole("dialog", { name: "Choose mount" });
  expect(dialog.closest(".floating-panel")).toBeNull();
});

it("cancels field drafts without closing the surrounding dialog", async () => {
  const user = userEvent.setup();
  const close = vi.fn();
  const commit = vi.fn();
  render(
    <Dialog title="Edit concept" onClose={close}>
      <TextField label="Brief" value="Saved brief" onCommit={commit} />
      <NumberField label="Position" value={42} onCommit={commit} />
    </Dialog>,
  );
  const text = screen.getByRole("textbox", { name: "Brief" });
  await user.clear(text);
  await user.type(text, "Uncommitted draft");
  await user.keyboard("{Escape}");
  expect(text).toHaveValue("Saved brief");
  expect(screen.getByRole("dialog")).toHaveFocus();
  const number = screen.getByRole("spinbutton", { name: "Position" });
  await user.clear(number);
  await user.type(number, "99");
  await user.keyboard("{Escape}");
  expect(number).toHaveValue(42);
  expect(commit).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(close).toHaveBeenCalledOnce();
});

it("includes links in the keyboard focus loop", async () => {
  const user = userEvent.setup();
  const close = vi.fn();
  render(
    <Dialog title="Review" onClose={close}>
      <a href="#reference">Reference</a>
    </Dialog>,
  );
  const first = screen.getByRole("button", { name: "Close dialog" });
  const link = screen.getByRole("link", { name: "Reference" });
  await user.tab({ shift: true });
  expect(link).toHaveFocus();
  await user.tab();
  expect(first).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(close).toHaveBeenCalledOnce();
});
