import { expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NumberField } from "./Fields";
it("does not modify exact stored positions on untouched focus and blur", () => {
  const commit = vi.fn();
  render(<NumberField label="Position" value={0.00342} onCommit={commit} />);
  const field = screen.getByRole("spinbutton");
  fireEvent.focus(field);
  fireEvent.blur(field);
  expect(commit).not.toHaveBeenCalled();
});
it("shows millimetre precision and commits an intentional edit", () => {
  const commit = vi.fn();
  render(
    <NumberField
      label="Position"
      value={0.145}
      precision={3}
      onCommit={commit}
    />,
  );
  const field = screen.getByRole("spinbutton");
  expect(field).toHaveValue(0.145);
  fireEvent.change(field, { target: { value: ".146" } });
  fireEvent.blur(field);
  expect(commit).toHaveBeenCalledWith(0.146);
});
