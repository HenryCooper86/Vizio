// The console panel inside the app: opens from the top bar, simulates the
// example car's Uno, answers the Serial Monitor protocol, turns a scene knob,
// shows device badges on the diagram only while open, and speaks Chinese.

import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import App from "../App";
import { builder } from "../checks/testing";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";

const setWidth = (w: number) => {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
};
const realWidth = window.innerWidth;
beforeEach(() => {
  localStorage.clear();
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
    expect(names).toEqual(["HC-SR04 ultrasonic sensor", "L298N motor driver", "Left motor", "Right motor"]);
    for (const li of within(devices).getAllByRole("listitem")) expect(li.textContent).toContain("Simulated");
    expect(logText(p)).toContain("Type help for the commands.");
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
    await userEvent.click(within(p).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Console" })).toBeNull();
    expect(document.querySelector('[data-layer="sim"]')).toBeNull();
    expect(screen.getByRole("button", { name: "Console" })).toHaveFocus();
  });

  it("Escape closes it; opening the assistant closes it too", async () => {
    const { p } = await openCar();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Console" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    await panel();
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    expect(screen.queryByRole("region", { name: "Console" })).toBeNull();
    expect(await screen.findByRole("region", { name: "Assistant" })).toBeInTheDocument();
    // Kept mounted while hidden, like the assistant, so the log survives reopening.
    expect(p).toHaveAttribute("hidden");
  });

  it("Show code shows the sketch the simulated board runs", async () => {
    const { p } = await openCar();
    await userEvent.click(within(p).getByRole("button", { name: "Show code" }));
    const code = p.querySelector(".console-code pre")!.textContent!;
    expect(code).toContain("const int HC_SR04_ECHO = 12;");
    expect(code).toContain("Serial.begin(115200);");
    expect(within(p).getByText(/obstacle-avoiding-car-arduino-uno-r3\.ino/)).toBeInTheDocument();
  });

  it("with no board it says so; with only an RDK board it says the console doesn't simulate it yet", async () => {
    render(<App initial={newDesign("Empty")} />);
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    expect(within(await panel()).getByText("Add a board to open a console.")).toBeInTheDocument();
    cleanup();
    const rdk = addPart(newDesign("RDK"), "rdk-x5", { x: 0, y: 0 }).design;
    render(<App initial={rdk} />);
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    expect(within(await panel()).getByText(/doesn't simulate RDK X5 yet/)).toBeInTheDocument();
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
    expect(strayEnglish(text, [...PART_TEXT_NAMES, ...protocol, ...d.parts.map((x) => x.name), "Vizio", "Enter"])).toEqual([]);
    expect(logText(p)).toContain("distance: 42 厘米");
  });
});
