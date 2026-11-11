// @vitest-environment node
// The LED, the passive buzzer and the WS2812B strip under real MicroPython:
// machine.Pin and machine.PWM reach the LED and the buzzer through the bridge,
// and the neopixel module sends the strip its colours on write().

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
  const led = b.add("led-5mm");
  const buzzer = b.add("buzzer-ky006");
  const strip = b.add("ws2812b-strip", { leds: 4 });
  const shifter = b.add("level-shifter-bss138");
  const pack = b.add("lipo-2s");
  const reg = b.add("lm2596");
  b.wire([led, "anode"], [pico, "pin20"]); // GP15
  b.wire([led, "cathode"], [pico, "pin18"]);
  b.wire([buzzer, "s"], [pico, "pin21"]); // GP16
  b.wire([buzzer, "gnd"], [pico, "pin18"]);
  b.wire([pack, "plus"], [reg, "in_plus"]);
  b.wire([pack, "minus"], [reg, "in_minus"]);
  b.wire([reg, "out_minus"], [pico, "pin18"]);
  b.wire([strip, "5v"], [reg, "out_plus"]);
  b.wire([strip, "gnd"], [pico, "pin18"]);
  b.wire([pico, "pin24"], [shifter, "lv1"]); // GP18
  b.wire([shifter, "hv1"], [strip, "din"]);
  b.wire([shifter, "lv"], [pico, "pin36"]);
  b.wire([shifter, "hv"], [reg, "out_plus"]);
  b.wire([shifter, "gnd1"], [pico, "pin28"]);
  return { design: b.design, pico, led, buzzer, strip };
}

describe("real MicroPython with an LED, a buzzer and a strip", () => {
  const { design: d, pico, led, buzzer, strip } = design();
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
  const visual = (id: string) => board.visuals().get(id)!;

  beforeAll(async () => {
    board = simModel(d, runChecks(d), pico);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: (l) => err.push(l) });
    rt.preRun(pinSetup(d, pico, "en")!.code);
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("all three are simulated", () => {
    expect(board.devices.filter((x) => [led, buzzer, strip].includes(x.part.id)).map((x) => [x.part.type, x.why])).toEqual([
      ["led-5mm", null],
      ["buzzer-ky006", null],
      ["ws2812b-strip", null],
    ]);
  });

  it("the LED follows Pin and PWM", async () => {
    await say("from machine import Pin, PWM");
    await say("p = Pin(15, Pin.OUT)");
    await say("p.value(1)");
    expect(visual(led)).toEqual({ kind: "led", brightness: 1 });
    await say("p.value(0)");
    expect(visual(led)).toEqual({ kind: "led", brightness: 0 });
    await say("pwm = PWM(Pin(15), freq=1000, duty_u16=16384)");
    const v = visual(led);
    expect(v.kind === "led" && Math.abs(v.brightness - 16384 / 65535) < 1e-9).toBe(true);
  });

  it("the buzzer sounds at PWM's frequency, and not on a steady level", async () => {
    await say("b = Pin(16, Pin.OUT)");
    await say("b.value(1)");
    expect(visual(buzzer)).toEqual({ kind: "buzzer", hz: null });
    await say("buz = PWM(b, freq=2000, duty_u16=32768)");
    expect(visual(buzzer)).toEqual({ kind: "buzzer", hz: 2000 });
    await say("buz.freq(880)");
    expect(visual(buzzer)).toEqual({ kind: "buzzer", hz: 880 });
    await say("buz.deinit()");
    expect(visual(buzzer)).toEqual({ kind: "buzzer", hz: null });
  });

  it("neopixel: assignment fills the buffer, write() lights the strip", async () => {
    expect(visual(strip)).toEqual({ kind: "pixels", colours: Array.from({ length: 4 }, () => [0, 0, 0]) });
    expect(await say("import neopixel")).toEqual([]);
    expect(await say("np = neopixel.NeoPixel(Pin(18), 4)")).toEqual([]);
    expect(await say("len(np)")).toEqual(["4"]);
    await say("np[0] = (255, 0, 0)");
    expect(await say("np[0]")).toEqual(["(255, 0, 0)"]);
    expect(visual(strip)).toEqual({ kind: "pixels", colours: Array.from({ length: 4 }, () => [0, 0, 0]) }); // not written yet
    await say("np.write()");
    expect(visual(strip)).toEqual({ kind: "pixels", colours: [[255, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] });
    await say("np.fill((0, 64, 128))");
    await say("np[-1] = (1, 2, 3)");
    await say("np.write()");
    expect(visual(strip)).toEqual({ kind: "pixels", colours: [[0, 64, 128], [0, 64, 128], [0, 64, 128], [1, 2, 3]] });
  });

  it("neopixel refuses an index out of range; a value over 255 keeps its low byte, as a bytearray does", async () => {
    await say("np = neopixel.NeoPixel(Pin(18), 4)");
    expect((await say("np[4] = (1, 2, 3)")).join(" ")).toContain("IndexError");
    await say("np[0] = (1, 2, 256)");
    expect(await say("np[0]")).toEqual(["(1, 2, 0)"]);
    await say("np.write()");
    expect(visual(strip)).toEqual({ kind: "pixels", colours: [[1, 2, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] });
  });
});
