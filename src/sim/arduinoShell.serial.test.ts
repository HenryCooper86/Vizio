// The Serial Monitor's serial devices: the bus servo adapter (`servo <id> <pos>`)
// and the HC-05 (`bt <text>`, lines from the phone), over the real device models, with the sketch that mirrors them.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { serialMonitor } from "./arduinoShell";
import { consoleDevices } from "./arduinoSketch";
import { simModel } from "./model";
import type { Shell, SimBoard } from "./types";

function open(d: Design, boardId: string, lang: Lang = "en", warnings = true): { sh: Shell; board: SimBoard } {
  const board = simModel(d, warnings ? runChecks(d) : [], boardId);
  return { sh: serialMonitor(board, d, lang)!, board };
}

/** An ESP32 with the adapter on its Serial1 pins (GPIO16 RX, GPIO17 TX), one servo (ID 3) and a battery. */
function espServo() {
  const b = builder();
  const esp = b.add("esp32-devkitc");
  const bus = b.add("bus-servo-adapter");
  const servo = b.add("sts3215", { id: 3 });
  const lipo = b.add("lipo-2s");
  b.wire([esp, "gpio17"], [bus, "tx"]);
  b.wire([esp, "gpio16"], [bus, "rx"]);
  b.wire([esp, "gnd1"], [bus, "gnd"]);
  b.wire([lipo, "plus"], [bus, "dc-plus"]);
  b.wire([lipo, "minus"], [bus, "dc-minus"]);
  b.cable([bus, "servo1"], [servo, "bus1"]);
  return { d: b.design, esp };
}

/** An Uno with an HC-05 on d10 (its TXD) and d11 (its RXD). */
function unoBluetooth() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const hc = b.add("hc05-bluetooth");
  b.wire([hc, "vcc"], [uno, "5v"]);
  b.wire([hc, "gnd"], [uno, "gnd1"]);
  b.wire([hc, "txd"], [uno, "d10"]);
  b.wire([hc, "rxd"], [uno, "d11"]);
  return { d: b.design, uno, hc };
}

describe("servo <id> <pos> (bus servo adapter)", () => {
  it("is a device named servo, and the sketch is SCServo's WritePosEx and ReadPos on Serial1 at 1 Mbaud", () => {
    const { d, esp } = espServo();
    expect(consoleDevices(d, esp)!.map((x) => [x.kind, x.name])).toEqual([["busServo", "servo"], ["pin", "pin17"], ["pin", "pin16"]].slice(0, 1));
    const { sh } = open(d, esp);
    expect(sh.code).toContain("#include <SCServo.h>");
    expect(sh.code).toContain("SMS_STS st;");
    expect(sh.code).toContain("HardwareSerial servoSerial(1);");
    expect(sh.code).toMatch(/servoSerial\.begin\(1000000, SERIAL_8N1, \w+, \w+\);/);
    expect(sh.code).toContain("st.pSerial = &servoSerial;");
    expect(sh.code).toContain("st.WritePosEx(id, pos, 1500, 50)");
    expect(sh.code).toContain("st.ReadPos(id)");
    expect(sh.run("help").join("\n")).toContain("servo <id> <pos>");
  });

  it("reads where the servo is, then moves it with the real packets", () => {
    const { d, esp } = espServo();
    expect(runChecks(d).filter((w) => w.severity === "problem")).toEqual([]);
    const { sh, board } = open(d, esp);
    expect(sh.run("servo 3")).toEqual(["servo: ID 3 is at 2048"]);
    expect(sh.run("servo 3 3000")).toEqual(["servo: ID 3 to 3000"]);
    board.tick(50);
    // WritePosEx(speed 1500, acceleration 50): the horn is on its way, not there.
    const mid = Number(sh.run("servo 3")[0].split(" ").pop());
    expect(mid).toBeGreaterThan(2048);
    expect(mid).toBeLessThan(3000);
    board.tick(4000);
    expect(sh.run("servo 3")).toEqual(["servo: ID 3 is at 3000"]);
  });

  it("says when nothing answers at that ID, and what a bad argument should be", () => {
    const { d, esp } = espServo();
    const { sh } = open(d, esp);
    expect(sh.run("servo 9")).toEqual(["servo: no servo answered at ID 9"]);
    expect(sh.run("servo 9 100")).toEqual(["servo: no servo answered at ID 9"]);
    expect(sh.run("servo 3 5000")).toEqual(["servo: give an ID and a position from 0 to 4095, or only an ID to read where it is"]);
    expect(sh.run("servo")).toEqual(["servo: give an ID and a position from 0 to 4095, or only an ID to read where it is"]);
  });

  it("takes the id up to the first space and the rest as the position, exactly as the sketch does", () => {
    const { d, esp } = espServo();
    const { sh, board } = open(d, esp);
    const before = sh.run("servo 3");
    // "2048 junk" is not a number: the sketch prints the bad-value line and moves nothing.
    expect(sh.run("servo 3 2048 junk")).toEqual(["servo: give an ID and a position from 0 to 4095, or only an ID to read where it is"]);
    board.tick(4000);
    expect(sh.run("servo 3")).toEqual(before);
    expect(sh.run("servo 3   3000")).toEqual(["servo: ID 3 to 3000"]);
    expect(sh.code).toContain("int gap = arg.indexOf(' ');");
    expect(sh.code).toContain("String posText = gap < 0 ? \"\" : arg.substring(gap + 1);");
    expect(sh.code).toContain("posText.trim();");
  });

  it("an Uno cannot: SoftwareSerial is too slow for 1 Mbaud, in the sketch and in the monitor", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const bus = b.add("bus-servo-adapter");
    const servo = b.add("sts3215");
    const lipo = b.add("lipo-2s");
    b.wire([uno, "d11"], [bus, "tx"]);
    b.wire([uno, "d10"], [bus, "rx"]);
    b.wire([uno, "gnd1"], [bus, "gnd"]);
    b.wire([lipo, "plus"], [bus, "dc-plus"]);
    b.wire([lipo, "minus"], [bus, "dc-minus"]);
    b.cable([bus, "servo1"], [servo, "bus1"]);
    const { sh } = open(b.design, uno);
    expect(sh.code).toMatch(/SoftwareSerial servoSerial\(\w+, \w+\);/);
    expect(sh.code).toContain("SoftwareSerial cannot reach 1000000 baud");
    expect(sh.run("servo 1 100")[0]).toMatch(/^servo: SoftwareSerial cannot run at 1000000 baud/);
  });

  it("with the jumper on B the adapter is not reachable, and the monitor says so", () => {
    const { d, esp } = espServo();
    const adapter = d.parts.find((p) => p.type === "bus-servo-adapter")!;
    adapter.settings = { ...adapter.settings, jumper: "b" };
    const { sh } = open(d, esp);
    // The header is cut off on B, so no pins reach the board: no servo command at all.
    expect(sh.run("servo 3")[0]).toMatch(/^unknown command/);
  });
});

describe("bt <text> (HC-05)", () => {
  it("sends a line the phone sees, and prints the lines the phone sends as they arrive", () => {
    const { d, uno, hc } = unoBluetooth();
    // An Uno's 5 V TX into the module's RXD needs a level shifter; the monitor simulates the wiring as drawn.
    const { sh, board } = open(d, uno, "en", false);
    const dev = board.devices.find((x) => x.part.id === hc)!.device!;
    expect(consoleDevices(d, uno)!.map((x) => x.name)).toContain("bt");
    expect(sh.code).toContain("SoftwareSerial btSerial(");
    expect(sh.code).toContain("btSerial.begin(9600);");
    expect(sh.code).toContain("btSerial.println(arg);");
    expect(sh.code).toContain("void pollBluetooth()");
    // Unpaired: the text goes nowhere, as on the real module, but the sketch cannot know.
    expect(sh.run("bt hello")).toEqual(['bt: sent "hello"']);
    expect(dev.visual(0)).toMatchObject({ toPhone: "" });
    dev.setScene("paired", true);
    sh.run("bt hello again");
    expect(dev.visual(0)).toMatchObject({ kind: "bluetooth", paired: true, toPhone: "hello again" });
    dev.setScene("message", "led on");
    expect(sh.tick(10)).toEqual(['bt: received "led on"']);
    expect(sh.tick(10)).toEqual([]);
    expect(sh.run("bt")).toEqual(["bt: give some text to show"]);
  });

  it("an ESP32 uses a hardware serial port for it", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const hc = b.add("hc05-bluetooth");
    b.wire([hc, "vcc"], [esp, "5v"]);
    b.wire([hc, "gnd"], [esp, "gnd1"]);
    b.wire([hc, "txd"], [esp, "gpio16"]);
    b.wire([hc, "rxd"], [esp, "gpio17"]);
    const { sh } = open(b.design, esp);
    expect(sh.code).toContain("HardwareSerial btSerial(2);");
    expect(sh.code).toMatch(/btSerial\.begin\(9600, SERIAL_8N1, \w+, \w+\);/);
  });

  it("while EN is high the module is at 38400, and the monitor says the sketch is not listening", () => {
    const { d, uno, hc } = unoBluetooth();
    const { sh, board } = open(d, uno, "en", false);
    const dev = board.devices.find((x) => x.part.id === hc)!.device!;
    dev.write("en", { kind: "level", level: 1 }, 0);
    expect(dev.serial!.baud).toBe(38400);
    expect(sh.run("bt AT")).toEqual(['bt: sent "AT"', "ℹ note: bt is not listening at 9600 baud (it talks at 38400, which is AT mode while EN is high)"]);
  });
});

describe("Chinese", () => {
  it("the new lines carry no stray English", () => {
    const { d, esp } = espServo();
    const { sh } = open(d, esp, "zh");
    const text = [...sh.run("servo 3"), ...sh.run("servo 9"), ...sh.run("servo 3 5000"), ...sh.run("servo 3 100")];
    expect(text).toContain("servo: ID 3 在 2048");
    expect(sh.run("help").join("\n")).toContain("servo <id> <pos>  把总线舵机转到 0-4095");
    expect(strayEnglish(text.join("\n"), [...PART_TEXT_NAMES, "servo", "pos", "SCServo", "ID"])).toEqual([]);
  });
});
