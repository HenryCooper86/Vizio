import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "../i18n/LangProvider";
import type { TourState } from "../tutorial/steps";
import type { TutorialView } from "../tutorial/useTutorial";
import { TutorialCard } from "./TutorialCard";

// A docked card on a short phone: 390×667.
const old = { w: window.innerWidth, h: window.innerHeight };
const setSize = (w: number, h: number) => {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
  Object.defineProperty(window, "innerHeight", { value: h, configurable: true, writable: true });
};

type Rect = { left: number; top: number; width: number; height: number };
const domRect = (r: Rect) =>
  ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect;

// The diagram runs from 56 to 506; one pin sits low, where the card covers it.
const AREA: Rect = { left: 0, top: 56, width: 390, height: 450 };
const PINS: Record<string, Rect> = {
  "s:trig": { left: 200, top: 300, width: 10, height: 10 },
  "b:d9": { left: 100, top: 470, width: 10, height: 10 },
};
// The card is 64 px high collapsed and 240 px with its body showing.
const cardHeight = (el: Element) => (el.querySelector(".tutorial-body") ? 240 : 64);

let scene: HTMLElement;
beforeEach(() => {
  setSize(390, 667);
  scene = document.createElement("section");
  scene.className = "diagram";
  for (const id of Object.keys(PINS)) {
    const g = document.createElement("div");
    g.setAttribute("data-pin", id);
    scene.appendChild(g);
  }
  document.body.appendChild(scene);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this === scene) return domRect(AREA);
    const pin = this.getAttribute("data-pin");
    if (pin && PINS[pin]) return domRect(PINS[pin]!);
    if (this.classList.contains("tutorial-card")) {
      const h = cardHeight(this);
      return domRect({ left: 0, top: window.innerHeight - h, width: 390, height: h });
    }
    return domRect({ left: 0, top: 0, width: 0, height: 0 });
  });
});
afterEach(() => {
  scene.remove();
  vi.restoreAllMocks();
  setSize(old.w, old.h);
});

const wireState = (over: Partial<TourState> = {}): TourState => ({
  step: "signals",
  kind: "wire",
  number: 4,
  total: 6,
  targets: [
    { kind: "pin", ref: { part: "s", pin: "trig" } },
    { kind: "pin", ref: { part: "b", pin: "d9" } },
  ],
  wrongWire: null,
  firstWire: false,
  ...over,
});
const view = (state: TourState, error: string | null = null): TutorialView => ({
  kind: "running",
  state,
  copy: { title: "Signal wires", body: "Tap the sensor's Trig, then the board's D9.", hint: "A hint." },
  error,
  focusToken: 0,
});
const base = {
  onStart() {},
  onNoThanks() {},
  onSkip() {},
  onNext() {},
  onFinish() {},
  drawerOpen: false,
  libraryShown: false,
  onFit() {},
};
const card = () => screen.getByRole("region", { name: "Tutorial" });

describe("the docked card on a short phone", () => {
  it("opens the first wiring step expanded, so the maker reads how wiring works once", () => {
    render(<TutorialCard view={view(wireState({ step: "power", number: 3, firstWire: true }))} {...base} onFrame={() => {}} />);
    expect(card()).toHaveTextContent("Tap the sensor's Trig");
    expect(card()).toHaveTextContent("A hint.");
    expect(screen.getByRole("button", { name: "Hide step" })).toHaveAttribute("aria-expanded", "true");
  });

  it("opens a later wiring step collapsed: step, title, a Show step button and Skip", () => {
    render(<TutorialCard view={view(wireState())} {...base} onFrame={() => {}} />);
    const show = screen.getByRole("button", { name: "Show step" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    expect(card()).toHaveTextContent("Step 4 of 6");
    expect(card()).toHaveTextContent("Signal wires");
    expect(card()).not.toHaveTextContent("Tap the sensor's Trig");
    expect(card()).not.toHaveTextContent("A hint.");
    expect(screen.getByRole("button", { name: "Skip tutorial" })).toBeInTheDocument();
  });

  it("expands when Show step is pressed, and collapses again", () => {
    render(<TutorialCard view={view(wireState())} {...base} onFrame={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Show step" }));
    expect(card()).toHaveTextContent("Tap the sensor's Trig");
    const hide = screen.getByRole("button", { name: "Hide step" });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(hide);
    expect(card()).not.toHaveTextContent("Tap the sensor's Trig");
  });

  it("shows an error line even when collapsed", () => {
    render(<TutorialCard view={view(wireState(), "That wire went to the wrong pin.")} {...base} onFrame={() => {}} />);
    expect(screen.getByRole("button", { name: "Show step" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("That wire went to the wrong pin.");
  });

  it("caps its height at 40% of the screen, and scrolls", () => {
    render(<TutorialCard view={view(wireState({ firstWire: true }))} {...base} onFrame={() => {}} />);
    expect(card()).toHaveClass("is-docked");
    expect(card().style.maxHeight).toBe("40vh");
    expect(card().style.overflowY).toBe("auto");
  });

  it("opens other steps expanded", () => {
    const panel = wireState({ step: "pins", kind: "panel", number: 6, targets: [{ kind: "pin-table" }] });
    render(<TutorialCard view={view(panel)} {...base} onFrame={() => {}} />);
    expect(card()).toHaveTextContent("Tap the sensor's Trig");
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  it("stays as it was on a tall phone: no Show step button", () => {
    setSize(390, 844);
    render(<TutorialCard view={view(wireState())} {...base} onFrame={() => {}} />);
    expect(card()).toHaveTextContent("Tap the sensor's Trig");
    expect(screen.queryByRole("button", { name: "Show step" })).toBeNull();
  });

  it("folds the first wiring step once a tapped wire waits, unless the maker chose", async () => {
    const view_ = document.createElement("div");
    view_.className = "diagram-view";
    scene.appendChild(view_);
    const first = view(wireState({ step: "power", number: 3, firstWire: true }));
    render(<TutorialCard view={first} {...base} onFrame={() => {}} />);
    expect(screen.getByRole("button", { name: "Hide step" })).toBeInTheDocument();
    const hint = document.createElement("div");
    hint.className = "wire-hint";
    hint.setAttribute("data-waiting", "wire");
    await act(async () => void view_.appendChild(hint));
    expect(screen.getByRole("button", { name: "Show step" })).toHaveAttribute("aria-expanded", "false");
    // The hint goes (the wire is made or cancelled): open again.
    await act(async () => void hint.remove());
    expect(screen.getByRole("button", { name: "Hide step" })).toBeInTheDocument();
    // The maker opens it while a wire waits: it stays open.
    await act(async () => void view_.appendChild(hint));
    fireEvent.click(screen.getByRole("button", { name: "Show step" }));
    expect(screen.getByRole("button", { name: "Hide step" })).toBeInTheDocument();
  });

  it("folds when an existing wire hint only gains data-waiting", async () => {
    const view_ = document.createElement("div");
    view_.className = "diagram-view";
    scene.appendChild(view_);
    const hint = document.createElement("div");
    hint.className = "wire-hint";
    view_.appendChild(hint);
    const first = view(wireState({ step: "power", number: 3, firstWire: true }));
    render(<TutorialCard view={first} {...base} onFrame={() => {}} />);
    expect(screen.getByRole("button", { name: "Hide step" })).toBeInTheDocument();
    await act(async () => void hint.setAttribute("data-waiting", "wire"));
    expect(screen.getByRole("button", { name: "Show step" })).toHaveAttribute("aria-expanded", "false");
  });

  it("labels the button in Chinese", () => {
    render(
      <LangProvider initial="zh">
        <TutorialCard view={view(wireState())} {...base} onFrame={() => {}} />
      </LangProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "展开步骤" }));
    expect(screen.getByRole("button", { name: "收起步骤" })).toHaveAttribute("aria-expanded", "true");
  });
});

describe("framing the step's pins above the card", () => {
  it("does not frame before the card is docked", () => {
    const onFrame = vi.fn();
    const { rerender } = render(<TutorialCard view={view(wireState())} {...base} onFrame={onFrame} />);
    // The first layout pass runs with the card not yet docked: any framing waits for the next.
    expect(onFrame.mock.calls.length).toBeLessThanOrEqual(1);
    rerender(<TutorialCard view={view(wireState())} {...base} onFrame={onFrame} />);
    expect(card()).toHaveClass("is-docked");
  });

  it("forgets the moves it saw when no tutorial runs, so a restart is not read as a manual move", () => {
    const onFrame = vi.fn();
    const props = { ...base, onFrame };
    const { rerender } = render(<TutorialCard view={view(wireState())} {...props} userMoves={0} />);
    rerender(<TutorialCard view={{ kind: "off" } as TutorialView} {...props} userMoves={5} />);
    onFrame.mockClear();
    rerender(<TutorialCard view={view(wireState())} {...props} userMoves={7} />);
    expect(onFrame).toHaveBeenCalled();
  });

  it("frames the pins, and again when the card's height changes", () => {
    const onFrame = vi.fn();
    render(<TutorialCard view={view(wireState())} {...base} onFrame={onFrame} />);
    expect(onFrame).toHaveBeenCalled();
    const calls = onFrame.mock.calls.length;
    const [dx, dy, factor] = onFrame.mock.calls[calls - 1]!;
    expect(dx).toBe(0);
    expect(dy).toBeLessThan(0);
    expect(factor).toBeGreaterThanOrEqual(0.4);
    fireEvent.click(screen.getByRole("button", { name: "Show step" }));
    expect(onFrame.mock.calls.length).toBeGreaterThan(calls);
  });

  it("frames again when the screen's height changes", () => {
    const onFrame = vi.fn();
    render(<TutorialCard view={view(wireState())} {...base} onFrame={onFrame} />);
    const calls = onFrame.mock.calls.length;
    setSize(390, 640);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(onFrame.mock.calls.length).toBeGreaterThan(calls);
  });

  it("does not frame again once the maker has panned or zoomed the diagram in this step", () => {
    const onFrame = vi.fn();
    const { rerender } = render(<TutorialCard view={view(wireState())} {...base} onFrame={onFrame} userMoves={0} />);
    expect(onFrame).toHaveBeenCalled();
    const calls = onFrame.mock.calls.length;
    rerender(<TutorialCard view={view(wireState())} {...base} onFrame={onFrame} userMoves={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Show step" }));
    setSize(390, 640);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(onFrame.mock.calls.length).toBe(calls);
    // The next step frames again.
    rerender(
      <TutorialCard view={view(wireState({ step: "ground", number: 5 }))} {...base} onFrame={onFrame} userMoves={1} />,
    );
    expect(onFrame.mock.calls.length).toBeGreaterThan(calls);
  });

  it("leaves pins that are already clear of the card alone", () => {
    const onFrame = vi.fn();
    const clear = wireState({ targets: [{ kind: "pin", ref: { part: "s", pin: "trig" } }] });
    render(<TutorialCard view={view(clear)} {...base} onFrame={onFrame} />);
    expect(onFrame).not.toHaveBeenCalled();
  });
});
