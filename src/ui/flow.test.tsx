// Show flow: the toggle, the overlay on flowing wires, and what stays untouched.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { LangProvider } from "../i18n/LangProvider";
import { wireFlow } from "../checks/flow";
import { obstacleCar } from "../examples/obstacleCar";
import { diagramSvg } from "../export/diagramSvg";
import type { SaveResult } from "../storage/store";
import { Diagram } from "./Diagram";
import { WireView } from "./WireView";
import { NARROW, PHONE } from "./useMedia";
import { useFlow } from "./useFlow";

const okStore = () => ({ saveDesign: vi.fn((): SaveResult => ({ ok: true })) });
const KEY = "vizio-maker-v1:flow";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function Probe() {
  const [on, set] = useFlow();
  return (
    <button onClick={() => set(!on)}>{on ? "on" : "off"}</button>
  );
}

describe("useFlow", () => {
  it("is off by default, turns on, and is remembered", () => {
    const first = render(<Probe />);
    expect(screen.getByRole("button")).toHaveTextContent("off");
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveTextContent("on");
    expect(localStorage.getItem(KEY)).toBe("on");
    first.unmount();
    render(<Probe />);
    expect(screen.getByRole("button")).toHaveTextContent("on");
  });

  it("does not throw when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    render(<Probe />);
    expect(screen.getByRole("button")).toHaveTextContent("off");
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveTextContent("on");
  });
});

function stubMedia(on: string[]) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: on.includes(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe("the toggle", () => {
  it("desktop: a pressed button, named in English and Chinese", () => {
    render(<App initial={obstacleCar()} store={okStore()} />);
    const btn = screen.getByRole("button", { name: "Show flow" });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(btn);
    expect(screen.getByRole("button", { name: "Show flow" })).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector("[data-flow]")).not.toBeNull();
  });

  it("is named in Chinese", () => {
    render(
      <LangProvider initial="zh">
        <App initial={obstacleCar("zh")} store={okStore()} />
      </LangProvider>,
    );
    expect(screen.getByRole("button", { name: "显示流向" })).toHaveAttribute("aria-pressed", "false");
  });

  it("phone: a More menu checkbox item", () => {
    stubMedia([NARROW, PHONE]);
    render(<App initial={obstacleCar()} store={okStore()} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const item = screen.getByRole("menuitemcheckbox", { name: "Show flow" });
    expect(item).toHaveAttribute("aria-checked", "false");
    fireEvent.click(item);
    expect(document.querySelector("[data-flow]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "Show flow" })).toHaveAttribute("aria-checked", "true");
  });

  it("desktop: the button is named by aria-label, so it keeps its name with its text hidden", () => {
    render(<App initial={obstacleCar()} store={okStore()} />);
    const btn = screen.getByRole("button", { name: "Show flow" });
    expect(btn).toHaveAttribute("aria-label", "Show flow");
    fireEvent.click(btn);
    expect(screen.getByRole("button", { name: "Show flow" })).toHaveAttribute("aria-pressed", "true");
  });

  it("desktop: the button is named by aria-label in Chinese too", () => {
    render(
      <LangProvider initial="zh">
        <App initial={obstacleCar("zh")} store={okStore()} />
      </LangProvider>,
    );
    expect(screen.getByRole("button", { name: "显示流向" })).toHaveAttribute("aria-label", "显示流向");
  });

  it("desktop: the button's text is hidden below 1040 px so the bar stays one row", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const at = css.indexOf("@media (max-width: 1039px)");
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at);
    const rule = block.slice(0, block.indexOf("\n}\n"));
    expect(rule).toMatch(/\.flow-btn span\s*\{[^}]*display:\s*none/);
  });

  it("phone: the More item shows a check mark only while flow is on", () => {
    stubMedia([NARROW, PHONE]);
    render(<App initial={obstacleCar()} store={okStore()} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const off = screen.getByRole("menuitemcheckbox", { name: "Show flow" });
    expect(off.querySelector("[data-checked-mark]")).toBeNull();
    fireEvent.click(off);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const on = screen.getByRole("menuitemcheckbox", { name: "Show flow" });
    const mark = on.querySelector("[data-checked-mark]");
    expect(mark).not.toBeNull();
    expect(mark).toHaveAttribute("aria-hidden", "true");
    // Other items carry no mark.
    expect(screen.getByRole("menuitem", { name: "Share" }).querySelector("[data-checked-mark]")).toBeNull();
  });
});

describe("the overlay", () => {
  const setup = (showFlow: boolean) => {
    const design = obstacleCar();
    const r = render(
      <Diagram
        design={design}
        warnings={[]}
        selection={null}
        highlight={null}
        readOnly={false}
        onSelect={vi.fn()}
        onPreview={vi.fn()}
        onCommit={vi.fn()}
        onApply={vi.fn()}
        showFlow={showFlow}
      />,
    );
    return { design, ...r };
  };

  it("is absent when off", () => {
    const { container } = setup(false);
    expect(container.querySelector("[data-flow]")).toBeNull();
  });

  it("marks exactly the flowing wires, in the right direction, without taking clicks", () => {
    const { design, container } = setup(true);
    const flow = wireFlow(design);
    expect(new Set(flow.values())).toEqual(new Set(["forward", "backward"]));
    for (const w of design.wires) {
      const el = container.querySelector(`[data-wire="${w.id}"] [data-flow]`);
      if (flow.has(w.id)) {
        expect(el?.getAttribute("data-flow")).toBe(flow.get(w.id));
        expect(el?.getAttribute("pointer-events")).toBe("none");
        expect(container.querySelector(`[data-wire="${w.id}"] [data-flow-arrow]`)).not.toBeNull();
      } else {
        expect(el).toBeNull();
      }
    }
    expect(container.querySelectorAll("[data-flow]").length).toBe(flow.size);
  });

  it("hides during a part drag and returns after the drop", () => {
    const { design, container } = setup(true);
    const svg = container.querySelector("svg[data-canvas]")!;
    const uno = design.parts.find((p) => p.type === "arduino-uno-r3")!;
    const body = container.querySelector(`[data-part="${uno.id}"] [data-body]`)!;
    const ptr = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: "mouse" });
    fireEvent.pointerDown(body, ptr(300, 300));
    fireEvent.pointerMove(svg, ptr(340, 320));
    expect(container.querySelector("[data-flow]")).toBeNull();
    fireEvent.pointerUp(svg, ptr(340, 320));
    expect(container.querySelector("[data-flow]")).not.toBeNull();
  });
});

describe("the reduced-motion arrowhead", () => {
  // An L: 30 right, then 40 down. Halfway (35 of 70) is 5 down the second leg.
  const L = [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 40 },
  ];
  const arrow = (flow: "forward" | "backward") => {
    const { container } = render(
      <svg>
        <WireView id="w" points={L} type="power" flow={flow} />
      </svg>,
    );
    return container.querySelector("[data-flow-arrow]")!.getAttribute("transform");
  };

  it("sits at the route's midpoint, pointing along it from a to b", () => {
    expect(arrow("forward")).toBe("translate(30 5) rotate(90)");
  });

  it("turns round for a backward wire", () => {
    expect(arrow("backward")).toBe("translate(30 5) rotate(270)");
  });

  it("is absent with no flow", () => {
    const { container } = render(
      <svg>
        <WireView id="w" points={L} type="power" />
      </svg>,
    );
    expect(container.querySelector("[data-flow-arrow]")).toBeNull();
  });
});

describe("exports and styles", () => {
  it("the SVG export has no flow marks even with the toggle on", () => {
    const design = obstacleCar();
    const r = render(<App initial={obstacleCar()} store={okStore()} />);
    fireEvent.click(screen.getByRole("button", { name: "Show flow" }));
    expect(document.querySelector("[data-flow]")).not.toBeNull();
    const svg = diagramSvg(design);
    expect(svg).not.toContain("data-flow");
    r.unmount();
  });

  it("reduced motion stops the animation and shows the arrowheads", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const at = css.indexOf("@keyframes wire-flow-forward");
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)", at));
    const rule = block.slice(0, block.indexOf("\n}\n"));
    expect(rule).toMatch(/\.wire-flow\s*\{[^}]*animation:\s*none/);
    expect(rule).toMatch(/\.wire-flow-arrow\s*\{[^}]*display:\s*inline/);
    expect(css).toMatch(/\.wire-flow-arrow\s*\{[^}]*display:\s*none/);
  });
});
