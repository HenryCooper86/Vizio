import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NARROW, useMedia } from "./useMedia";

function Probe() {
  return <p data-testid="m">{String(useMedia(NARROW))}</p>;
}

afterEach(() => vi.unstubAllGlobals());

describe("useMedia", () => {
  it("follows change events", () => {
    let handler: () => void = () => {};
    const mq = {
      matches: false,
      addEventListener: (_: string, h: () => void) => (handler = h),
      removeEventListener() {},
    };
    vi.stubGlobal("matchMedia", () => mq);
    const { getByTestId } = render(<Probe />);
    expect(getByTestId("m").textContent).toBe("false");
    mq.matches = true;
    act(() => handler());
    expect(getByTestId("m").textContent).toBe("true");
  });
  it("is false when matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    const { getByTestId } = render(<Probe />);
    expect(getByTestId("m").textContent).toBe("false");
  });
});
