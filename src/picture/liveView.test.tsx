// The live picture (R214): the parts' controls reach the console, the
// picture's own Run starts it, a press while it is stopped starts it and
// lands, and nothing of it reaches an export.

import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { runChecks } from "../checks";
import { planWithParts } from "../connect/withParts";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { LangProvider } from "../i18n/LangProvider";
import { PICTURE } from "../i18n/picture";
import type { ConsoleControls } from "../sim/consoleControls";
import type { ControlEvent } from "../ui/surface";
import { CLICK_MS, controlsOf } from "./controls";
import { pictureSvg } from "./export";
import { pictureModel } from "./model";
import { useHands, type Run } from "./useHands";

const okStore = { saveDesign: () => ({ ok: true as const }) };
const noHash = { getHash: () => "", clearHash: () => {} };

beforeEach(() => {
  localStorage.clear();
  // The scripted console: real MicroPython needs a worker.
  localStorage.setItem("vizio-maker-v1:console-real", "0");
  vi.stubGlobal("WebSocket", undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A Pico 2 with the parts a hand works, each wired by Connect it for me. */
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

const ev = (part: string, control: string, kind: string, rest: Record<string, unknown>) => ({ part, control, kind, ...rest }) as ControlEvent;

describe("the hands (useHands)", () => {
  const fake = (over: Partial<ConsoleControls> = {}): ConsoleControls => ({ ready: true, boardId: null, setScene: vi.fn(), reset: vi.fn(), play: vi.fn(), why: () => null, ...over });
  const setup = (types: readonly string[], run: Partial<Run>) => {
    const { design, ids } = bench(types);
    const picture = pictureModel(design);
    const full: Run = { running: true, start: vi.fn(), console: fake(), ...run };
    const hook = renderHook((r: Run | undefined) => useHands(design.id, picture, "en", undefined, r), { initialProps: full as Run | undefined });
    return { ids, hook, run: full, design, picture };
  };

  it("a push button is pressed while held and let go after", () => {
    const { ids, hook, run } = setup(["push-button-6mm"], {});
    const id = ids["push-button-6mm"];
    act(() => void hook.result.current.onControl(ev(id, "button", "button", { phase: "down", x: 0, y: 0 })));
    expect(run.console!.setScene).toHaveBeenLastCalledWith(id, "pressed", true);
    expect(hook.result.current.hands.held.get(id)?.get("button")).toEqual({ pressed: true });
    act(() => void hook.result.current.onControl(ev(id, "button", "button", { phase: "up", moved: false })));
    expect(run.console!.setScene).toHaveBeenLastCalledWith(id, "pressed", false);
    expect(hook.result.current.hands.held.get(id)).toBeUndefined();
  });

  it("a control whose part goes while it is held is let go, so it doesn't come back pressed", () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const id = ids["push-button-6mm"];
    const picture = pictureModel(design);
    const run: Run = { running: true, start: vi.fn(), console: fake() };
    const hook = renderHook(({ p }: { p: { parts: typeof picture.parts } }) => useHands(design.id, p, "en", undefined, run), { initialProps: { p: picture as { parts: typeof picture.parts } } });
    act(() => void hook.result.current.onControl(ev(id, "button", "button", { phase: "down", x: 0, y: 0 })));
    hook.rerender({ p: { parts: [] } });
    act(() => void hook.result.current.onControl(ev(id, "button", "button", { phase: "up", moved: false })));
    hook.rerender({ p: picture });
    expect(hook.result.current.hands.held.get(id)).toBeUndefined();
  });

  it("a press while the console is stopped starts it, and lands once the board is up", () => {
    vi.useFakeTimers();
    const { ids, hook, run } = setup(["push-button-6mm"], { running: false, console: null });
    const id = ids["push-button-6mm"];
    act(() => void hook.result.current.onControl(ev(id, "button", "button", { phase: "down", x: 0, y: 0 })));
    act(() => void hook.result.current.onControl(ev(id, "button", "button", { phase: "up", moved: false })));
    expect(run.start).toHaveBeenCalledTimes(1);
    const c = fake();
    hook.rerender({ ...run, running: true, console: c });
    // The press, then its release a click's length later, so the program sees it.
    expect(c.setScene).toHaveBeenCalledTimes(1);
    expect(c.setScene).toHaveBeenLastCalledWith(id, "pressed", true);
    act(() => void vi.advanceTimersByTime(CLICK_MS));
    expect(c.setScene).toHaveBeenLastCalledWith(id, "pressed", false);
  });

  it("a board's reset restarts the console as it is let go, or starts a stopped one", () => {
    const { design, ids } = bench([], "arduino-uno-r3");
    const picture = pictureModel(design);
    const c = fake();
    const run: Run = { running: true, start: vi.fn(), console: c };
    const hook = renderHook((r: Run) => useHands(design.id, picture, "en", undefined, r), { initialProps: run });
    const uno = ids["arduino-uno-r3"];
    act(() => void hook.result.current.onControl(ev(uno, "RESET", "reset", { phase: "down", x: 0, y: 0 })));
    expect(c.reset).not.toHaveBeenCalled();
    act(() => void hook.result.current.onControl(ev(uno, "RESET", "reset", { phase: "up", moved: false })));
    expect(c.reset).toHaveBeenCalledTimes(1);
    hook.rerender({ ...run, running: false });
    act(() => void hook.result.current.onControl(ev(uno, "RESET", "reset", { phase: "up", moved: false })));
    expect(run.start).toHaveBeenCalledTimes(1);
  });

  it("a knob turns by the wheel and by a drag round it; a button takes no wheel", () => {
    const { ids, hook, run } = setup(["potentiometer-10k", "push-button-6mm"], {});
    const pot = ids["potentiometer-10k"];
    let took = false;
    act(() => void (took = hook.result.current.onControl(ev(pot, "knob", "knob", { phase: "turn", steps: 1 }))));
    expect(took).toBe(true);
    expect(run.console!.setScene).toHaveBeenLastCalledWith(pot, "turn", 55);
    // A quarter turn clockwise from the left to the top: 90° of its 300°.
    act(() => void hook.result.current.onControl(ev(pot, "knob", "knob", { phase: "down", x: -1, y: 0 })));
    act(() => void hook.result.current.onControl(ev(pot, "knob", "knob", { phase: "move", x: -0.7, y: -0.7 })));
    act(() => void hook.result.current.onControl(ev(pot, "knob", "knob", { phase: "move", x: 0, y: -1 })));
    expect(run.console!.setScene).toHaveBeenLastCalledWith(pot, "turn", 85);
    const btn = ids["push-button-6mm"];
    act(() => void (took = hook.result.current.onControl(ev(btn, "button", "button", { phase: "turn", steps: 1 }))));
    expect(took).toBe(false);
  });

  it("the stick follows the drag and springs back to the middle", () => {
    const { ids, hook, run } = setup(["joystick-ky023"], {});
    const js = ids["joystick-ky023"];
    act(() => void hook.result.current.onControl(ev(js, "stick", "stick", { phase: "down", x: 0, y: 0 })));
    act(() => void hook.result.current.onControl(ev(js, "stick", "stick", { phase: "move", x: 0.8, y: -0.4 })));
    expect(run.console!.setScene).toHaveBeenCalledWith(js, "stickX", 100);
    expect(run.console!.setScene).toHaveBeenCalledWith(js, "stickY", 50);
    act(() => void hook.result.current.onControl(ev(js, "stick", "stick", { phase: "up", moved: true })));
    expect(run.console!.setScene).toHaveBeenCalledWith(js, "stickX", 0);
    expect(run.console!.setScene).toHaveBeenLastCalledWith(js, "stickY", 0);
  });

  it("a part the console doesn't simulate presses on screen only, and its title says why", () => {
    const { ids, hook, run } = setup(["push-button-6mm"], { console: fake({ why: () => "it has no board" }) });
    const id = ids["push-button-6mm"];
    act(() => void hook.result.current.onControl(ev(id, "button", "button", { phase: "down", x: 0, y: 0 })));
    expect(run.console!.setScene).not.toHaveBeenCalled();
    expect(hook.result.current.hands.held.get(id)?.get("button")?.pressed).toBe(true);
    const p = pictureModel(bench(["push-button-6mm"]).design).parts.find((x) => x.type === "push-button-6mm")!;
    expect(hook.result.current.hands.title(p, { id: "button", kind: "button", hit: { kind: "circle", x: 0, y: 0, r: 1 }, centre: { x: 0, y: 0 }, moving: [] })).toContain("it has no board");
  });
});

describe("what waits for the console (review fixes)", () => {
  const fake = (over: Partial<ConsoleControls> = {}): ConsoleControls => ({ ready: true, boardId: null, setScene: vi.fn(), reset: vi.fn(), play: vi.fn(), why: () => null, ...over });
  const down = (id: string, control = "button", kind = "button") => ev(id, control, kind, { phase: "down", x: 0, y: 0 });
  const up = (id: string, control = "button", kind = "button") => ev(id, control, kind, { phase: "up", moved: false });

  it("without a run (no board) a control moves on screen only: nothing waits, nothing starts, and its title doesn't say it starts", () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const picture = pictureModel(design);
    const hook = renderHook((r: Run | undefined) => useHands(design.id, picture, "en", undefined, r), { initialProps: undefined as Run | undefined });
    const id = ids["push-button-6mm"];
    act(() => void hook.result.current.onControl(down(id)));
    expect(hook.result.current.hands.held.get(id)?.get("button")?.pressed).toBe(true);
    act(() => void hook.result.current.onControl(up(id)));
    // A board placed later finds nothing waiting.
    const c = fake();
    hook.rerender({ running: true, start: vi.fn(), console: c });
    expect(c.setScene).not.toHaveBeenCalled();
    const p = picture.parts.find((x) => x.id === id)!;
    hook.rerender(undefined);
    expect(hook.result.current.hands.title(p, { id: "button", kind: "button", hit: { kind: "circle", x: 0, y: 0, r: 1 }, centre: { x: 0, y: 0 }, moving: [] })).not.toContain(PICTURE.en.starts);
  });

  it("a release while stopped only lets go, and a click's late release after Stop doesn't start it again", () => {
    vi.useFakeTimers();
    const { design, ids } = bench(["rotary-encoder-ky040"]);
    const picture = pictureModel(design);
    const c = fake();
    const run: Run = { running: true, start: vi.fn(), console: c };
    const hook = renderHook((r: Run) => useHands(design.id, picture, "en", undefined, r), { initialProps: run });
    const enc = ids["rotary-encoder-ky040"];
    // A click on the encoder: pressed now, let go a click's length later, by which time the console has stopped.
    act(() => void hook.result.current.onControl(down(enc, "encoder", "encoder")));
    act(() => void hook.result.current.onControl(up(enc, "encoder", "encoder")));
    expect(c.setScene).toHaveBeenLastCalledWith(enc, "pressed", true);
    hook.rerender({ ...run, running: false });
    act(() => void vi.advanceTimersByTime(CLICK_MS));
    expect(run.start).not.toHaveBeenCalled();
    expect(hook.result.current.hands.held.get(enc)).toBeUndefined();
    // A release on its own, while stopped.
    act(() => void hook.result.current.onControl(ev(enc, "encoder", "encoder", { phase: "up", moved: true })));
    expect(run.start).not.toHaveBeenCalled();
  });

  it("Stop drops what waits, and so does another design", () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const picture = pictureModel(design);
    const id = ids["push-button-6mm"];
    const run: Run = { running: false, start: vi.fn(), console: null };
    const hook = renderHook(({ r, d }: { r: Run; d: string }) => useHands(d, picture, "en", undefined, r), { initialProps: { r: run, d: design.id } });
    act(() => void hook.result.current.onControl(down(id)));
    expect(run.start).toHaveBeenCalledTimes(1);
    // Starting, then stopped before the board came up.
    hook.rerender({ r: { ...run, running: true, console: fake({ ready: false }) }, d: design.id });
    hook.rerender({ r: { ...run, running: false }, d: design.id });
    const c = fake();
    hook.rerender({ r: { ...run, running: true, console: c }, d: design.id });
    expect(c.setScene).not.toHaveBeenCalled();
    // Another design while it starts.
    hook.rerender({ r: { ...run, running: false, console: null }, d: design.id });
    act(() => void hook.result.current.onControl(down(id)));
    hook.rerender({ r: { ...run, running: false, console: null }, d: "another" });
    const c2 = fake();
    hook.rerender({ r: { ...run, running: true, console: c2 }, d: "another" });
    expect(c2.setScene).not.toHaveBeenCalled();
  });

  it("the wheel turns a knob only while the console runs; while stopped it zooms, and a key still starts it", () => {
    const { design, ids } = bench(["potentiometer-10k"]);
    const picture = pictureModel(design);
    const run: Run = { running: false, start: vi.fn(), console: null };
    const hook = renderHook((r: Run) => useHands(design.id, picture, "en", undefined, r), { initialProps: run });
    const pot = ids["potentiometer-10k"];
    let took = true;
    act(() => void (took = hook.result.current.onControl(ev(pot, "knob", "knob", { phase: "turn", steps: 1 }))));
    expect(took).toBe(false);
    expect(run.start).not.toHaveBeenCalled();
    act(() => void (took = hook.result.current.onControl(ev(pot, "knob", "knob", { phase: "turn", steps: 1, key: true }))));
    expect(took).toBe(true);
    expect(run.start).toHaveBeenCalledTimes(1);
  });

  it("the picture's start asks for the console's Run once its board is up", () => {
    const { design } = bench(["push-button-6mm"]);
    const picture = pictureModel(design);
    const run: Run = { running: false, start: vi.fn(), console: null };
    const hook = renderHook((r: Run) => useHands(design.id, picture, "en", undefined, r), { initialProps: run });
    act(() => hook.result.current.start());
    expect(run.start).toHaveBeenCalledTimes(1);
    const c = fake();
    hook.rerender({ ...run, running: true, console: c });
    expect(c.play).toHaveBeenCalledTimes(1);
    hook.rerender({ ...run, running: true, console: fake() });
    expect(c.play).toHaveBeenCalledTimes(1);
  });

  it("a reset on a board the console isn't running only presses, and says so", () => {
    const { design, ids } = bench([], "arduino-uno-r3");
    const picture = pictureModel(design);
    const c = fake({ boardId: "another-board" });
    const run: Run = { running: true, start: vi.fn(), console: c };
    const hook = renderHook((r: Run) => useHands(design.id, picture, "zh", undefined, r), { initialProps: run });
    const uno = ids["arduino-uno-r3"];
    act(() => void hook.result.current.onControl(down(uno, "RESET", "reset")));
    act(() => void hook.result.current.onControl(up(uno, "RESET", "reset")));
    expect(c.reset).not.toHaveBeenCalled();
    const p = picture.parts.find((x) => x.id === uno)!;
    const control = { id: "RESET", kind: "reset" as const, label: "RESET", hit: { kind: "circle" as const, x: 0, y: 0, r: 1 }, centre: { x: 0, y: 0 }, moving: [] };
    expect(hook.result.current.hands.title(p, control)).toBe(PICTURE.zh.control.otherBoard("RESET"));
  });

  it("the HC-05's unnamed key button is named in the chosen language", () => {
    const { design, ids } = bench(["hc05-bluetooth"]);
    const picture = pictureModel(design);
    const hook = renderHook(() => useHands(design.id, picture, "zh", undefined, undefined));
    const p = picture.parts.find((x) => x.id === ids["hc05-bluetooth"])!;
    const c = controlsOf(p.type, p.shape)[0];
    expect(c.label).toBe("button");
    const title = hook.result.current.hands.title(p, c);
    expect(title).toContain(PICTURE.zh.control.unnamed);
    expect(title).not.toMatch(/button/i);
  });
});

describe("the live picture in the editor", () => {
  const open = async (design: Design) => {
    const view = render(
      <LangProvider initial="en">
        <App initial={design} {...noHash} store={okStore} />
      </LangProvider>,
    );
    fireEvent.click(view.container.querySelector("[data-picture-btn]")!);
    await waitFor(() => expect(view.container.querySelector("[data-control]")).not.toBeNull());
    return view;
  };
  const ptr = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0 });
  const hold = () => document.querySelector<HTMLButtonElement>(".console-hold");

  it("Run makes the console live without its tab; a press on the button reaches it and never selects or moves the part", async () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const view = await open(design);
    const c = view.container;
    expect(c.querySelector("[data-picture-run]")).toHaveAttribute("data-picture-run", "off");
    fireEvent.click(c.querySelector("[data-picture-run]")!);
    await waitFor(() => expect(c.querySelector("[data-picture]")).toHaveAttribute("data-picture-running", "true"));
    await waitFor(() => expect(hold()).not.toBeNull());
    expect(c.querySelector('[role="tab"][aria-selected="true"]')?.textContent).not.toBe("Console");
    const part = () => c.querySelector(`[data-picture-part="${ids["push-button-6mm"]}"]`)!;
    const art = part().querySelector(":scope > g[transform]")!.getAttribute("transform");
    const btn = c.querySelector('[data-control="button"]')!;
    const svg = c.querySelector("svg[data-canvas]")!;
    fireEvent.pointerDown(btn, ptr(10, 10));
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "true"));
    expect(btn).toHaveAttribute("aria-pressed", "true");
    fireEvent.pointerMove(svg, ptr(60, 60));
    fireEvent.pointerUp(svg, ptr(60, 60));
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "false"));
    expect(part()).not.toHaveAttribute("data-selected");
    expect(part().querySelector(":scope > g[transform]")!.getAttribute("transform")).toBe(art);
    // Stop ends the picture's run.
    fireEvent.click(c.querySelector('[data-picture-run="on"]')!);
    await waitFor(() => expect(c.querySelector("[data-picture]")).not.toHaveAttribute("data-picture-running"));
  });

  it("a press while it is stopped starts it and lands", async () => {
    const { design } = bench(["push-button-6mm"]);
    const view = await open(design);
    const c = view.container;
    fireEvent.pointerDown(c.querySelector('[data-control="button"]')!, ptr(10, 10));
    await waitFor(() => expect(c.querySelector("[data-picture-run]")).toHaveAttribute("data-picture-run", "on"));
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "true"));
    fireEvent.pointerUp(c.querySelector("svg[data-canvas]")!, ptr(10, 10));
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "false"));
  });

  it("the keys: Space presses a focused control while held, Page Up turns a knob", async () => {
    const { design } = bench(["push-button-6mm", "potentiometer-10k"]);
    const view = await open(design);
    const c = view.container;
    fireEvent.click(c.querySelector("[data-picture-run]")!);
    await waitFor(() => expect(hold()).not.toBeNull());
    const btn = c.querySelector<SVGGElement>('[data-control="button"]')!;
    expect(btn.querySelector("title")?.textContent).toContain(PICTURE.en.keys);
    btn.focus();
    fireEvent.keyDown(btn, { key: " " });
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "true"));
    fireEvent.keyUp(btn, { key: " " });
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "false"));
    const range = () => [...document.querySelectorAll<HTMLInputElement>('.console-dock input[type="range"]')].at(-1)!;
    const before = Number(range().value);
    const knob = c.querySelector<SVGGElement>('[data-control="knob"]')!;
    knob.focus();
    fireEvent.keyDown(knob, { key: "PageUp" });
    await waitFor(() => expect(Number(range().value)).toBe(before + 5));
    // A knob is a slider to a screen reader, with its value.
    expect(knob).toHaveAttribute("role", "slider");
    await waitFor(() => expect(knob).toHaveAttribute("aria-valuenow", String(before + 5)));
    expect(knob).toHaveAttribute("aria-valuetext", PICTURE.en.control.turnText(before + 5));
  });

  it("a control held by a key is let go when the key comes up with a modifier, or the window loses the keyboard", async () => {
    const { design } = bench(["push-button-6mm"]);
    const view = await open(design);
    const c = view.container;
    fireEvent.click(c.querySelector("[data-picture-run]")!);
    await waitFor(() => expect(hold()).not.toBeNull());
    const btn = c.querySelector<SVGGElement>('[data-control="button"]')!;
    btn.focus();
    fireEvent.keyDown(btn, { key: " " });
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "true"));
    // Focus has gone to the page and Shift is down as the key comes up.
    btn.blur();
    fireEvent.keyUp(document.body, { key: " ", shiftKey: true, ctrlKey: true });
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "false"));
    btn.focus();
    fireEvent.keyDown(btn, { key: "Enter" });
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "true"));
    fireEvent.blur(window);
    await waitFor(() => expect(hold()).toHaveAttribute("aria-pressed", "false"));
  });

  it("the console's visual is drawn on the part while it runs, and only then", async () => {
    const { design, ids } = bench(["push-button-6mm"]);
    const view = await open(design);
    const c = view.container;
    const live = () => c.querySelector(`[data-picture-live="${ids["pi-pico-2"]}"]`);
    expect(live()).toBeNull();
    fireEvent.click(c.querySelector("[data-picture-run]")!);
    await waitFor(() => expect(live()).not.toBeNull());
    fireEvent.click(c.querySelector('[data-picture-run="on"]')!);
    await waitFor(() => expect(live()).toBeNull());
  });
});

describe("nothing live reaches an export", () => {
  it("no example's picture or breadboard export carries a control or the live layer", () => {
    for (const ex of EXAMPLES) {
      const d = ex.build("en");
      for (const svg of [pictureSvg(d, "en"), pictureSvg(d, "en", "breadboard")]) {
        for (const mark of ["data-control", "data-picture-live", "pic-live-", "data-live-"]) expect(svg, `${ex.id} ${mark}`).not.toContain(mark);
      }
    }
  });
});

describe("the live picture's motion", () => {
  it("every animation in the Picture view's stylesheet stops for reduced motion", () => {
    const css = readFileSync("src/picture/picture.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const at = css.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(at).toBeGreaterThan(0);
    const reduced = css.slice(at);
    expect(reduced).toMatch(/animation:\s*none\s*!important/);
    // Every class given an animation outside the block is named in it.
    const animated = [...css.slice(0, at).matchAll(/([^{}]+)\{[^}]*\banimation\s*:/g)].flatMap((m) => m[1].split(",").map((sel) => sel.trim().match(/\.[\w-]+/g)?.at(-1) ?? ""));
    expect(animated.length).toBeGreaterThan(0);
    for (const cls of animated) expect(reduced, cls).toContain(cls);
  });
});
