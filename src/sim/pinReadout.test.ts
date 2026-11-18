import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { strayEnglish } from "../i18n/testing";
import { pinRows } from "./pinReadout";
import type { SimVisual } from "./types";

describe("pinRows (R165)", () => {
  const b = builder();
  const uno = b.add("arduino-uno-r3", { usb: true });
  const visuals = new Map<string, SimVisual>([
    [
      uno,
      {
        kind: "board",
        pins: {
          d13: { kind: "out", level: 1 },
          d9: { kind: "pwm", duty: 0.25, hz: 490 },
          a0: { kind: "analog", volts: 2.5 },
          d2: { kind: "in", level: null },
          a4: { kind: "bus", bus: "i2c-sda" },
        },
      },
    ],
  ]);

  it("words each pin's state in the board's own pin order (its headers', D13 first), with its printed label", () => {
    const rows = pinRows(b.design, uno, visuals, "en");
    expect(rows.map((r) => [r.label, r.state])).toEqual([
      ["D13", "high"],
      ["D9", "PWM 25 %, 490 Hz"],
      ["D2", "input, nothing holds it"],
      ["A0", "analog input, 2.50 V"],
      ["A4", "I²C SDA"],
    ]);
    expect(rows.find((r) => r.pin === "d13")!.on).toBe(true);
    expect(rows.find((r) => r.pin === "d2")!.on).toBe(false);
  });

  it("has no rows while nothing runs, or for a board with no state", () => {
    expect(pinRows(b.design, uno, null, "en")).toEqual([]);
    expect(pinRows(b.design, uno, new Map(), "en")).toEqual([]);
  });

  it("has no English left in Chinese", () => {
    for (const r of pinRows(b.design, uno, visuals, "zh")) expect(strayEnglish(r.state, ["PWM", "SDA"])).toEqual([]);
  });
});

describe("the Pico 2's on-board LED (R165)", () => {
  it("is GP25 in the scripted REPL, Pin(\"LED\") or Pin(25), and in the real MicroPython's bridge; its state is the board's gp25", async () => {
    const { simModel } = await import("./model");
    const { runChecks } = await import("../checks");
    const { pythonRepl } = await import("./pyRepl");
    const { boardBridge } = await import("./mpy/bridge");
    const b = builder();
    const pico = b.add("pi-pico-2");
    const board = simModel(b.design, runChecks(b.design), pico);
    const shell = pythonRepl(board, b.design, "en")!;
    shell.run("from machine import Pin");
    expect(shell.run('led = Pin("LED", Pin.OUT)')).toEqual([]);
    shell.run("led.on()");
    const pins = () => (board.visuals().get(pico) as Extract<SimVisual, { kind: "board" }>).pins;
    expect(pins().gp25).toEqual({ kind: "out", level: 1 });
    expect(pinRows(b.design, pico, board.visuals(), "en").find((r) => r.pin === "gp25")!.label).toBe("GP25 (LED)");
    boardBridge(board, { wait: () => {} }).write_level(25, 0);
    expect(pins().gp25).toEqual({ kind: "out", level: 0 });
  });
});
