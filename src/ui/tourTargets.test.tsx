import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { newDesign } from "../design/schema";
import { BottomPanel } from "./BottomPanel";
import { htmlTarget, TABLE_TABS_AT } from "./tourTargets";

const panel = () => (
  <BottomPanel
    design={newDesign("x")}
    selection={null}
    readOnly={false}
    currency="usd"
    onCurrency={() => {}}
    onSelect={() => {}}
    onApply={() => {}}
  />
);

const old = window.innerWidth;
const setWidth = (w: number) => {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
};
afterEach(() => setWidth(old));

describe("what a step points at", () => {
  it("the Power tab on narrow screens", () => {
    setWidth(800);
    render(panel());
    const el = htmlTarget([{ kind: "power-tab" }], false, 800);
    expect(el).not.toBeNull();
    expect(el).toHaveAttribute("role", "tab");
    expect(el).toHaveTextContent("Power");
  });

  it("the Power section when the tables sit side by side", () => {
    const w = TABLE_TABS_AT + 180;
    setWidth(w);
    render(panel());
    const el = htmlTarget([{ kind: "power-tab" }], false, w);
    expect(el?.tagName).toBe("SECTION");
    expect(el).toHaveAttribute("aria-label", "Power");
  });

  it("a part on the diagram", () => {
    const { container } = render(
      <svg>
        <g data-part="p:1" />
        <g data-part="p:2" />
      </svg>,
    );
    const el = htmlTarget([{ kind: "part", part: "p:2" }], false, 1280);
    expect(el).toBe(container.querySelector('[data-part="p:2"]'));
  });
});
