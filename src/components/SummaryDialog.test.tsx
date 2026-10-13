import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SummaryDialog } from "./SummaryDialog";
import { createTemplate } from "../model/templates";

it("exposes each wiring table as a keyboard-accessible scroll region", () => {
  render(
    <SummaryDialog
      project={createTemplate("helmet")}
      onClose={() => {}}
      onError={() => {}}
    />,
  );
  for (const name of ["Components table", "Connections table"]) {
    const region = screen.getByRole("region", { name });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("table")).toBeInTheDocument();
  }
  expect(screen.getByRole("button", { name: "Download CSV" })).toBeEnabled();
});
