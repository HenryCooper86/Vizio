import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installPointerTracker, lastPointerType, useLastPointerType } from "./inputMode";

function stubCoarse(coarse: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: coarse && q === "(pointer: coarse)",
    addEventListener() {},
    removeEventListener() {},
  }));
}

function down(pointerType: string) {
  const e = new Event("pointerdown", { bubbles: true });
  Object.defineProperty(e, "pointerType", { value: pointerType });
  document.body.dispatchEvent(e);
}

afterEach(() => vi.unstubAllGlobals());

describe("lastPointerType", () => {
  it("starts from the coarse-pointer media query", () => {
    stubCoarse(true);
    expect(lastPointerType()).toBe("touch");
    stubCoarse(false);
    expect(lastPointerType()).toBe("mouse");
  });
  it("is mouse when matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(lastPointerType()).toBe("mouse");
  });
  it("follows pointerdown until uninstalled", () => {
    stubCoarse(false);
    const off = installPointerTracker();
    down("touch");
    expect(lastPointerType()).toBe("touch");
    down("pen");
    expect(lastPointerType()).toBe("pen");
    off();
    down("touch");
    expect(lastPointerType()).toBe("mouse");
  });
  it("re-renders the hook when the type changes", () => {
    stubCoarse(false);
    const off = installPointerTracker();
    function Probe() {
      return <p data-testid="t">{useLastPointerType()}</p>;
    }
    const { getByTestId } = render(<Probe />);
    expect(getByTestId("t").textContent).toBe("mouse");
    act(() => down("touch"));
    expect(getByTestId("t").textContent).toBe("touch");
    off();
  });
});
