// The Power tab marks a battery that lasts under SHORT_RUNTIME_MIN minutes, and
// the mark appears exactly when rule 10's note does.

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import App from "../App";
import { SHORT_RUNTIME_MIN } from "../checks/rules/shortRuntime";
import { LangProvider } from "../i18n/LangProvider";
import { shortLipo, shortLipoBesideOverloadedUsb } from "../i18n/checks/fixtures";
import { powerBudget } from "../tables/powerBudget";
import { PowerBudget } from "./PowerBudget";

const MARK = "Runs out in under 30 minutes";

/** The first capacity whose rounded runtime (the tab rounds to 5 minutes) is `min` or more. */
const firstAtLeast = (min: number) => {
  for (let c = 100; c < 20000; c += 1) {
    if (powerBudget(shortLipo(c)(), "en")[0].runtimeMin! >= min) return c;
  }
  throw new Error(`no capacity reaches ${min}`);
};

afterEach(() => localStorage.clear());

describe("the Power tab's short-runtime mark", () => {
  it("marks a battery under the threshold, beside its runtime line", () => {
    const d = shortLipo(250)();
    expect(powerBudget(d, "en")[0].runtimeMin!).toBeLessThan(SHORT_RUNTIME_MIN);
    render(<PowerBudget design={d} />);
    const mark = screen.getByLabelText(MARK);
    expect(mark.closest(".power-line")).toHaveTextContent(/Runs about/);
  });

  it("is a to-do mark with a tooltip; only the mark is coloured", () => {
    render(<PowerBudget design={shortLipo(250)()} />);
    const mark = screen.getByLabelText(MARK);
    expect(mark).toHaveAttribute("title", MARK);
    expect(mark).toHaveClass("power-todo");
    expect(mark.closest(".power-line")).not.toHaveClass("power-warn");
  });

  it("marks just under the threshold, not at it or above", () => {
    const at = firstAtLeast(SHORT_RUNTIME_MIN);
    const lastUnder = shortLipo(at - 1)();
    const under = render(<PowerBudget design={lastUnder} />);
    expect(powerBudget(lastUnder, "en")[0].runtimeMin!).toBeLessThan(SHORT_RUNTIME_MIN);
    expect(screen.getByLabelText(MARK)).toBeInTheDocument();
    under.unmount();
    for (const c of [at, at + 100]) {
      const d = shortLipo(c)();
      expect(powerBudget(d, "en")[0].runtimeMin!).toBeGreaterThanOrEqual(SHORT_RUNTIME_MIN);
      const r = render(<PowerBudget design={d} />);
      expect(screen.queryByLabelText(MARK)).toBeNull();
      r.unmount();
    }
  });

  it("keeps the mark when rule 4 flags a different supply", () => {
    // The USB Uno's 5V is overloaded; the pack's runtime is unchanged.
    render(<PowerBudget design={shortLipoBesideOverloadedUsb()} />);
    expect(screen.getAllByLabelText(MARK)).toHaveLength(1);
  });

  it("is worded in Chinese", () => {
    render(
      <LangProvider initial="zh">
        <PowerBudget design={shortLipo(250)()} />
      </LangProvider>,
    );
    expect(screen.getByLabelText("不到 30 分钟就会耗尽")).toBeInTheDocument();
  });

  it("raising the capacity in the App removes the mark and the note together", async () => {
    const user = userEvent.setup();
    const d = shortLipo(250)();
    const pack = d.parts.find((p) => p.type === "lipo-2s")!;
    const { container } = render(<App initial={d} store={{ saveDesign: () => ({ ok: true }) }} />);
    await user.click(screen.getByRole("tab", { name: "Power" }));
    await user.click(screen.getByRole("button", { name: /to finish/ }));
    const list = () => screen.getByRole("region", { name: "Warnings" });
    expect(list()).toHaveTextContent(/lasts about \d+ minutes at typical draw/);
    expect(screen.queryAllByLabelText(MARK)).toHaveLength(1);

    const body = container.querySelector(`[data-part="${pack.id}"] [data-body]`) as SVGRectElement;
    const p = { clientX: 10, clientY: 10, pointerId: 1, button: 0, isPrimary: true };
    fireEvent.pointerDown(body, p);
    fireEvent.pointerUp(body, p);
    const input = screen.getByRole("spinbutton", { name: /Capacity/ });
    await user.clear(input);
    await user.type(input, "5000");
    await user.tab();
    expect(screen.queryAllByLabelText(MARK)).toHaveLength(0);
    expect(document.body).not.toHaveTextContent(/lasts about \d+ minutes at typical draw/);
  });
});
