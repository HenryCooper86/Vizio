// The live bench (R215) with its stage faked: a press, a drag, a key or the
// wheel on a control reaches the console through the Picture view's hands,
// and the root says what is pressed and what the screens show.

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { planWithParts } from "../connect/withParts";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { PICTURE } from "../i18n/picture";
import type { ConsoleControls } from "../sim/consoleControls";
import type { SimVisual } from "../sim/types";
import type { Run } from "../picture/useHands";
import type { ControlEvent } from "../ui/surface";
import { controlsOf } from "../picture/controls";
import { shapeOf } from "../parts/shapeData";

// The stage without WebGL: it keeps what the view gives it, and the test plays its pointer.
const stages: FakeStage[] = [];
class FakeStage {
  onControl: ((e: ControlEvent) => boolean | void) | null = null;
  onHover: ((over: { part: string; control: unknown } | null) => void) | null = null;
  onSelect: ((id: string | null) => void) | null = null;
  onPlace: (() => void) | null = null;
  picked: string | null = null;
  hands: ReadonlyMap<string, { pressed: boolean; turn: number }> = new Map();
  reduced = false;
  constructor() {
    stages.push(this);
  }
  setHands(s: ReadonlyMap<string, { pressed: boolean; turn: number }>) {
    this.hands = s;
  }
  setReducedMotion(on: boolean) {
    this.reduced = on;
  }
  select(id: string | null) {
    this.picked = id;
    this.onSelect?.(id);
  }
  setColors() {}
  setLook() {}
  setPlaces() {}
  build() {}
  setWires() {}
  resetView() {}
  setView() {}
  update() {}
  setWireLooks() {}
  setWiresShown() {}
  setRunning() {}
  setCase() {}
  setLift() {}
  resize() {}
  dispose() {}
  zoom() {}
  orbit() {}
  nudge() {}
  turn() {}
  focus() {}
}
vi.mock("./benchStage", () => ({ BenchStage: FakeStage }));
vi.mock("../sim3d/stage", () => ({ webglAvailable: () => true }));

const { default: BenchView } = await import("./BenchView");

beforeEach(() => {
  localStorage.clear();
  stages.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A board with the parts a hand works, each wired by Connect it for me. */
function bench(types: readonly string[], board = "pi-pico-2"): { design: Design; ids: Record<string, string> } {
  let d = newDesign("Hands");
  const ids: Record<string, string> = {};
  const add = (type: string, x: number, y: number) => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    ids[type] = r.partId!;
  };
  add(board, 40, 40);
  types.forEach((t, i) => add(t, 400 + (i % 2) * 220, 40 + Math.floor(i / 2) * 180));
  for (const t of types) {
    const r = planWithParts(d, ids[t]);
    if (r.ok) d = r.design;
  }
  expect(runChecks(d)).toEqual([]);
  return { design: d, ids };
}

const fake = (over: Partial<ConsoleControls> = {}): ConsoleControls => ({ ready: true, boardId: null, setScene: vi.fn(), reset: vi.fn(), play: vi.fn(), why: () => null, ...over });
const ev = (part: string, control: string, kind: string, rest: Record<string, unknown>) => ({ part, control, kind, ...rest }) as ControlEvent;

function open(design: Design, run: Run | undefined, visuals: ReadonlyMap<string, SimVisual> | null = null) {
  const view = render(<BenchView design={design} visuals={visuals} active lang="en" run={run} />);
  const stage = stages.at(-1)!;
  const root = () => view.container.querySelector("[data-bench]")!;
  return { view, stage, root };
}

describe("the live bench", () => {
  it("a press on a button holds it down while held, reaches the console, and moves its cap", async () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const run: Run = { running: true, start: vi.fn(), console: fake() };
    const { stage, root } = open(design, run);
    await waitFor(() => expect(stage.onControl).not.toBeNull());
    const id = ids["push-button-6mm"];
    expect(root()).toHaveAttribute("data-pressed", "");
    act(() => void stage.onControl!(ev(id, "button", "button", { phase: "down", x: 0, y: 0 })));
    expect(run.console!.setScene).toHaveBeenLastCalledWith(id, "pressed", true);
    expect(root()).toHaveAttribute("data-pressed", `${id}:button`);
    expect(stage.hands.get(`${id}:button`)?.pressed).toBe(true);
    act(() => void stage.onControl!(ev(id, "button", "button", { phase: "up", moved: false })));
    expect(run.console!.setScene).toHaveBeenLastCalledWith(id, "pressed", false);
    expect(root()).toHaveAttribute("data-pressed", "");
    // Nothing of the press moved the part.
    expect(root()).toHaveAttribute("data-moved", "0");
  });

  it("a drag round a knob turns it, and the wheel turns it a step a notch only while the console runs", async () => {
    const { design, ids } = bench(["potentiometer-10k"]);
    const run: Run = { running: true, start: vi.fn(), console: fake() };
    const { stage, view } = open(design, run);
    await waitFor(() => expect(stage.onControl).not.toBeNull());
    const pot = ids["potentiometer-10k"];
    // A quarter turn clockwise from the left to the top: 90° of its 300°.
    act(() => void stage.onControl!(ev(pot, "knob", "knob", { phase: "down", x: -1, y: 0 })));
    act(() => void stage.onControl!(ev(pot, "knob", "knob", { phase: "move", x: -0.7, y: -0.7 })));
    act(() => void stage.onControl!(ev(pot, "knob", "knob", { phase: "move", x: 0, y: -1 })));
    expect(run.console!.setScene).toHaveBeenLastCalledWith(pot, "turn", 80);
    expect(stage.hands.get(`${pot}:knob`)?.turn).toBe(80);
    act(() => void stage.onControl!(ev(pot, "knob", "knob", { phase: "up", moved: true })));
    let took: boolean | void = false;
    act(() => void (took = stage.onControl!(ev(pot, "knob", "knob", { phase: "turn", steps: 1 }))));
    expect(took).toBe(true);
    // Stopped, the wheel zooms instead.
    view.rerender(<BenchView design={design} visuals={null} active lang="en" run={{ ...run, running: false }} />);
    act(() => void (took = stage.onControl!(ev(pot, "knob", "knob", { phase: "turn", steps: 1 }))));
    expect(took).toBe(false);
  });

  it("a board's RESET restarts the program as it is let go", async () => {
    const { design, ids } = bench([], "arduino-uno-r3");
    const run: Run = { running: true, start: vi.fn(), console: fake() };
    const { stage, root } = open(design, run);
    await waitFor(() => expect(stage.onControl).not.toBeNull());
    const uno = ids["arduino-uno-r3"];
    act(() => void stage.onControl!(ev(uno, "RESET", "reset", { phase: "down", x: 0, y: 0 })));
    expect(root()).toHaveAttribute("data-pressed", `${uno}:RESET`);
    expect(run.console!.reset).not.toHaveBeenCalled();
    act(() => void stage.onControl!(ev(uno, "RESET", "reset", { phase: "up", moved: false })));
    expect(run.console!.reset).toHaveBeenCalledTimes(1);
  });

  it("with a part picked, Space presses its control while held and Page Up turns its knob; the keys of the bench stay its own", async () => {
    const { design, ids } = bench(["push-button-6mm", "potentiometer-10k"]);
    const run: Run = { running: true, start: vi.fn(), console: fake() };
    const { stage, view } = open(design, run);
    await waitFor(() => expect(stage.onControl).not.toBeNull());
    const canvas = view.container.querySelector<HTMLElement>("[role=application]")!;
    const btn = ids["push-button-6mm"];
    // Nothing picked: Space does nothing.
    fireEvent.keyDown(canvas, { key: " " });
    expect(run.console!.setScene).not.toHaveBeenCalled();
    act(() => stage.select(btn));
    fireEvent.keyDown(canvas, { key: " " });
    expect(run.console!.setScene).toHaveBeenLastCalledWith(btn, "pressed", true);
    // A repeat while held is the same press.
    fireEvent.keyDown(canvas, { key: " ", repeat: true });
    expect(run.console!.setScene).toHaveBeenCalledTimes(1);
    fireEvent.keyUp(canvas, { key: " " });
    expect(run.console!.setScene).toHaveBeenLastCalledWith(btn, "pressed", false);
    const pot = ids["potentiometer-10k"];
    act(() => stage.select(pot));
    fireEvent.keyDown(canvas, { key: "PageUp" });
    expect(run.console!.setScene).toHaveBeenLastCalledWith(pot, "turn", 55);
    fireEvent.keyDown(canvas, { key: "PageDown" });
    // From where the hand left it.
    expect(run.console!.setScene).toHaveBeenLastCalledWith(pot, "turn", 50);
  });

  it("a key held down is let go when the window loses the keyboard", async () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const run: Run = { running: true, start: vi.fn(), console: fake() };
    const { stage, view, root } = open(design, run);
    await waitFor(() => expect(stage.onControl).not.toBeNull());
    const btn = ids["push-button-6mm"];
    act(() => stage.select(btn));
    fireEvent.keyDown(view.container.querySelector("[role=application]")!, { key: "Enter" });
    expect(root()).toHaveAttribute("data-pressed", `${btn}:button`);
    act(() => void window.dispatchEvent(new Event("blur")));
    expect(run.console!.setScene).toHaveBeenLastCalledWith(btn, "pressed", false);
    expect(root()).toHaveAttribute("data-pressed", "");
  });

  it("a key held down is let go when it comes up wherever focus went meanwhile", async () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const run: Run = { running: true, start: vi.fn(), console: fake() };
    const { stage, view, root } = open(design, run);
    await waitFor(() => expect(stage.onControl).not.toBeNull());
    const btn = ids["push-button-6mm"];
    act(() => stage.select(btn));
    fireEvent.keyDown(view.container.querySelector("[role=application]")!, { key: " " });
    expect(root()).toHaveAttribute("data-pressed", `${btn}:button`);
    // Tab took focus elsewhere: another key coming up there doesn't let it go, its own key does.
    fireEvent.keyUp(document.body, { key: "Tab" });
    expect(root()).toHaveAttribute("data-pressed", `${btn}:button`);
    fireEvent.keyUp(document.body, { key: " " });
    expect(run.console!.setScene).toHaveBeenLastCalledWith(btn, "pressed", false);
    expect(root()).toHaveAttribute("data-pressed", "");
    expect(run.console!.setScene).toHaveBeenCalledTimes(2);
  });

  it("over a control the canvas carries its title, the Picture view's words", async () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const { stage, view } = open(design, { running: true, start: vi.fn(), console: fake() });
    await waitFor(() => expect(stage.onHover).not.toBeNull());
    const control = controlsOf("push-button-6mm", shapeOf("push-button-6mm"))[0];
    act(() => stage.onHover!({ part: ids["push-button-6mm"], control }));
    const canvas = view.container.querySelector("[role=application]")!;
    expect(canvas.getAttribute("title")).toBe(PICTURE.en.then(PICTURE.en.control.button, PICTURE.en.keys));
    act(() => stage.onHover!(null));
    expect(canvas.hasAttribute("title")).toBe(false);
  });

  it("the root says what each screen shows, from the console's visuals", async () => {
    const { design, ids } = bench(["ssd1306-oled-i2c"]);
    const oled = ids["ssd1306-oled-i2c"];
    const { root, view } = open(design, undefined, new Map<string, SimVisual>([[oled, { kind: "oled", lines: ["Hello!", "42"] }]]));
    expect(root()).toHaveAttribute("data-screens", `${oled}=oled:Hello! / 42`);
    view.rerender(<BenchView design={design} visuals={null} active lang="en" />);
    expect(root()).toHaveAttribute("data-screens", "");
  });
});
