// The console's hands for the Picture view (R214): what `onControls` gives a
// view that works the parts by hand. A press made while the real MicroPython's
// worker loads reaches the worker's own board; a board's reset restarts and
// plays the starter program again; the picture's Run is a shared design's Run.

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { AUTOPLAY } from "../i18n/autoplay";
import { LangProvider } from "../i18n/LangProvider";
import { starterProgram } from "../program/starterProgram";
import ConsolePanel from "./ConsolePanel";
import type { ConsoleControls } from "./consoleControls";
import type { RealHooks } from "./mpy/client";
import { AUTOPLAY_PREF_KEY } from "./useConsole";

type Fake = { hooks: RealHooks; ran: string[]; scenes: unknown[][] };
const fake = vi.hoisted(() => ({ shells: [] as unknown[] }));
vi.mock("./mpy/client", () => ({
  realSupported: () => true,
  realMicroPython: (...args: unknown[]) => {
    const shell = {
      hooks: args[4] as RealHooks,
      ran: [] as string[],
      scenes: [] as unknown[][],
      ready: new Promise<string[]>(() => {}),
      feed() {},
      run(code: string) {
        shell.ran.push(code);
      },
      stop() {},
      setScene(...a: unknown[]) {
        shell.scenes.push(a);
      },
      dispose() {},
    };
    fake.shells.push(shell);
    return shell;
  },
}));

const REAL_KEY = "vizio-maker-v1:console-real";
beforeEach(() => {
  vi.stubGlobal("WebSocket", undefined);
  localStorage.removeItem(AUTOPLAY_PREF_KEY);
  localStorage.removeItem(REAL_KEY);
  fake.shells.length = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const tilt = () => EXAMPLES.find((e) => e.id === "pico-tilt-display")!.build("en");
const idOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!.id;

function open(d: Design, readOnly = false) {
  const got: { c: ConsoleControls | null } = { c: null };
  render(
    <LangProvider initial="en">
      <ConsolePanel design={d} warnings={runChecks(d)} lang="en" open={false} live preferredBoard={null} onVisuals={() => {}} readOnly={readOnly} onControls={(c) => (got.c = c)} />
    </LangProvider>,
  );
  return got;
}
const shellAt = (i: number) => waitFor(() => {
  expect(fake.shells.length).toBeGreaterThan(i);
  return fake.shells[i] as Fake;
});

describe("the console's hands on the real MicroPython", () => {
  it("are not ready until the worker is; a press made while it loads is set on the worker's board", async () => {
    const d = tilt();
    const got = open(d);
    const button = idOf(d, "push-button-6mm");
    await waitFor(() => expect(got.c).not.toBeNull());
    expect(got.c!.ready).toBe(false);
    expect(got.c!.boardId).toBe(idOf(d, "pi-pico-2"));
    act(() => got.c!.setScene(button, "pressed", true));
    const shell = await shellAt(0);
    expect(got.c!.ready).toBe(false);
    act(() => shell.hooks.onReady!(["MicroPython"], ">>> "));
    await waitFor(() => expect(got.c!.ready).toBe(true));
    expect(shell.scenes).toContainEqual([button, "pressed", true]);
  });

  it("a board's reset restarts the worker and runs the starter program again", async () => {
    const d = tilt();
    const got = open(d);
    const first = await shellAt(0);
    act(() => first.hooks.onReady!(["MicroPython"], ">>> "));
    const code = starterProgram(d, idOf(d, "pi-pico-2"), "en")!.code;
    await waitFor(() => expect(first.ran).toEqual([code]));
    act(() => first.hooks.onDone!());
    act(() => got.c!.reset());
    const second = await shellAt(1);
    act(() => second.hooks.onReady!(["MicroPython"], ">>> "));
    await waitFor(() => expect(second.ran).toEqual([code]));
  });

  it("the picture's Run plays a shared design's starter program, and does nothing more on the maker's own", async () => {
    const d = tilt();
    const code = starterProgram(d, idOf(d, "pi-pico-2"), "en")!.code;
    const shared = open(d, true);
    const shell = await shellAt(0);
    act(() => shell.hooks.onReady!(["MicroPython"], ">>> "));
    await waitFor(() => expect(shared.c!.ready).toBe(true));
    expect(shell.ran).toEqual([]);
    act(() => shared.c!.play());
    expect(shell.ran).toEqual([code]);
    cleanup();
    const own = open(d);
    const mine = await shellAt(1);
    act(() => mine.hooks.onReady!(["MicroPython"], ">>> "));
    await waitFor(() => expect(mine.ran).toEqual([code]));
    act(() => own.c!.play());
    expect(mine.ran).toEqual([code]);
  });
});

describe("the console's hands on the scripted console", () => {
  it("a board's reset starts the starter program again after the restart", async () => {
    localStorage.setItem(REAL_KEY, "0");
    vi.useFakeTimers();
    try {
      const d = tilt();
      const got = open(d);
      await act(async () => void vi.advanceTimersByTime(50));
      const intro = AUTOPLAY.en.intro(d.name);
      const count = () => (document.querySelector("[role='log']")?.textContent ?? "").split(intro).length - 1;
      expect(count()).toBe(1);
      expect(got.c!.ready).toBe(true);
      act(() => got.c!.reset());
      await act(async () => void vi.advanceTimersByTime(50));
      // The restart starts the log again from the banner: the program's notice is there once more.
      expect(count()).toBe(1);
      expect(screen.queryByText(AUTOPLAY.en.rebuilt)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
