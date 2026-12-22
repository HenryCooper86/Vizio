// The console runs the design's starter program by itself (R192): it starts
// when the console starts, each line typed into the shell for the maker; a
// line of their own takes over; Stop is remembered on this device and Run
// starts it again; an edit that builds the board again stops it; a running
// challenge keeps it off; a shared design waits for the viewer to press Run.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WarningsHiddenContext } from "../challenges/hiding";
import { runChecks } from "../checks";
import { movePart } from "../design/commands";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { AUTOPLAY } from "../i18n/autoplay";
import { LangProvider } from "../i18n/LangProvider";
import type { Lang } from "../i18n/lang";
import ConsolePanel from "./ConsolePanel";
import { NOTICE_MS } from "./autoplay";
import { AUTOPLAY_PREF_KEY } from "./useConsole";

const t = AUTOPLAY.en;

beforeEach(() => {
  // No companion answers: the scripted console runs.
  vi.stubGlobal("WebSocket", undefined);
  localStorage.removeItem(AUTOPLAY_PREF_KEY);
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Harness({ design, lang = "en", hidden = false, readOnly = false }: { design: Design; lang?: Lang; hidden?: boolean; readOnly?: boolean }) {
  return (
    <LangProvider initial={lang}>
      <WarningsHiddenContext.Provider value={hidden}>
        <ConsolePanel design={design} warnings={runChecks(design, lang)} lang={lang} open preferredBoard={null} onVisuals={() => {}} readOnly={readOnly} />
      </WarningsHiddenContext.Provider>
    </LangProvider>
  );
}

const log = () => screen.getByRole("log");
const logText = () => log().textContent ?? "";
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** A line typed and sent, as the maker would. */
function type(text: string) {
  const input = screen.getByLabelText("Console input");
  fireEvent.change(input, { target: { value: text } });
  fireEvent.submit(input.closest("form")!);
}
const press = (name: string) => act(() => void fireEvent.click(screen.getByRole("button", { name })));
const status = () => document.querySelector(".console-autoplay-status");

describe("the starter program in the console", () => {
  it("starts by itself: the notice, then the car's wheels turn and its sonar reads, each line typed", async () => {
    const d = obstacleCar();
    render(<Harness design={d} />);
    await wait(0);
    expect(logText()).toContain(t.intro(d.name));
    expect(status()).toHaveTextContent(t.running);
    expect(status()).toHaveAttribute("role", "status");
    expect(screen.getByRole("button", { name: t.stop })).toBeInTheDocument();
    // Nothing moves during the notice.
    await wait(NOTICE_MS - 200);
    expect(logText()).not.toContain("motor_a 153");
    await wait(400);
    expect(within(log()).getByText("> motor_a 153")).toHaveClass("console-in");
    expect(logText()).toContain("motor_a: forward");
    await wait(10_000);
    expect(logText()).toMatch(/distance: \d+ cm/);
  });

  it("a line of the maker's own takes over: what turns is stopped, and nothing more is typed", async () => {
    const d = obstacleCar();
    render(<Harness design={d} />);
    await wait(NOTICE_MS + 200); // the first wheel is turning
    act(() => type("help"));
    expect(logText()).toContain(t.tookOver);
    const typed = within(log()).getAllByText(/^> /).map((e) => e.textContent);
    // The wheel was stopped before the maker's line ran.
    expect(typed.slice(-2)).toEqual(["> motor_a 0", "> help"]);
    const lines = log().childElementCount;
    await wait(10_000);
    expect(log().childElementCount).toBe(lines);
    expect(screen.getByRole("button", { name: t.run })).toBeEnabled();
    // Typing isn't Stop: the choice stays as it was.
    expect(localStorage.getItem(AUTOPLAY_PREF_KEY)).toBeNull();
  });

  it("Stop is remembered on this device; Run starts it again and is remembered too", async () => {
    const d = obstacleCar();
    const first = render(<Harness design={d} />);
    await wait(500);
    await press(t.stop);
    expect(logText()).toContain(t.stopped);
    expect(localStorage.getItem(AUTOPLAY_PREF_KEY)).toBe("0");
    first.unmount();

    render(<Harness design={obstacleCar()} />);
    await wait(5000);
    expect(logText()).not.toContain("motor_a 153");
    expect(status()).toHaveTextContent("");
    await press(t.run);
    expect(localStorage.getItem(AUTOPLAY_PREF_KEY)).toBe("1");
    await wait(NOTICE_MS + 500);
    expect(logText()).toContain("motor_a: forward");
  });

  it("an edit builds the board again: it stops, says so, and waits for Run", async () => {
    const d = obstacleCar();
    const view = render(<Harness design={d} />);
    await wait(500);
    // Moving a part is no edit of the circuit: the program carries on (R216).
    const moved = movePart(d, d.parts[1].id, { x: d.parts[1].x + 10, y: d.parts[1].y });
    view.rerender(<Harness design={moved} />);
    await wait(0);
    expect(logText()).not.toContain(t.rebuilt);
    expect(screen.getByRole("button", { name: t.stop })).toBeEnabled();
    view.rerender(<Harness design={{ ...moved, wires: moved.wires.slice(0, -1) }} />);
    await wait(0);
    expect(logText()).toContain(t.rebuilt);
    await wait(NOTICE_MS + 2000);
    expect(logText()).not.toContain("motor_a 153");
    expect(screen.getByRole("button", { name: t.run })).toBeEnabled();
  });

  it("a running challenge keeps it off, and there is no control for it", async () => {
    render(<Harness design={obstacleCar()} hidden />);
    await wait(NOTICE_MS + 2000);
    expect(logText()).not.toContain(t.intro(obstacleCar().name));
    expect(logText()).not.toContain("motor_a");
    expect(screen.queryByRole("button", { name: t.run })).toBeNull();
    expect(screen.queryByRole("button", { name: t.stop })).toBeNull();
  });

  it("a challenge that starts while it runs stops it", async () => {
    const d = obstacleCar();
    const view = render(<Harness design={d} />);
    await wait(NOTICE_MS + 200);
    view.rerender(<Harness design={d} hidden />);
    await wait(0);
    expect(screen.queryByRole("button", { name: t.stop })).toBeNull();
    const lines = log().childElementCount;
    await wait(5000);
    expect(log().childElementCount).toBe(lines);
  });

  it("a shared design waits for the viewer, whose Run is not remembered", async () => {
    render(<Harness design={obstacleCar()} readOnly />);
    await wait(NOTICE_MS + 2000);
    expect(logText()).not.toContain("motor_a");
    await press(t.run);
    await wait(NOTICE_MS + 500);
    expect(logText()).toContain("motor_a: forward");
    expect(localStorage.getItem(AUTOPLAY_PREF_KEY)).toBeNull();
  });

  it("starts under React's development check too, which mounts the panel twice", async () => {
    const d = obstacleCar();
    render(
      <StrictMode>
        <Harness design={d} />
      </StrictMode>,
    );
    await wait(NOTICE_MS + 500);
    expect(logText()).toContain("motor_a: forward");
  });

  it("speaks Chinese", async () => {
    const d = obstacleCar("zh");
    render(<Harness design={d} lang="zh" />);
    await wait(0);
    expect(logText()).toContain(AUTOPLAY.zh.intro(d.name));
    expect(screen.getByRole("button", { name: AUTOPLAY.zh.stop })).toBeInTheDocument();
  });
});
