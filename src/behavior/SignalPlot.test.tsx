import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SignalPlot } from "./SignalPlot";

/**
 * Value-axis regressions for the SVG scope: the domain must track the
 * recorded signal's own extrema (here a large constant offset), never a
 * hard-coded default range, and the tick loop must terminate for a huge
 * offset with a tiny span. The assertion reads only the y-axis tick labels
 * (`text-anchor="end"`), not the time axis, and checks the magnitude they
 * actually carry.
 */
it("centers the value axis on a large offset instead of a default range", () => {
  render(
    <SignalPlot
      times={[0, 1, 2]}
      signals={[
        {
          blockId: "scope",
          name: "Offset",
          values: [1e12, 1e12 + 1, 1e12 + 2],
        },
      ]}
    />,
  );

  const plot = screen.getByRole("img", { name: /Signal plot/ });
  const yLabels = Array.from(
    plot.querySelectorAll('text[text-anchor="end"]'),
  ).map((node) => Number(node.textContent ?? ""));

  expect(yLabels.some((value) => value >= 9e11 && value <= 1.1e12)).toBe(true);
});
