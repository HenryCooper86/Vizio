// The real MicroPython runs the starter program itself (R192): once its worker
// is ready on a fresh start, the program as the pin setup dialog gives it, with
// a note; Stop ends it and is remembered; a challenge keeps it off. The worker
// is a fake here (jsdom has none); pico.run.test.ts runs the programs for real.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WarningsHiddenContext } from "../challenges/hiding";
import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { AUTOPLAY } from "../i18n/autoplay";
import { LangProvider } from "../i18n/LangProvider";
import { starterProgram } from "../program/starterProgram";
import ConsolePanel from "./ConsolePanel";
import type { RealHooks } from "./mpy/client";
import { AUTOPLAY_PREF_KEY } from "./useConsole";

type Fake = { hooks: RealHooks; ran: string[]; stops: number };
const fake = vi.hoisted(() => ({ shells: [] as unknown[] }));
vi.mock("./mpy/client", () => ({
  realSupported: () => true,
  realMicroPython: (...args: unknown[]) => {
    const shell = {
      hooks: args[4] as RealHooks,
      ran: [] as string[],
      stops: 0,
      ready: new Promise<string[]>(() => {}),
      feed() {},
      run(code: string) {
        shell.ran.push(code);
      },
      stop() {
        shell.stops++;
      },
      setScene() {},
      dispose() {},
    };
    fake.shells.push(shell);
    return shell;
  },
}));

const t = AUTOPLAY.en;
beforeEach(() => {
  vi.stubGlobal("WebSocket", undefined);
  localStorage.removeItem(AUTOPLAY_PREF_KEY);
  fake.shells.length = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const station = () => EXAMPLES.find((e) => e.id === "pico-weather-station")!.build("en");
const boardOf = (d: Design) => d.parts.find((p) => p.type.startsWith("pi-pico"))!.id;

async function open(d: Design, hidden = false) {
  render(
    <LangProvider initial="en">
      <WarningsHiddenContext.Provider value={hidden}>
        <ConsolePanel design={d} warnings={runChecks(d)} lang="en" open preferredBoard={null} onVisuals={() => {}} />
      </WarningsHiddenContext.Provider>
    </LangProvider>,
  );
  const shell = await waitFor(() => {
    expect(fake.shells.length).toBeGreaterThan(0);
    return fake.shells.at(-1) as Fake;
  });
  act(() => shell.hooks.onReady!(["MicroPython v1.29.0"], ">>> "));
  return shell;
}

describe("the starter program on the real MicroPython", () => {
  it("runs the program itself once the worker is ready; Stop ends it and is remembered", async () => {
    const d = station();
    const shell = await open(d);
    const p = starterProgram(d, boardOf(d), "en")!;
    expect(shell.ran).toEqual([p.code]);
    const log = screen.getByRole("log");
    expect(log.textContent).toContain(t.introReal(p.filename));
    expect(document.querySelector(".console-autoplay-status")).toHaveTextContent(t.runningReal);
    act(() => void fireEvent.click(screen.getByRole("button", { name: t.stop })));
    expect(shell.stops).toBe(1);
    expect(localStorage.getItem(AUTOPLAY_PREF_KEY)).toBe("0");
    // The worker comes back after Stop: the program doesn't run again by itself.
    act(() => shell.hooks.onReady!(["MicroPython v1.29.0"], ">>> "));
    expect(shell.ran).toHaveLength(1);
    act(() => void fireEvent.click(screen.getByRole("button", { name: t.run })));
    expect(shell.ran).toHaveLength(2);
  });

  it("a running challenge keeps it off", async () => {
    const shell = await open(station(), true);
    expect(shell.ran).toEqual([]);
    expect(screen.queryByRole("button", { name: t.run })).toBeNull();
  });
});
