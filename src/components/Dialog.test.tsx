import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Dialog } from "./Dialog";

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
