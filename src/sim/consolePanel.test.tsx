// The console panel inside the app: opens from the top bar, simulates the
// example car's Uno, answers the Serial Monitor protocol, turns a scene knob,
// shows device badges on the diagram only while open, and speaks Chinese. A
// Pico 2's real MicroPython runs in a worker, which jsdom lacks: the client
// module is mocked, as unsupported by default (the scripted fallback) and
// as a fake worker where a test says so.

import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { builder } from "../checks/testing";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { labCommand } from "./ConsolePanel";
import type { RealHooks, RealShell } from "./mpy/client";

type FakeReal = RealShell & { hooks: RealHooks; fed: string[]; ran: string[]; scenes: unknown[][]; stops: number; disposed: boolean; args: unknown[] };
const fake = vi.hoisted(() => ({ supported: false, shells: [] as unknown[] }));
vi.mock("./mpy/client", () => ({
  realSupported: () => fake.supported,
  realMicroPython: (...args: unknown[]) => {
    const hooks = args[4] as RealHooks;
    const shell = {
      hooks,
      args,
      fed: [] as string[],
      ran: [] as string[],
      scenes: [] as unknown[][],
      stops: 0,
      disposed: false,
      ready: new Promise<string[]>(() => {}),
      feed(t: string) {
        shell.fed.push(t);
      },
      run(code: string) {
        shell.ran.push(code);
      },
      stop() {
        shell.stops++;
      },
      setScene(...a: unknown[]) {
        shell.scenes.push(a);
      },
      dispose() {
        shell.disposed = true;
      },
    };
    fake.shells.push(shell);
    return shell;
  },
}));

const setWidth = (w: number) => {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
};
const realWidth = window.innerWidth;
beforeEach(() => {
  localStorage.clear();
  // These tests are about the console as the maker types into it: the starter program stays off (consoleAutoplay.test.tsx).
  localStorage.setItem("vizio-maker-v1:console-autoplay", "0");
  fake.supported = false;
  fake.shells.length = 0;
  setWidth(1280);
});
afterEach(() => {
  cleanup();
  setWidth(realWidth);
});

// The panel is a lazy chunk and its first simulation build runs on a cold
// worker: on the CI runner that takes well over the default one second.
const panel = (name = "Console") => screen.findByRole("region", { name }, { timeout: 15_000 });

async function openCar(lang: "en" | "zh" = "en") {
  const d = obstacleCar(lang);
  render(
    <LangProvider initial={lang}>
      <App initial={d} />
    </LangProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: lang === "en" ? "Console" : "控制台" }));
  const p = await panel(lang === "en" ? "Console" : "控制台");
  return { d, p };
}

const logText = (p: HTMLElement) => within(p).getByRole("log").textContent ?? "";
const logLines = (p: HTMLElement) => [...within(p).getByRole("log").querySelectorAll(".console-line")].map((l) => l.textContent);
/** The line printed right after the last `>>> line` echo. */
const answerTo = (p: HTMLElement, line: string) => {
  const lines = logLines(p);
  return lines[lines.lastIndexOf(`>>> ${line}`) + 1];
};

describe("the console panel", () => {
  it("opens from the top bar, lists the car's devices and answers `read`", async () => {
    const { p } = await openCar();
    expect(within(p).getByText(/Simulated\. Readings are made up/)).toBeInTheDocument();
    const devices = within(p).getByRole("list", { name: "Devices" });
    const names = within(devices).getAllByRole("listitem").map((li) => li.querySelector(".console-device-name")!.textContent);
    expect(names).toEqual(["6×AA battery pack", "HC-SR04 ultrasonic sensor", "L298N motor driver", "Left motor", "Right motor"]);
    for (const li of within(devices).getAllByRole("listitem")) expect(li.textContent).toContain("Simulated");
    await waitFor(() => expect(logText(p)).toContain("Type help for the commands."));
    const input = within(p).getByLabelText("Console input");
    await userEvent.type(input, "read{Enter}");
    expect(logText(p)).toContain("> read");
    expect(logText(p)).toContain("distance: 42 cm");
    expect(input).toHaveValue("");
  });

  it("↑ recalls the last line; the distance knob changes the next reading", async () => {
    const { p } = await openCar();
    const input = within(p).getByLabelText("Console input");
    await userEvent.type(input, "read distance{Enter}");
    await userEvent.keyboard("{ArrowUp}");
    expect(input).toHaveValue("read distance");
    await userEvent.keyboard("{ArrowDown}");
    expect(input).toHaveValue("");
    const slider = within(p).getByRole("slider", { name: /Distance/ });
    act(() => {
      // jsdom: set the value and fire the change React listens for
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(slider, "100");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(within(p).getByText("100 cm")).toBeInTheDocument();
    await userEvent.type(input, "read{Enter}");
    expect(logText(p)).toContain("distance: 100 cm");
  });

  it("draws device badges on the diagram only while open; `motor_a 200` spins the left motor", async () => {
    const { p, d } = await openCar();
    const sonar = d.parts.find((x) => x.type === "hc-sr04")!;
    const left = d.parts.find((x) => x.type === "tt-gear-motor")!;
    expect(document.querySelector(`[data-sim="${sonar.id}"][data-sim-kind="sonar"]`)).not.toBeNull();
    expect(document.querySelector(`[data-sim="${left.id}"] .sim-spin`)).toBeNull();
    await userEvent.type(within(p).getByLabelText("Console input"), "motor_a 200{Enter}");
    expect(logText(p)).toContain("motor_a: forward");
    expect(document.querySelector(`[data-sim="${left.id}"] .sim-spin`)).not.toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "Pin table" }));
    expect(screen.queryByRole("region", { name: "Console" })).toBeNull();
    expect(document.querySelector('[data-layer="sim"]')).toBeNull();
    expect(screen.getByRole("button", { name: "Console" })).toHaveAttribute("aria-pressed", "false");
  });

  it("another tab hides it but keeps it mounted; the top-bar button brings it back", async () => {
    const { p } = await openCar();
    expect(screen.getByRole("button", { name: "Console" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("tab", { name: "Power" }));
    expect(screen.queryByRole("region", { name: "Console" })).toBeNull();
    expect(p).toHaveAttribute("hidden");
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    expect(await panel()).toBe(p);
    expect(screen.getByRole("tab", { name: "Console" })).toHaveAttribute("aria-selected", "true");
  });

  it("Show code shows the sketch the simulated board runs", async () => {
    const { p } = await openCar();
    await userEvent.click(screen.getByRole("button", { name: "Show code" }));
    const code = p.querySelector(".console-code pre")!.textContent!;
    expect(code).toContain("const int HC_SR04_ECHO = 12;");
    expect(code).toContain("Serial.begin(115200);");
    expect(within(p).getByText(/obstacle-avoiding-car-arduino-uno-r3\.ino/)).toBeInTheDocument();
  });

  it("with no board it says so; an RDK board gets its Python REPL", async () => {
    render(<App initial={newDesign("Empty")} />);
    expect(screen.queryByRole("button", { name: "Console" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Console" })).toBeNull();
    cleanup();
    const rdk = addPart(newDesign("RDK"), "rdk-x5", { x: 0, y: 0 }).design;
    render(<App initial={rdk} />);
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    const p = await panel();
    expect(logText(p)).toContain("Python 3.10.12 (main) [GCC 11.4.0] on linux");
    // Only a Pico 2 offers the real MicroPython.
    expect(within(p).queryByRole("group", { name: "Python" })).toBeNull();
  });

  it("a Pico 2 gets the MicroPython REPL; Pressed latches the button so the next read sees it", async () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [pico, "pin20"]);
    b.wire([btn, "p3"], [pico, "pin18"]);
    render(<App initial={b.design} />);
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    const p = await panel();
    expect(logText(p)).toContain("MicroPython v1.24.0");
    const input = within(p).getByLabelText("Console input");
    await userEvent.type(input, "push_button_6mm_1.value(){Enter}");
    expect(answerTo(p, "push_button_6mm_1.value()")).toBe("1");
    const pressed = within(p).getByRole("button", { name: "Pressed" });
    await userEvent.click(pressed);
    expect(pressed).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector(`[data-sim="${btn}"][data-sim-kind="button"]`)).not.toBeNull();
    await userEvent.type(input, "push_button_6mm_1.value(){Enter}");
    expect(answerTo(p, "push_button_6mm_1.value()")).toBe("0");
    await userEvent.type(input, "for x in y: pass{Enter}");
    expect(logText(p)).toContain("Vizio's console doesn't run this line.");
  });

  it("speaks Chinese: the chrome has no stray English, and the shell's banner and prose are Chinese", async () => {
    const { p, d } = await openCar("zh");
    await userEvent.type(within(p).getByLabelText("控制台输入"), "help{Enter}read{Enter}");
    const nodes: string[] = [];
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) nodes.push(walk.currentNode.textContent ?? "");
    const text = [...nodes, ...[...p.querySelectorAll("[aria-label], [title]")].map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""}`)].join(" ");
    // The protocol itself (commands, device names, the sketch's identifiers) stays ASCII in every
    // language, and part names are the maker's data, shown as typed.
    const protocol = ["help", "read", "name", "value", "watch", "stop", "distance", "motor_a", "motor_b", "servo1", "stepper", "relay", "oled", "hello", "Serial"];
    // The Lab's status block names a product and its docker command, which are code.
    expect(strayEnglish(text.replaceAll(labCommand("avr"), ""), [...PART_TEXT_NAMES, ...protocol, ...d.parts.map((x) => x.name), "Vizio", "Enter", "Lab", "Nano", "Docker", "Desktop", "OrbStack", "Safari", "Chrome", "npm", "run", "dev"])).toEqual([]);
    expect(logText(p)).toContain("distance: 42 厘米");
  });
});

describe("the console's real MicroPython (a Pico 2)", () => {
  function picoWithButton() {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [pico, "pin20"]);
    b.wire([btn, "p3"], [pico, "pin18"]);
    return { d: b.design, pico, btn };
  }
  const lastShell = () => fake.shells[fake.shells.length - 1] as FakeReal;
  /** Opens the console on a Pico 2 with the fake worker, and makes it ready. */
  async function openReal() {
    fake.supported = true;
    const { d, pico, btn } = picoWithButton();
    render(<App initial={d} />);
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    const p = await panel();
    const shell = await waitFor(() => {
      expect(fake.shells.length).toBeGreaterThan(0);
      return lastShell();
    });
    return { p, d, pico, btn, shell };
  }
  const ready = (shell: FakeReal) =>
    act(() => shell.hooks.onReady!(["MicroPython v1.29.0 on 2026-08-25; JS with Emscripten", "Real MicroPython, running in your browser."], ">>> "));

  it("is the default: the switch shows it, the log says it is loading, then shows its banner and runs lines", async () => {
    const { p, pico, shell } = await openReal();
    const group = within(p).getByRole("group", { name: "Python" });
    expect(within(group).getByRole("button", { name: "Real MicroPython" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Scripted" })).toHaveAttribute("aria-pressed", "false");
    expect(logText(p)).toContain("Loading MicroPython (about 0.8 MB)…");
    expect(shell.args[2]).toBe(pico);
    const input = within(p).getByLabelText("Console input");
    expect(input).toHaveAttribute("readonly");
    ready(shell);
    expect(logText(p)).not.toContain("Loading");
    expect(logText(p)).toContain("MicroPython v1.29.0");
    expect(input).not.toHaveAttribute("readonly");
    await userEvent.type(input, "print(1+1){Enter}");
    expect(shell.fed).toEqual(["print(1+1)"]);
    // While the line runs, the input waits.
    expect(input).toHaveAttribute("readonly");
    act(() => {
      shell.hooks.onOut("2");
      shell.hooks.onPrompt(">>> ");
    });
    expect(answerTo(p, "print(1+1)")).toBe("2");
    expect(input).not.toHaveAttribute("readonly");
    // A block: the prompt the worker reports is the one the input shows.
    await userEvent.type(input, "for i in range(2):{Enter}");
    act(() => shell.hooks.onPrompt("... "));
    expect(p.querySelector(".console-prompt")!.textContent).toBe("... ");
    // A line that doesn't end can be stopped from the input row.
    await userEvent.type(input, "    while True: pass{Enter}");
    await userEvent.click(within(p).getByRole("button", { name: "Stop" }));
    expect(shell.stops).toBe(1);
    expect(logText(p)).toContain("Stopped. The board restarted.");
    expect(within(p).queryByRole("button", { name: "Stop" })).toBeNull();
    ready(shell);
    // A traceback line is styled as an error.
    act(() => shell.hooks.onErr("NameError: name 'x' isn't defined"));
    expect(p.querySelector(".console-err")!.textContent).toBe("NameError: name 'x' isn't defined");
  });

  it("the worker's visuals drive the diagram; the Pressed knob reaches the worker", async () => {
    const { p, btn, shell } = await openReal();
    ready(shell);
    act(() => shell.hooks.onVisuals(new Map([[btn, { kind: "button", pressed: true }]])));
    expect(document.querySelector(`[data-sim="${btn}"][data-sim-kind="button"]`)).not.toBeNull();
    await userEvent.click(within(p).getByRole("button", { name: "Pressed" }));
    expect(shell.scenes).toEqual([[btn, "pressed", true]]);
    expect(within(p).getByRole("button", { name: "Pressed" })).toHaveAttribute("aria-pressed", "true");
  });

  it("Program shows the setup code with an example; Run sends it, Stop restarts the board", async () => {
    const { p, shell } = await openReal();
    ready(shell);
    await userEvent.click(screen.getByRole("button", { name: "Program" }));
    const editor = within(p).getByRole("textbox", { name: "Program" }) as HTMLTextAreaElement;
    expect(editor.value).toContain("from machine import Pin");
    expect(editor.value).toContain("PUSH_BUTTON_6MM_1 = 15");
    expect(editor.value).toContain("# Example: print what the wired parts read, every 0.5 s. Stop ends it.");
    expect(editor.value).toContain('    print("button", push_button_6mm_1.value())');
    expect(editor.value).not.toContain("your code here");
    const run = within(p).getByRole("button", { name: "Run" });
    const stop = within(p).getByRole("button", { name: "Stop" });
    expect(stop).toBeDisabled();
    await userEvent.clear(editor);
    await userEvent.type(editor, "print(3)");
    await userEvent.click(run);
    expect(shell.ran).toEqual(["print(3)"]);
    expect(run).toBeDisabled();
    expect(within(p).getByText("Running. Stop ends it.")).toBeInTheDocument();
    expect(within(p).getByText(/changes here reach the board when it ends/)).toBeInTheDocument();
    await userEvent.click(stop);
    expect(shell.stops).toBe(1);
    expect(logText(p)).toContain("Stopped. The board restarted.");
    expect(stop).toBeDisabled();
    // The fresh worker is ready again: Run works, and a program's end frees the input.
    ready(shell);
    await userEvent.click(run);
    act(() => {
      shell.hooks.onOut("3");
      shell.hooks.onDone();
    });
    expect(run).toBeEnabled();
    expect(logLines(p).at(-1)).toBe("3");
  });

  it("Scripted switches to the scripted REPL and is remembered", async () => {
    const { p, shell } = await openReal();
    ready(shell);
    await userEvent.click(within(within(p).getByRole("group", { name: "Python" })).getByRole("button", { name: "Scripted" }));
    expect(shell.disposed).toBe(true);
    expect(logText(p)).toContain("MicroPython v1.24.0");
    expect(localStorage.getItem("vizio-maker-v1:console-real")).toBe("0");
    expect(within(p).queryByRole("button", { name: "Program" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show code" })).toBeInTheDocument();
    cleanup();
    fake.shells.length = 0;
    // The Console tab is remembered too; forget it so the button opens the console rather than toggling it shut.
    localStorage.removeItem("vizio-maker-v1:panel");
    render(<App initial={picoWithButton().d} />);
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    const again = await panel();
    expect(within(within(again).getByRole("group", { name: "Python" })).getByRole("button", { name: "Scripted" })).toHaveAttribute("aria-pressed", "true");
    expect(fake.shells).toHaveLength(0);
  });

  it("falls back to the scripted REPL with a note when it can't start", async () => {
    const { p, shell } = await openReal();
    act(() => shell.hooks.onFailed("no WebAssembly"));
    expect(logText(p)).toContain("Real MicroPython couldn't start in this browser, so the scripted console runs instead.");
    expect(logText(p)).toContain("MicroPython v1.24.0");
    expect(within(within(p).getByRole("group", { name: "Python" })).getByRole("button", { name: "Scripted" })).toHaveAttribute("aria-pressed", "true");
    const input = within(p).getByLabelText("Console input");
    await userEvent.type(input, "push_button_6mm_1.value(){Enter}");
    expect(answerTo(p, "push_button_6mm_1.value()")).toBe("1");
  });

  it("without a worker in the browser, the scripted REPL runs and says why", async () => {
    const { d } = picoWithButton();
    render(<App initial={d} />);
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    const p = await panel();
    expect(logText(p)).toContain("Real MicroPython couldn't start in this browser");
    expect(fake.shells).toHaveLength(0);
  });

  it("speaks Chinese", async () => {
    fake.supported = true;
    const { d } = picoWithButton();
    render(
      <LangProvider initial="zh">
        <App initial={d} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "控制台" }));
    const p = await panel("控制台");
    const shell = await waitFor(() => {
      expect(fake.shells.length).toBeGreaterThan(0);
      return lastShell();
    });
    expect(logText(p)).toContain("正在加载 MicroPython（约 0.8 MB）…");
    expect(shell.args[3]).toBe("zh");
    act(() => shell.hooks.onReady!(["MicroPython v1.29.0"], ">>> "));
    await userEvent.click(screen.getByRole("button", { name: "程序" }));
    const editor = within(p).getByRole("textbox", { name: "程序" }) as HTMLTextAreaElement;
    expect(editor.value).toContain("# 示例：每 0.5 秒打印一次已连接元件的读数。按“停止”结束。");
    // The chrome only: the program is code, ASCII in every language but its comments.
    const chrome = [...p.querySelectorAll("button, h2, .assistant-hint, .assistant-note, [aria-label]")]
      .filter((e) => e.tagName !== "TEXTAREA" && e !== p)
      .map((e) => `${e.textContent ?? ""} ${e.getAttribute("aria-label") ?? ""}`)
      .join(" ");
    // The Lab's status block (the Pico 2 has a Lab too): product names and the docker command are code, not prose.
    expect(strayEnglish(chrome.replaceAll(labCommand("pico"), ""), [...PART_TEXT_NAMES, ...d.parts.map((x) => x.name), "MicroPython", "Python", "Enter", "Vizio", "Lab", "Docker", "Desktop", "OrbStack", "Safari", "Chrome", "npm", "run", "dev"])).toEqual([]);
  });
});

describe("the real board's serial monitor in the Console tab", () => {
  it("takes the shell's place from the tab's Real board button, and gives it back", async () => {
    const { SERIAL } = await import("../i18n/serial");
    const { p } = await openCar();
    await waitFor(() => expect(logText(p)).toContain("Type help for the commands."));
    await userEvent.click(await screen.findByRole("button", { name: SERIAL.en.open }));
    // jsdom has no Web Serial, as Firefox and Safari have none: the monitor says so and offers the way back.
    expect(await within(p).findByText(SERIAL.en.unsupported)).toBeInTheDocument();
    expect(within(p).queryByLabelText("Console input")).toBeNull();
    // The simulation is still what the side column shows.
    expect(within(p).getByRole("list", { name: "Devices" })).toBeInTheDocument();
    await userEvent.click(within(p).getByRole("button", { name: SERIAL.en.back }));
    expect(within(p).getByLabelText("Console input")).toBeInTheDocument();
    // The shell was kept: its greeting is not printed a second time.
    expect(logText(p).split("Type help for the commands.").length).toBe(2);
  });

  it("is named in Chinese", async () => {
    const { SERIAL } = await import("../i18n/serial");
    const { p } = await openCar("zh");
    await userEvent.click(await screen.findByRole("button", { name: SERIAL.zh.open }));
    expect(await within(p).findByText(SERIAL.zh.unsupported)).toBeInTheDocument();
  });
});
