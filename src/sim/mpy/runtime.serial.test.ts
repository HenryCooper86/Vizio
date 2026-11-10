// @vitest-environment node
// The real MicroPython's serial parts: machine.UART and the `vizio` module's
// bus servo, Bluetooth, camera and power helpers, over the board model.
// A Pico 2 with the bus servo adapter on UART 0 (GP0/GP1) and an HC-05 on
// UART 1 (GP4/GP5); the camera and power helpers run on the RDK X5 example.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { rdkX5Vision } from "../../examples/rdkX5Vision";
import { simModel } from "../model";
import type { SimBoard } from "../types";
import { createRuntime, type Runtime } from "./runtime";
import { WASM_URL } from "./testing";

function serialPico() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const bus = b.add("bus-servo-adapter");
  const servo = b.add("sts3215", { id: 3 });
  const lipo = b.add("lipo-2s");
  const hc = b.add("hc05-bluetooth");
  b.wire([pico, "pin1"], [bus, "tx"]); // GP0
  b.wire([pico, "pin2"], [bus, "rx"]); // GP1
  b.wire([pico, "pin3"], [bus, "gnd"]);
  b.wire([lipo, "plus"], [bus, "dc-plus"]);
  b.wire([lipo, "minus"], [bus, "dc-minus"]);
  b.cable([bus, "servo1"], [servo, "bus1"]);
  b.wire([hc, "vcc"], [pico, "pin40"]);
  b.wire([hc, "gnd"], [pico, "pin8"]);
  b.wire([hc, "rxd"], [pico, "pin6"]); // GP4, UART 1 TX
  b.wire([hc, "txd"], [pico, "pin7"]); // GP5, UART 1 RX
  b.wire([hc, "en"], [pico, "pin9"]); // GP6
  return { design: b.design, pico, hc };
}

function session(design: ReturnType<typeof builder>["design"], boardId: string) {
  const out: string[] = [];
  const board = simModel(design, runChecks(design), boardId);
  const say = async (rt: Runtime, line: string) => {
    out.length = 0;
    await rt.feedLine(line);
    return [...out];
  };
  const open = () => createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: () => {} });
  return { board, say, open };
}

describe("real MicroPython: bus servo, Bluetooth, battery", () => {
  const { design, pico, hc } = serialPico();
  const s = session(design, pico);
  let rt: Runtime;
  const say = (line: string) => s.say(rt, line);
  beforeAll(async () => {
    rt = await s.open();
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("every wired part is simulated", () => {
    expect(runChecks(design).filter((w) => w.severity === "problem")).toEqual([]);
    expect(s.board.devices.filter((d) => !d.device).map((d) => [d.part.type, d.why])).toEqual([]);
  });

  it("machine.UART(0, 1000000) speaks STS packets: PING gets the status packet", async () => {
    expect(await say("from machine import UART")).toEqual([]);
    expect(await say("u = UART(0, 1000000)")).toEqual([]);
    expect(await say("u.write(b'\\xff\\xff\\x03\\x02\\x01\\xf9')")).toEqual(["6"]);
    expect(await say("u.read()")).toEqual(["b'\\xff\\xff\\x03\\x02\\x00\\xfa'"]);
    expect(await say("print(u.read())")).toEqual(["None"]);
  });

  it("UART.write accepts a str, encoded as UTF-8", async () => {
    expect(await say("u = UART(0, 1000000)")).toEqual([]);
    expect(await say("u.write('hi')")).toEqual(["2"]);
    expect(await say("u.write('\u00e9')")).toEqual(["2"]);
  });

  it("vizio.bus_servo reads the position and move() turns the horn", async () => {
    expect(await say("import vizio, time")).toEqual([]);
    expect(await say("s = vizio.bus_servo(3)")).toEqual([]);
    expect(await say("s.position()")).toEqual(["2048"]);
    expect(await say("s.degrees()")).toEqual(["180.0"]);
    expect(await say("s.ping()")).toEqual(["True"]);
    expect(await say("s.move(3072)")).toEqual([]);
    expect(await say("time.sleep(2)")).toEqual([]);
    expect(await say("s.position()")).toEqual(["3072"]);
    expect((await say("vizio.bus_servo(9).position()")).at(-1)).toBe("OSError: no servo answered at ID 9");
    expect((await say("s.move(5000)")).at(-1)).toBe("ValueError: a servo position is 0 to 4095");
  });

  it("vizio.bluetooth sends and receives on UART 1, and AT commands need EN high", async () => {
    const dev = s.board.devices.find((d) => d.part.id === hc)!.device!;
    expect(await say("u1 = UART(1, 9600)")).toEqual([]);
    expect(await say("vizio.bluetooth.use(u1)")).toEqual([]);
    dev.setScene("paired", true);
    expect(await say("vizio.bluetooth.send('hello')")).toEqual([]);
    expect(dev.visual(s.board.now())).toMatchObject({ kind: "bluetooth", paired: true, toPhone: "hello" });
    dev.setScene("message", "go");
    expect(await say("vizio.bluetooth.lines()")).toEqual(["['go']"]);
    expect(await say("vizio.bluetooth.lines()")).toEqual(["[]"]);
    expect((await say("vizio.bluetooth.at('AT', UART(1, 38400))")).at(-1)).toBe("OSError: The HC-05 did not answer. Raise its EN pin to enter AT mode.");
    expect(await say("from machine import Pin")).toEqual([]);
    expect(await say("en = Pin(6, Pin.OUT, value=1)")).toEqual([]);
    expect(await say("vizio.bluetooth.at('AT+NAME?', UART(1, 38400))")).toEqual(["['+NAME:HC-05', 'OK']"]);
  });

  it("with no battery or camera listed for the board, the helpers say so", async () => {
    expect((await say("vizio.battery()")).at(-1)).toBe("OSError: No battery is listed for this board.");
    expect((await say("vizio.camera.capture()")).at(-1)).toBe("OSError: No camera is wired to this board.");
  });
});

describe("real MicroPython: vizio.camera.capture(), battery() and rail() on an RDK X5", () => {
  const d = rdkX5Vision();
  const x5 = d.parts.find((p) => p.type === "rdk-x5")!.id;
  const s = session(d, x5);
  let rt: Runtime;
  beforeAll(async () => {
    rt = await s.open();
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("prints the model's frame: size, counter, the object's width in pixels, light", async () => {
    await s.say(rt, "import vizio");
    const cam = s.board.devices.find((x) => x.device?.frame)!.device!;
    const f = cam.frame!(s.board.now());
    const line = (await s.say(rt, "vizio.camera.capture()"))[0];
    expect(line).toMatch(new RegExp(`^${f.width}×${f.height} frame ${f.counter}: object \\d+ px wide, light ${f.light} %$`));
  });

  it("battery() is the battery's (volts, charge), and rail() any power part's volts", async () => {
    await s.say(rt, "import vizio");
    expect(await s.say(rt, "vizio.battery()")).toEqual(["(8.4, 100)"]);
    s.board.devices.find((x) => x.part.type === "lipo-2s")!.device!.setScene("charge", 0);
    expect(await s.say(rt, "vizio.battery()")).toEqual(["(6.6, 0)"]);
    expect(await s.say(rt, "vizio.rail('lipo')")).toEqual(["6.6"]);
    expect((await s.say(rt, "vizio.rail('nope')")).at(-1)).toBe('OSError: No power part named "nope" is listed for this board.');
  });
});
