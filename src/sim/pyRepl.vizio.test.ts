import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { rdkX5Vision } from "../examples/rdkX5Vision";
import { strayEnglish } from "../i18n/testing";
import type { Lang } from "../i18n/lang";
import { objectRadius } from "./scene";
import { pythonRepl } from "./pyRepl";
import { simModel } from "./model";
import type { Shell, SimBoard } from "./types";

function open(d: Design, boardId: string, lang: Lang = "en"): { sh: Shell; board: SimBoard } {
  const board = simModel(d, runChecks(d), boardId);
  const sh = pythonRepl(board, d, lang)!;
  return { sh, board };
}

/** A Pico 2 on UART0 (GP0 TX, GP1 RX) with a bus servo adapter, one servo and a battery. */
function picoServo(jumper: "a" | "b" = "a") {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const bus = b.add("bus-servo-adapter", { jumper });
  const servo = b.add("sts3215", { id: 3 });
  const lipo = b.add("lipo-2s");
  b.wire([pico, "pin1"], [bus, "tx"]);
  b.wire([pico, "pin2"], [bus, "rx"]);
  b.wire([pico, "pin3"], [bus, "gnd"]);
  b.wire([lipo, "plus"], [bus, "dc-plus"]);
  b.wire([lipo, "minus"], [bus, "dc-minus"]);
  b.cable([bus, "servo1"], [servo, "bus1"]);
  return { d: b.design, pico };
}

/** A Pico 2 with an HC-05 on UART0 and its EN on GP2. */
function picoBluetooth() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const hc = b.add("hc05-bluetooth");
  b.wire([hc, "vcc"], [pico, "pin40"]);
  b.wire([hc, "gnd"], [pico, "pin3"]);
  b.wire([hc, "rxd"], [pico, "pin1"]);
  b.wire([hc, "txd"], [pico, "pin2"]);
  b.wire([hc, "en"], [pico, "pin4"]);
  return { d: b.design, pico, hc };
}

describe("vizio.bus_servo (MicroPython on a Pico 2)", () => {
  it("reads the position over the real STS packets, and move() turns the horn", () => {
    const { d, pico } = picoServo();
    expect(runChecks(d).filter((w) => w.severity === "problem")).toEqual([]);
    const { sh } = open(d, pico);
    expect(sh.run("s = vizio.bus_servo(3)")).toEqual([]);
    expect(sh.run("s.position()")).toEqual(["2048"]);
    expect(sh.run("s.degrees()")).toEqual(["180.0"]);
    expect(sh.run("s.ping()")).toEqual(["True"]);
    expect(sh.run("s.move(3072)")).toEqual([]);
    expect(sh.run("import time")).toEqual([]);
    sh.run("time.sleep(2)");
    expect(sh.run("s.position()")).toEqual(["3072"]);
    expect(sh.run("s.degrees()")).toEqual(["270.0"]);
  });

  it("move(pos, speed) goes at the speed it is given", () => {
    const { d, pico } = picoServo();
    const { sh } = open(d, pico);
    sh.run("s = vizio.bus_servo(3)");
    sh.run("s.move(4095, 1000)");
    sh.run("import time");
    sh.run("time.sleep(0.5)");
    const mid = Number(sh.run("s.position()")[0]);
    expect(mid).toBeGreaterThan(2048);
    expect(mid).toBeLessThan(2048 + 1000 * 0.5 + 100); // not faster than 1000 steps/s
    sh.run("time.sleep(2)");
    expect(sh.run("s.position()")).toEqual(["4095"]);
  });

  it("says so for an ID nobody answers, a bad position, and a wrong speed", () => {
    const { d, pico } = picoServo();
    const { sh } = open(d, pico);
    expect(sh.run("vizio.bus_servo(9).position()")).toEqual(["OSError: No servo answered at ID 9."]);
    expect(sh.run("vizio.bus_servo(9).ping()")).toEqual(["False"]);
    expect(sh.run("vizio.bus_servo(3).move(4096)")).toEqual(["ValueError: A servo position is 0 to 4095."]);
    expect(sh.run("vizio.bus_servo(3).move(10, 5000)")[0]).toMatch(/^ValueError: A servo speed/);
  });

  it("does not work with the adapter's jumper on B, or with no adapter", () => {
    const b = picoServo("b");
    const { sh } = open(b.d, b.pico);
    expect(sh.run("vizio.bus_servo(3).position()")[0]).toMatch(/^OSError: .*jumper is on B/);
    const empty = builder();
    const p = empty.add("pi-pico-2");
    expect(open(empty.design, p).sh.run("vizio.bus_servo(1).position()")).toEqual(["OSError: No Bus Servo Adapter is wired to this board."]);
  });

  it("machine.UART talks the same bytes: a PING packet gets the status packet back", () => {
    const { d, pico } = picoServo();
    const { sh } = open(d, pico);
    sh.run("from machine import UART");
    sh.run("u = UART(0, 1000000)");
    expect(sh.run("u.read()")).toEqual([]); // None prints nothing
    expect(sh.run("u.write(bytes([255, 255, 3, 2, 1, 249]))")).toEqual(["6"]);
    expect(sh.run("u.any()")).toEqual(["6"]);
    expect(sh.run("u.read()")).toEqual(["b'\\xff\\xff\\x03\\x02\\x00\\xfa'"]);
  });

  it("UART.write takes a str too (UTF-8), as MicroPython does", () => {
    const { d, pico } = picoServo();
    const { sh } = open(d, pico);
    sh.run("from machine import UART");
    sh.run("u = UART(0, 1000000)");
    expect(sh.run("u.write('hi')")).toEqual(["2"]);
    expect(sh.run("u.write('é')")).toEqual(["2"]);
  });

  it("a UART at the wrong baud hears nothing", () => {
    const { d, pico } = picoServo();
    const { sh } = open(d, pico);
    sh.run("from machine import UART");
    sh.run("u = UART(0, 115200)");
    sh.run("u.write(bytes([255, 255, 3, 2, 1, 249]))");
    expect(sh.run("u.read()")).toEqual([]); // None prints nothing
  });
});

describe("vizio.bluetooth", () => {
  it("sends a line the phone sees, and returns the lines the phone sends", () => {
    const { d, pico, hc } = picoBluetooth();
    expect(runChecks(d).filter((w) => w.severity === "problem")).toEqual([]);
    const { sh, board } = open(d, pico);
    const dev = board.devices.find((x) => x.part.id === hc)!.device!;
    expect(sh.run("vizio.bluetooth.lines()")).toEqual(["[]"]);
    dev.setScene("paired", true);
    sh.run("vizio.bluetooth.send('hello')");
    expect(dev.visual(0)).toMatchObject({ kind: "bluetooth", paired: true, toPhone: "hello" });
    dev.setScene("message", "go");
    expect(sh.run("vizio.bluetooth.lines()")).toEqual(["['go']"]);
    expect(sh.run("vizio.bluetooth.lines()")).toEqual(["[]"]);
  });

  it("AT commands need EN high", () => {
    const { d, pico } = picoBluetooth();
    const { sh } = open(d, pico);
    expect(sh.run("vizio.bluetooth.at('AT')")).toEqual(["OSError: The HC-05 did not answer. Raise its EN pin to enter AT mode."]);
    sh.run("from machine import Pin");
    sh.run("en = Pin(2, Pin.OUT, value=1)");
    expect(sh.run("vizio.bluetooth.at('AT+NAME?')")).toEqual(["['+NAME:HC-05', 'OK']"]);
    expect(sh.run("vizio.bluetooth.at('AT+VERSION?')")).toEqual(["['+VERSION:2.0-20100601', 'OK']"]);
    expect(sh.run("vizio.bluetooth.at('NOPE')")).toEqual(["['ERROR:(0)']"]);
  });

  it("bytes the phone sent while the UART was at the wrong baud are gone, not delivered when the baud is fixed", () => {
    const { d, pico, hc } = picoBluetooth();
    const { sh, board } = open(d, pico);
    const dev = board.devices.find((x) => x.part.id === hc)!.device!;
    dev.setScene("paired", true);
    dev.setScene("message", "on");
    sh.run("from machine import UART");
    sh.run("u = UART(0, 115200)");
    expect(sh.run("u.read()")).toEqual([]);
    sh.run("u.init(baudrate=9600)");
    expect(sh.run("u.read()")).toEqual([]); // None: the garbage was dropped
    dev.setScene("message", "go");
    expect(sh.run("u.readline()")).toEqual(["b'go\\r\\n'"]);
  });

  it("machine.UART at 9600 reads the phone's line as bytes", () => {
    const { d, pico, hc } = picoBluetooth();
    const { sh, board } = open(d, pico);
    const dev = board.devices.find((x) => x.part.id === hc)!.device!;
    dev.setScene("paired", true);
    dev.setScene("message", "on");
    sh.run("from machine import UART");
    sh.run("u = UART(0, 9600)");
    expect(sh.run("u.readline()")).toEqual(["b'on\\r\\n'"]);
  });
});

describe("vizio.camera, vizio.battery and vizio.rail (Hobot.GPIO on an RDK X5)", () => {
  const x5 = () => {
    const d = rdkX5Vision();
    return open(d, d.parts.find((p) => p.type === "rdk-x5")!.id);
  };

  it("camera.capture() prints the frame the model describes", () => {
    const { sh, board } = x5();
    const cam = board.devices.find((x) => x.device?.frame)!;
    const f = cam.device!.frame!(0);
    const px = Math.round(2 * objectRadius(f) * f.height);
    expect(f.distanceCm).toBeNull(); // a colour camera: no distance claimed
    expect(sh.run("vizio.camera.capture()")).toEqual([`${f.width}×${f.height} frame 0: object ${px} px wide, light ${f.light} %`]);
    board.tick(1000);
    const counter = cam.device!.frame!(board.now()).counter;
    expect(counter).toBeGreaterThan(0);
    expect(sh.run("vizio.camera.capture()")[0]).toContain(`frame ${counter}:`);
    cam.device!.setScene("light", 70);
    expect(sh.run("vizio.camera.capture()")[0]).toMatch(/, light 70 %$/);
    // A depth camera (here the same device told to measure) also says how far the object is.
    const colour = cam.device!.frame!;
    cam.device!.frame = (t) => ({ ...colour(t), distanceCm: 50 });
    expect(sh.run("vizio.camera.capture()")[0]).toMatch(/px wide at 50 cm, light 70 %$/);
  });

  it("battery() is the battery's (volts, charge) and rail() any power part's volts", () => {
    const { sh, board } = x5();
    expect(sh.run("vizio.battery()")).toEqual(["(8.4, 100)"]);
    const lipo = board.devices.find((x) => x.part.type === "lipo-2s")!.device!;
    lipo.setScene("charge", 50);
    expect(sh.run("vizio.battery()")).toEqual(["(7.4, 50)"]);
    lipo.setScene("charge", 0);
    expect(sh.run("vizio.battery()")).toEqual(["(6.6, 0)"]);
    expect(sh.run("vizio.rail('lipo')")).toEqual(["6.6"]);
    expect(sh.run("vizio.rail('nothing')")).toEqual(['OSError: No power part named "nothing" is listed for this board.']);
  });

  it("serial.Serial on the header reaches the adapter and the servo (pyserial shape)", () => {
    const { sh } = x5();
    sh.run("import serial");
    sh.run("p = serial.Serial('/dev/ttyS1', 1000000)");
    expect(sh.run("p.write(bytes([255, 255, 1, 2, 1, 251]))")).toEqual(["6"]);
    expect(sh.run("p.in_waiting")).toEqual(["6"]);
    expect(sh.run("p.read(6)")).toEqual(["b'\\xff\\xff\\x01\\x02\\x00\\xfc'"]);
    expect(sh.run("p.read(1)")).toEqual(["b''"]);
  });

  it("pyserial refuses a str in write (TypeError) while MicroPython's UART.write accepts it", () => {
    const { sh } = x5();
    sh.run("import serial");
    sh.run("p = serial.Serial('/dev/ttyS1', 1000000)");
    expect(sh.run("p.write('text')")).toEqual([expect.stringMatching(/^TypeError: /)]);
    expect(sh.run("p.write(b'text')")).toEqual(["4"]);
    const { d, pico } = picoServo();
    const pico2 = open(d, pico).sh;
    pico2.run("from machine import UART");
    pico2.run("u = UART(0, 1000000)");
    expect(pico2.run("u.write('text')")).toEqual(["4"]);
  });

  it("works through the bus servo shortcut on the Hobot dialect too", () => {
    const { sh } = x5();
    expect(sh.run("vizio.bus_servo(1).position()")).toEqual(["2048"]);
    sh.run("vizio.bus_servo(1).move(0)");
    sh.run("import time");
    sh.run("time.sleep(3)");
    expect(sh.run("vizio.bus_servo(1).position()")).toEqual(["0"]);
  });
});

describe("vizio on the Pi 5 (gpiozero)", () => {
  it("camera.capture() for a colour camera leaves the distance out, and no battery says so", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const cam = b.add("pi-camera-module-3");
    b.cable([pi, "cam0"], [cam, "cam"]);
    const { sh } = open(b.design, pi);
    const line = sh.run("vizio.camera.capture()")[0];
    expect(line).toMatch(/^\d+×\d+ frame 0: object \d+ px wide, light 80 %$/);
    expect(sh.run("vizio.battery()")).toEqual(["OSError: No battery is listed for this board."]);
    expect(sh.run("help()").join("\n")).toContain("vizio.camera.capture()");
  });
});

describe("the Chinese console words", () => {
  it("camera and error lines are Chinese and carry no stray English", () => {
    const d = rdkX5Vision("zh");
    const { sh } = open(d, d.parts.find((p) => p.type === "rdk-x5")!.id, "zh");
    const lines = [...sh.run("vizio.camera.capture()"), ...sh.run("vizio.bus_servo(9).position()"), ...sh.run("vizio.rail('zzz')")];
    expect(lines[0]).toMatch(/^\d+×\d+ 第 \d+ 帧：物体宽 \d+ 像素，光照 \d+ %$/);
    expect(lines[1]).toContain("没有舵机应答");
    for (const l of lines) expect(strayEnglish(l, ["OSError", "ID", "zzz"])).toEqual([]);
  });
});
