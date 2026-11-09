// readyParts: wired, clean and live (rulings R99–R101).

import { describe, expect, it } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { shortLipo } from "../i18n/checks/fixtures";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";

const ready = (d: Parameters<typeof runChecks>[0]) => readyParts(d, runChecks(d));

describe("readyParts", () => {
  it("the example car: every part is ready", () => {
    const d = obstacleCar();
    expect(runChecks(d)).toEqual([]);
    expect(ready(d)).toEqual(new Set(d.parts.map((p) => p.id)));
  });

  it("a board on USB with nothing wired is not ready", () => {
    const b = builder();
    b.add("arduino-uno-r3", { usb: true });
    expect(ready(b.design).size).toBe(0);
  });

  it("a sensor still missing a required pin is not ready; the board it hangs on is", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const sonar = b.add("hc-sr04");
    b.wire([sonar, "vcc"], [uno, "5v"]);
    b.wire([sonar, "gnd"], [uno, "gnd1"]);
    b.wire([sonar, "trig"], [uno, "d11"]);
    const todo = runChecks(b.design).find((w) => w.rule === "unfinished" && w.parts.includes(sonar));
    expect(todo).toBeDefined();
    const r = ready(b.design);
    expect(r.has(sonar)).toBe(false);
    expect(r.has(uno)).toBe(true);
    // Echo wired: both ready.
    b.wire([sonar, "echo"], [uno, "d12"]);
    expect(ready(b.design)).toEqual(new Set([uno, sonar]));
  });

  it("a part named by a problem is not ready", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: true });
    const sonar = b.add("hc-sr04");
    b.wire([sonar, "vcc"], [esp, "5v"]);
    b.wire([sonar, "gnd"], [esp, "gnd1"]);
    b.wire([sonar, "trig"], [esp, "gpio5"]);
    b.wire([sonar, "echo"], [esp, "gpio18"]); // 5 V Echo into a 3.3 V pin
    const problems = runChecks(b.design).filter((w) => w.severity === "problem");
    expect(problems.length).toBeGreaterThan(0);
    const r = ready(b.design);
    expect(r.has(sonar)).toBe(false);
    expect(r.has(esp)).toBe(false);
  });

  it("a short-runtime todo doesn't block the battery; an unfinished one blocks its part (R100)", () => {
    const d = shortLipo(250)();
    const ws = runChecks(d);
    const runtime = ws.find((w) => w.rule === "short-runtime")!;
    const [bat, driver] = d.parts.map((p) => p.id);
    expect(runtime.parts).toContain(bat);
    expect(ws.filter((w) => w.severity === "problem")).toEqual([]);
    // The fixture's L298N has no input wires: its own todo keeps it from being ready.
    expect(ws.filter((w) => w.rule === "unfinished").flatMap((w) => w.parts)).toEqual([driver]);
    const r = readyParts(d, ws);
    expect(r.has(bat)).toBe(true);
    expect(r.has(driver)).toBe(false);
    expect([...r].length).toBe(d.parts.length - 1);
  });

  it("a motor is live only through a powered driver", () => {
    const b = builder();
    const driver = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    b.wire([driver, "out1"], [motor, "m1"]);
    b.wire([driver, "out2"], [motor, "m2"]);
    expect(ready(b.design).has(motor)).toBe(false);
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [driver, "vs"]);
    b.wire([pack, "minus"], [driver, "gnd"]);
    // The driver is powered, so the motor's wiring is complete; the driver
    // itself still needs its inputs.
    let r = ready(b.design);
    expect(r.has(motor)).toBe(true);
    expect(r.has(driver)).toBe(false);
    const uno = b.add("arduino-uno-r3", { usb: true });
    b.wire([pack, "minus"], [uno, "gnd1"]);
    for (const [pin, inp] of [["d4", "in1"], ["d5", "in2"], ["d6", "in3"], ["d7", "in4"]] as const) b.wire([uno, pin], [driver, inp]);
    expect(runChecks(b.design).filter((w) => w.severity === "problem" || w.rule === "unfinished")).toEqual([]);
    r = ready(b.design);
    expect(r.has(driver)).toBe(true);
    expect(r.has(motor)).toBe(true);
  });

  it("a motor with one terminal wired is not ready", () => {
    const b = builder();
    const driver = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [driver, "vs"]);
    b.wire([pack, "minus"], [driver, "gnd"]);
    b.wire([driver, "out1"], [motor, "m1"]);
    expect(ready(b.design).has(motor)).toBe(false);
  });

  it("a push button is live next to a powered board, not alone", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [uno, "d2"]);
    b.wire([btn, "p3"], [uno, "gnd1"]);
    expect(runChecks(b.design).filter((w) => w.severity === "problem" || w.rule === "unfinished")).toEqual([]);
    expect(ready(b.design)).toEqual(new Set([uno, btn]));
    const lone = builder();
    const a = lone.add("push-button-6mm");
    const c = lone.add("push-button-6mm");
    lone.wire([a, "p1"], [c, "p1"]);
    expect(ready(lone.design).size).toBe(0);
  });

  it("a floating-pin to-finish note blocks (a button to a supply on a pin with no pull-down)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [uno, "d2"]);
    b.wire([btn, "p3"], [uno, "5v"]);
    const ws = runChecks(b.design);
    expect(ws.some((w) => w.rule === "pin-capability" && w.severity === "todo")).toBe(true);
    const r = readyParts(b.design, ws);
    expect(r.has(btn)).toBe(false);
    expect(r.has(uno)).toBe(false);
  });

  it("a button with one leg wired is not ready, nor is one between two board pins with no supply or ground", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const btn = b.add("push-button-6mm");
    b.wire([btn, "p1"], [uno, "gnd1"]);
    expect(runChecks(b.design)).toEqual([]);
    expect(ready(b.design).has(btn)).toBe(false);
    expect(ready(b.design).has(uno)).toBe(true);
    const c = builder();
    const uno2 = c.add("arduino-uno-r3", { usb: true });
    const btn2 = c.add("push-button-6mm");
    c.wire([btn2, "p1"], [uno2, "d2"]);
    expect(ready(c.design).has(btn2)).toBe(false);
    // Both legs on one side only: the switch joins nothing.
    c.wire([btn2, "p2"], [uno2, "gnd1"]);
    expect(ready(c.design).has(btn2)).toBe(false);
  });

  it("an unpowered board with wires is not ready", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const sonar = b.add("hc-sr04");
    b.wire([sonar, "vcc"], [uno, "5v"]);
    b.wire([sonar, "gnd"], [uno, "gnd1"]);
    b.wire([sonar, "trig"], [uno, "d11"]);
    b.wire([sonar, "echo"], [uno, "d12"]);
    const r = ready(b.design);
    expect(r.has(uno)).toBe(false);
    expect(r.has(sonar)).toBe(false);
  });
});
