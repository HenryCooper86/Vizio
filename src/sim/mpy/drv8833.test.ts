// @vitest-environment node
// The DRV8833 and an N20 gear motor with encoder under real MicroPython:
// machine.Pin and machine.PWM reach the driver's inputs through the bridge,
// and the encoder's A and B read back as Pin values.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { pinSetup } from "../../export/pinSetup";
import { simModel } from "../model";
import type { SimBoard } from "../types";
import { createRuntime, type Runtime } from "./runtime";
import { WASM_URL } from "./testing";

function design() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const drv = b.add("drv8833");
  const motor = b.add("n20-encoder-motor");
  const other = b.add("n20-encoder-motor");
  const pack = b.add("aa-pack-4");
  b.wire([pack, "plus"], [drv, "vm"]);
  b.wire([pack, "minus"], [drv, "gnd"]);
  b.wire([pack, "minus"], [pico, "pin3"]);
  b.wire([drv, "ain1"], [pico, "pin4"]); // GP2
  b.wire([drv, "ain2"], [pico, "pin5"]); // GP3
  b.wire([drv, "slp"], [pico, "pin6"]); // GP4
  b.wire([drv, "bin1"], [pico, "pin9"]); // GP6
  b.wire([drv, "bin2"], [pico, "pin10"]); // GP7
  b.wire([drv, "aout1"], [motor, "m1"]);
  b.wire([drv, "aout2"], [motor, "m2"]);
  b.wire([drv, "bout1"], [other, "m1"]);
  b.wire([drv, "bout2"], [other, "m2"]);
  for (const m of [motor, other]) {
    b.wire([m, "enc_vcc"], [pico, "pin36"]);
    b.wire([m, "enc_gnd"], [pico, "pin3"]);
  }
  b.wire([motor, "enc_a"], [pico, "pin22"]); // GP17
  b.wire([motor, "enc_b"], [pico, "pin24"]); // GP18
  return { design: b.design, pico, drv, motor, other };
}

describe("real MicroPython with a DRV8833 and an N20 motor", () => {
  const { design: d, pico, motor, other } = design();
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
  const speed = (id: string) => (board.visuals().get(id) as { speed: number }).speed;

  beforeAll(async () => {
    board = simModel(d, runChecks(d), pico);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: (l) => err.push(l) });
    rt.preRun(pinSetup(d, pico, "en")!.code);
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("both parts are simulated", () => {
    expect(board.devices.filter((x) => x.part.type !== "aa-pack-4").map((x) => [x.part.type, x.why])).toEqual([
      ["drv8833", null],
      ["n20-encoder-motor", null],
      ["n20-encoder-motor", null],
    ]);
  });

  it("asleep until SLP is driven high; then PWM on AIN1 turns motor A only", async () => {
    await say("from machine import Pin, PWM");
    await say("pwm = PWM(Pin(2), freq=1000, duty_u16=32768)");
    await say("Pin(3, Pin.OUT).value(0)");
    expect(speed(motor)).toBe(0);
    await say("Pin(4, Pin.OUT).value(1)");
    expect(speed(motor)).toBeCloseTo(0.5, 3);
    expect(speed(other)).toBe(0);
    await say("pwm.duty_u16(65535)");
    expect(speed(motor)).toBeCloseTo(1, 3);
    await say("pwm.duty_u16(0)");
    expect(speed(motor)).toBe(0);
  });

  it("reverse by PWM on AIN2, and the encoder's lines and count follow", async () => {
    await say("pwm.deinit()");
    await say("Pin(2, Pin.OUT).value(0)");
    await say("rev = PWM(Pin(3), freq=1000, duty_u16=65535)");
    expect(speed(motor)).toBeCloseTo(-1, 3);
    const before = board.deviceOn("pin22")!.device.encoderCount!();
    board.tick(1000);
    expect(board.deviceOn("pin22")!.device.encoderCount!()).toBeLessThan(before - 10);
    const a = await say("print(Pin(17, Pin.IN).value())");
    expect(["0", "1"]).toContain(a[0]);
    await say("rev.deinit()");
    await say("Pin(3, Pin.OUT).value(0)");
    expect(speed(motor)).toBe(0);
  });
});
