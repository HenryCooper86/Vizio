// @vitest-environment node
// The Pico W under real MicroPython (R177): its on-board LED is on the
// wireless chip, so only `Pin("LED")` reaches it, as on the board.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { simModel } from "../model";
import type { SimBoard, SimVisual } from "../types";
import { createRuntime, type Runtime } from "./runtime";
import { WASM_URL } from "./testing";

describe("real MicroPython on a Pico W", () => {
  const b = builder();
  const pico = b.add("pi-pico-w");
  let board: SimBoard;
  let rt: Runtime;
  const out: string[] = [];
  const err: string[] = [];
  const say = async (line: string) => {
    out.length = 0;
    err.length = 0;
    await rt.feedLine(line);
    return [...out, ...err];
  };
  const pins = () => (board.visuals().get(pico) as Extract<SimVisual, { kind: "board" }>).pins;

  beforeAll(async () => {
    board = simModel(b.design, runChecks(b.design), pico);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: (l) => err.push(l) });
  }, 30_000);
  afterAll(() => rt?.dispose());

  it('Pin("LED") drives the wireless chip\'s LED pin and prints as EXT_GPIO0', async () => {
    await say("from machine import Pin");
    await say('led = Pin("LED", Pin.OUT)');
    expect(await say("led")).toEqual(["Pin(EXT_GPIO0, mode=OUT)"]);
    await say("led.on()");
    expect(pins()["wl-gpio0"]).toEqual({ kind: "out", level: 1 });
    await say("led.toggle()");
    expect(pins()["wl-gpio0"]).toEqual({ kind: "out", level: 0 });
  });

  it("Pin(25) is an ordinary GPIO that lights nothing, and no number reaches the LED", async () => {
    await say("led.on()");
    await say("p = Pin(25, Pin.OUT)");
    await say("p.off()");
    expect(pins()["wl-gpio0"]).toEqual({ kind: "out", level: 1 });
    expect(pins().gp25).toBeUndefined();
    expect((await say("Pin(64, Pin.OUT)")).join("\n")).toContain("ValueError: invalid pin");
  });
});
