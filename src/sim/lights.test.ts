// The LED, the passive buzzer and the WS2812B strip through every shell: the
// Serial Monitor and the sketch it mirrors, the scripted Python REPLs of the
// Pico 2, the Pi 5 and the RDK boards.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import type { Lang } from "../i18n/lang";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { consoleDevices, consoleSketch, PWM_HZ } from "./arduinoSketch";
import { serialMonitor } from "./arduinoShell";
import { createShell } from "./console";
import { simModel } from "./model";
import type { SimBoard, SimVisual } from "./types";

const board = (d: Design, id: string) => simModel(d, runChecks(d), id);
const visualOf = (b: SimBoard, partId: string): SimVisual => b.visuals().get(partId)!;
const colours = (b: SimBoard, partId: string) => {
  const v = visualOf(b, partId);
  return v.kind === "pixels" ? v.colours : [];
};

// ---- the designs

// An Uno's 5V pin cannot feed more than a few LEDs at their 60 mA peak, so the default strip is 4.
function onUno(leds = 4) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const led = b.add("led-5mm");
  const buzzer = b.add("buzzer-ky006");
  const strip = b.add("ws2812b-strip", { leds });
  b.wire([led, "anode"], [uno, "d9"]);
  b.wire([led, "cathode"], [uno, "gnd3"]);
  b.wire([buzzer, "s"], [uno, "d8"]);
  b.wire([buzzer, "gnd"], [uno, "gnd3"]);
  b.wire([strip, "5v"], [uno, "5v"]);
  b.wire([strip, "gnd"], [uno, "gnd3"]);
  b.wire([strip, "din"], [uno, "d6"]);
  return { d: { ...b.design, name: "Lights" }, uno, led, buzzer, strip };
}

/** A 3.3 V board: the strip's DIN goes through a BSS138 channel up to 5 V. */
function lowVoltage(type: string, pins: { led: string; buzzer: string; data: string; gnd: string; v33: string; v5: string; gndB: string }, strip = { leds: 8 }, ownSupply = false) {
  const b = builder();
  const brd = b.add(type);
  const led = b.add("led-5mm");
  const buzzer = b.add("buzzer-ky006");
  const leds = b.add("ws2812b-strip", strip);
  const shifter = b.add("level-shifter-bss138");
  b.wire([led, "anode"], [brd, pins.led]);
  b.wire([led, "cathode"], [brd, pins.gnd]);
  b.wire([buzzer, "s"], [brd, pins.buzzer]);
  b.wire([buzzer, "gnd"], [brd, pins.gnd]);
  // The strip's 5 V comes from the board's pin, or from its own battery and regulator.
  let five: [string, string] = [brd, pins.v5];
  if (ownSupply) {
    const pack = b.add("lipo-2s");
    const reg = b.add("lm2596");
    b.wire([pack, "plus"], [reg, "in_plus"]);
    b.wire([pack, "minus"], [reg, "in_minus"]);
    b.wire([reg, "out_minus"], [brd, pins.gnd]);
    five = [reg, "out_plus"];
  }
  b.wire([leds, "5v"], five);
  b.wire([leds, "gnd"], [brd, pins.gnd]);
  b.wire([brd, pins.data], [shifter, "lv1"]);
  b.wire([shifter, "hv1"], [leds, "din"]);
  b.wire([shifter, "lv"], [brd, pins.v33]);
  b.wire([shifter, "hv"], five);
  b.wire([shifter, "gnd1"], [brd, pins.gndB]);
  return { d: { ...b.design, name: "Lights" }, board: brd, led, buzzer, strip: leds };
}
// GP15, GP16, GP18. The Pico's VBUS has too little to give a strip, so this one has a battery and a regulator.
const onPico = () => lowVoltage("pi-pico-2", { led: "pin20", buzzer: "pin21", data: "pin24", gnd: "pin18", v33: "pin36", v5: "pin40", gndB: "pin28" }, { leds: 4 }, true);
const onPi = () => lowVoltage("raspberry-pi-5", { led: "pin11", buzzer: "pin12", data: "pin19", gnd: "pin14", v33: "pin1", v5: "pin2", gndB: "pin6" }); // GPIO17, GPIO18, GPIO10 (MOSI)
const onRdk = () => lowVoltage("rdk-x5", { led: "pin11", buzzer: "pin12", data: "pin19", gnd: "pin14", v33: "pin1", v5: "pin2", gndB: "pin6" });

describe("the designs are ready", () => {
  it("every part is simulated on every board", () => {
    const uno = onUno();
    for (const [d, id] of [[uno.d, uno.uno], ...[onPico(), onPi(), onRdk()].map((x) => [x.d, x.board] as const)] as const) {
      const b = board(d, id);
      const types = b.devices.map((x) => [x.part.type, x.why === null && x.device !== null] as const);
      for (const t of ["led-5mm", "buzzer-ky006", "ws2812b-strip"]) expect(types.find((x) => x[0] === t), t).toEqual([t, true]);
    }
  });
});

// ---- the Serial Monitor

describe("LED, buzzer and strip in the Serial Monitor", () => {
  it("are named led1, buzzer1 and pixels1, and help lists their commands", () => {
    const { d, uno, led, buzzer, strip } = onUno();
    const devices = consoleDevices(d, uno)!;
    expect(devices.filter((x) => x.partId).map((x) => [x.kind, x.name, x.partId])).toEqual([
      ["led", "led1", led],
      ["buzzer", "buzzer1", buzzer],
      ["pixels", "pixels1", strip],
    ]);
    const help = serialMonitor(board(d, uno), d, "en")!.run("help").join("\n");
    expect(help).toContain("led1 on|off|40");
    expect(help).toContain("buzzer1 2000");
    expect(help).toContain("pixels1 255 0 0");
    expect(help).toContain("Devices: led1, buzzer1, pixels1");
  });

  it("led: on, off and a percentage drive the lamp; a bad value is refused", () => {
    const { d, uno, led } = onUno();
    const b = board(d, uno);
    const shell = serialMonitor(b, d, "en")!;
    const bright = () => (visualOf(b, led) as { brightness: number }).brightness;
    expect(bright()).toBe(0);
    expect(shell.run("led1 on")).toEqual(["led1: on"]);
    expect(bright()).toBe(1);
    expect(shell.run("led1 off")).toEqual(["led1: off"]);
    expect(bright()).toBe(0);
    expect(shell.run("led1 40")).toEqual(["led1: 40%"]);
    // analogWrite((40 * 255 + 50) / 100) = 102 of 255
    expect(bright()).toBeCloseTo(102 / 255, 10);
    expect(shell.run("led1 100")).toEqual(["led1: 100%"]);
    expect(bright()).toBe(1);
    expect(shell.run("led1 0")).toEqual(["led1: 0%"]);
    expect(bright()).toBe(0);
    shell.run("led1 25");
    for (const bad of ["101", "-1", "bright", "", "1.5", "ON"]) {
      expect(shell.run(`led1 ${bad}`), bad).toEqual(["led1: say on, off, or a brightness from 0 to 100"]);
    }
    expect(bright()).toBeCloseTo(64 / 255, 10); // a refused command changes nothing
    expect(shell.run("read led1")).toEqual(["led1: nothing to read, it is an output."]);
  });

  it("buzzer: a frequency sounds, off silences, anything else is refused", () => {
    const { d, uno, buzzer } = onUno();
    const b = board(d, uno);
    const shell = serialMonitor(b, d, "en")!;
    const hz = () => (visualOf(b, buzzer) as { hz: number | null }).hz;
    expect(hz()).toBeNull();
    expect(shell.run("buzzer1 2000")).toEqual(["buzzer1: 2000 Hz"]);
    expect(hz()).toBe(2000);
    expect(shell.run("buzzer1 31")).toEqual(["buzzer1: 31 Hz"]);
    expect(hz()).toBe(31);
    expect(shell.run("buzzer1 off")).toEqual(["buzzer1: off"]);
    expect(hz()).toBeNull();
    shell.run("buzzer1 440");
    for (const bad of ["30", "20001", "-5", "loud", "", "440.5"]) {
      expect(shell.run(`buzzer1 ${bad}`), bad).toEqual(["buzzer1: give a frequency from 31 to 20000 Hz, or say off"]);
    }
    expect(hz()).toBe(440);
  });

  it("pixels: all, one, off, and refusals, with the colours the strip shows", () => {
    const { d, uno, strip } = onUno(4);
    const b = board(d, uno);
    const shell = serialMonitor(b, d, "en")!;
    expect(colours(b, strip)).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]); // power-on: all off
    expect(shell.run("pixels1 255 0 0")).toEqual(["pixels1: all LEDs set to 255 0 0"]);
    expect(colours(b, strip)).toEqual(Array.from({ length: 4 }, () => [255, 0, 0]));
    expect(shell.run("pixels1 2 0 0 255")).toEqual(["pixels1: LED 2 set to 0 0 255"]);
    expect(colours(b, strip)).toEqual([[255, 0, 0], [255, 0, 0], [0, 0, 255], [255, 0, 0]]);
    expect(shell.run("pixels1 off")).toEqual(["pixels1: off"]);
    expect(colours(b, strip)).toEqual(Array.from({ length: 4 }, () => [0, 0, 0]));
    shell.run("pixels1 1 2 3");
    const hint = "pixels1: say off, or red green blue from 0 to 255 for every LED, or an LED number from 0 to 3 first for one LED";
    for (const bad of ["", "1", "1 2", "4 0 0 0", "-1 0 0 0", "256 0 0", "0 0 -1", "0 256 0 0", "a b c", "1 2 3 4 5", "1.5 2 3"]) {
      expect(shell.run(`pixels1 ${bad}`), bad).toEqual([hint]);
    }
    expect(colours(b, strip)).toEqual(Array.from({ length: 4 }, () => [1, 2, 3])); // refusals change nothing
    expect(shell.run("pixels1   9   8   7")).toEqual(["pixels1: all LEDs set to 9 8 7"]); // extra spaces are fine
  });

  it("the LED count comes from the strip's setting: the last LED number is count - 1", () => {
    // 60 LEDs draw more than an Uno's 5V can give, so the model does not run the strip; the console still takes the command.
    const { d, uno } = onUno(60);
    const shell = serialMonitor(board(d, uno), d, "en")!;
    expect(shell.run("pixels1 59 1 2 3")[0]).toBe("pixels1: LED 59 set to 1 2 3");
    expect(shell.run("pixels1 60 1 2 3")[0]).toContain("from 0 to 59");
    expect(consoleSketch(d, uno, "en")!.code).toContain("Adafruit_NeoPixel pixels1(60, ");
    expect(consoleSketch(d, uno, "en")!.code).toContain("v[0] > 59");
    // A strip the supply can feed is simulated, with its own count.
    const mid = onUno(4);
    const b = board(mid.d, mid.uno);
    expect(colours(b, mid.strip)).toHaveLength(4);
  });

  it("the sketch is real code: core functions for the LED and buzzer, the NeoPixel library for the strip", () => {
    const { d, uno } = onUno();
    const code = consoleSketch(d, uno, "en")!.code;
    for (const needle of [
      "analogWrite(",
      "(pct * 255 + 50) / 100",
      "noTone(",
      "tone(",
      "arg.toInt() >= 31 && arg.toInt() <= 20000",
      "#include <Adafruit_NeoPixel.h>",
      "Adafruit_NeoPixel pixels1(4, ",
      "NEO_GRB + NEO_KHZ800",
      "pixels1.begin();",
      "pixels1.fill(colour);",
      "pixels1.setPixelColor(v[0], colour);",
      "pixels1.show();",
      "pixels1.clear();",
      "int parseNumbers(const String& arg, long* out, int max) {",
      'Serial.println(String() + F("led1: ") + String(pct) + F("%"));',
      'Serial.println(String() + F("buzzer1: ") + String(arg.toInt()) + F(" Hz"));',
      'Serial.println(String() + F("pixels1: all LEDs set to ") + String(v[0]) + F(" ") + String(v[1]) + F(" ") + String(v[2]));',
    ])
      expect(code, needle).toContain(needle);
    expect(code.match(/int parseNumbers\(/g)).toHaveLength(1);
    // The pins belong to the devices, not to bare pin<N> commands.
    expect(code).not.toMatch(/name == "pin(6|8|9)"/);
    expect(code).toContain("// Adafruit NeoPixel by Adafruit: install it from the Library Manager");
  });

  it("the strip's library is guarded: with it the real code, without it a stand-in and one startup line", () => {
    const { d, uno } = onUno();
    for (const lang of ["en", "zh"] as Lang[]) {
      const code = consoleSketch(d, uno, lang)!.code;
      expect(code).toContain("#if __has_include(<Adafruit_NeoPixel.h>)\n#include <Adafruit_NeoPixel.h>\n#else");
      expect(code).toContain("class Adafruit_NeoPixel {");
      expect(code.indexOf("#else")).toBeLessThan(code.indexOf("#endif"));
      expect(code).toContain("#if !__has_include(<Adafruit_NeoPixel.h>)");
      expect(code).toContain(`Serial.println(F(${JSON.stringify(SERIAL_MONITOR[lang].pixelsMissing)}));`);
      expect(code.match(/^#include <Adafruit_NeoPixel\.h>$/gm)).toHaveLength(1);
      expect(code.match(/^#if/gm)!.length).toBe(code.match(/^#endif/gm)!.length);
    }
    expect(SERIAL_MONITOR.en.pixelsMissing).toContain("NeoPixel library is not installed");
    expect(strayEnglish(SERIAL_MONITOR.zh.pixelsMissing, ["Adafruit", "NeoPixel"])).toEqual([]);
    expect(strayEnglish(SERIAL_MONITOR.zh.comments.pixelsMissing, ["Adafruit", "NeoPixel"])).toEqual([]);
    // No strip, no guard.
    const b = builder();
    const u = b.add("arduino-uno-r3");
    const l = b.add("led-5mm");
    b.wire([l, "anode"], [u, "d9"]);
    expect(consoleSketch(b.design, u, "en")!.code).not.toContain("__has_include");
    // The simulated shell does not print the not-installed line.
    const u1 = onUno();
    const shell = serialMonitor(board(u1.d, u1.uno), u1.d, "en")!;
    expect(shell.banner.join("\n")).not.toContain("not installed");
  });

  it("the sketch has balanced braces and parentheses, and ASCII outside strings and comments, in both languages", () => {
    const { d, uno } = onUno();
    for (const lang of ["en", "zh"] as Lang[]) {
      const bare = consoleSketch(d, uno, lang)!
        .code.split("\n")
        .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, ""))
        .join("\n");
      const count = (ch: string) => bare.split(ch).length - 1;
      expect(count("{")).toBe(count("}"));
      expect(count("(")).toBe(count(")"));
      expect(bare).toMatch(/^[\x00-\x7f]*$/);
    }
  });

  it("two strips and two LEDs get numbered names; a strip behind nothing is not offered", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const a = b.add("led-5mm");
    const c = b.add("led-5mm");
    b.add("ws2812b-strip"); // not wired
    b.wire([a, "anode"], [uno, "d9"]);
    b.wire([c, "anode"], [uno, "d10"]);
    const names = consoleDevices(b.design, uno)!.map((x) => x.name);
    expect(names).toEqual(["led1", "led2"]);
  });

  it("the Chinese shell and sketch speak Chinese, with no stray English", () => {
    const { d, uno } = onUno(4);
    const b = board(d, uno);
    const shell = serialMonitor(b, d, "zh")!;
    const out = [
      ...shell.run("led1 on"),
      ...shell.run("led1 off"),
      ...shell.run("led1 40"),
      ...shell.run("buzzer1 2000"),
      ...shell.run("buzzer1 off"),
      ...shell.run("pixels1 1 2 3"),
      ...shell.run("pixels1 2 4 5 6"),
      ...shell.run("pixels1 off"),
      ...shell.run("led1 200"),
      ...shell.run("buzzer1 1"),
      ...shell.run("pixels1 x"),
      ...shell.run("help"),
    ];
    expect(out).toContain("led1: 亮");
    expect(out).toContain("led1: 亮度 40%");
    expect(out).toContain("buzzer1: 2000 Hz");
    expect(out).toContain("buzzer1: 已静音");
    expect(out).toContain("pixels1: 所有灯珠已设为 1 2 3");
    expect(out).toContain("pixels1: 第 2 号灯珠已设为 4 5 6");
    expect(out).toContain("pixels1: 已全部熄灭");
    const words = ["led1", "buzzer1", "pixels1", "on", "off", "led", "buzzer", "pixels", "read", "watch", "stop", "help", "name", "ms", "value", "servo1", "motor_a", "stepper", "relay", "oled", "hello", "servo", "text", "bt", "id", "pos", "Hz"];
    for (const line of out) expect(strayEnglish(line, [...words, ...PART_TEXT_NAMES]), line).toEqual([]);
    const m = SERIAL_MONITOR.zh;
    for (const text of [m.comments.led, m.comments.buzzer, m.comments.pixelsShow, m.comments.parseNumbers])
      expect(strayEnglish(text, [...PART_TEXT_NAMES, "analogWrite", "tone", "noTone", "show", "max", "NeoPixel", "Adafruit"]), text).toEqual([]);
    const code = consoleSketch(d, uno, "zh")!.code;
    expect(code).toContain("灯珠编号从 0 开始");
    // English is unchanged where it was: the base help line.
    expect(SERIAL_MONITOR.en.help("x")[3]).toBe("  <name> <value>    set an output: servo1 90, motor_a 200, stepper 200, relay on, oled hello");
  });
});

// ---- the scripted Python REPLs

const num = (x: unknown) => x as number;
const ledBrightness = (b: SimBoard, id: string) => num((visualOf(b, id) as { brightness: number }).brightness);
const buzzerHz = (b: SimBoard, id: string) => (visualOf(b, id) as { hz: number | null }).hz;

describe("LED, buzzer and strip on the Pico 2 (MicroPython)", () => {
  it("an LED on a Pin or a PWM", () => {
    const { d, board: id, led } = onPico();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("from machine import Pin, PWM");
    shell.run("p = Pin(15, Pin.OUT)");
    shell.run("p.value(1)");
    expect(ledBrightness(b, led)).toBe(1);
    shell.run("p.off()");
    expect(ledBrightness(b, led)).toBe(0);
    shell.run("pwm = PWM(Pin(15), freq=1000, duty_u16=32768)");
    expect(ledBrightness(b, led)).toBeCloseTo(32768 / 65535, 10);
    shell.run("pwm.duty_u16(65535)");
    expect(ledBrightness(b, led)).toBe(1);
  });

  it("the buzzer sounds on a PWM at its frequency and not on a steady level", () => {
    const { d, board: id, buzzer } = onPico();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("from machine import Pin, PWM");
    shell.run("p = Pin(16, Pin.OUT)");
    shell.run("p.value(1)");
    expect(buzzerHz(b, buzzer)).toBeNull();
    shell.run("pwm = PWM(p, freq=2000, duty_u16=32768)");
    expect(buzzerHz(b, buzzer)).toBe(2000);
    shell.run("pwm.freq(440)");
    expect(buzzerHz(b, buzzer)).toBe(440);
    shell.run("pwm.duty_u16(0)");
    expect(buzzerHz(b, buzzer)).toBeNull();
    shell.run("pwm.duty_u16(32768)");
    shell.run("pwm.deinit()");
    expect(buzzerHz(b, buzzer)).toBeNull();
  });

  it("neopixel.NeoPixel: the strip changes on write(), not on assignment", () => {
    const { d, board: id, strip } = onPico();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    expect(shell.run("import neopixel")).toEqual([]);
    expect(shell.run("np = neopixel.NeoPixel(Pin(18), 4)")).toEqual([]);
    expect(shell.run("len(np)")).toEqual(["4"]);
    expect(shell.run("np[0] = (255, 0, 0)")).toEqual([]);
    expect(shell.run("np[0]")).toEqual(["(255, 0, 0)"]);
    expect(colours(b, strip)[0]).toEqual([0, 0, 0]); // nothing sent yet
    expect(shell.run("np.write()")).toEqual([]);
    expect(colours(b, strip)[0]).toEqual([255, 0, 0]);
    expect(shell.run("np.fill((0, 10, 20))")).toEqual([]);
    shell.run("np[-1] = (1, 2, 3)");
    shell.run("np.write()");
    expect(colours(b, strip)).toEqual([...Array.from({ length: 3 }, () => [0, 10, 20]), [1, 2, 3]]);
  });

  it("neopixel refuses an index out of range and a wrong colour; a value over 255 wraps as a bytearray does", () => {
    const { d, board: id, strip } = onPico();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("import neopixel");
    shell.run("from machine import Pin");
    shell.run("np = neopixel.NeoPixel(Pin(18), 4)");
    expect(shell.run("np[4] = (1, 2, 3)")).toEqual(["IndexError: index out of range"]);
    expect(shell.run("np[-5] = (1, 2, 3)")).toEqual(["IndexError: index out of range"]);
    expect(shell.run("np[0] = (1, 2)")[0]).toMatch(/^ValueError/);
    expect(shell.run("np[0] = 5")[0]).toMatch(/^TypeError/);
    shell.run("np.write()");
    expect(colours(b, strip)).toEqual(Array.from({ length: 4 }, () => [0, 0, 0]));
    // MicroPython's bytearray keeps the low byte, and the real module does not check.
    shell.run("np[0] = (1, 2, 256)");
    shell.run("np[1] = (-1, 300, 7)");
    shell.run("np.write()");
    expect(colours(b, strip).slice(0, 2)).toEqual([[1, 2, 0], [255, 44, 7]]);
  });

  it("a NeoPixel longer or shorter than the strip is cut or leaves the rest dark", () => {
    const { d, board: id, strip } = onPico();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("import neopixel");
    shell.run("from machine import Pin");
    shell.run("np = neopixel.NeoPixel(Pin(18), 10)");
    shell.run("np.fill((5, 5, 5))");
    shell.run("np.write()");
    expect(colours(b, strip)).toHaveLength(4);
    expect(colours(b, strip).every((c) => c.join() === "5,5,5")).toBe(true);
    shell.run("short = neopixel.NeoPixel(Pin(18), 2)");
    shell.run("short[0] = (9, 9, 9)");
    shell.run("short.write()");
    expect(colours(b, strip)[0]).toEqual([9, 9, 9]);
    expect(colours(b, strip)[1]).toEqual([0, 0, 0]);
  });

  it("a strip on no wired pin shows nothing; the help names neopixel; Chinese speaks Chinese", () => {
    const { d, board: id, strip } = onPico();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("import neopixel");
    shell.run("from machine import Pin");
    shell.run("np = neopixel.NeoPixel(Pin(3), 4)");
    shell.run("np.fill((1, 1, 1))");
    expect(shell.run("np.write()")).toEqual([]);
    expect(colours(b, strip)[0]).toEqual([0, 0, 0]);
    expect(shell.run("help()").join("\n")).toContain("neopixel.NeoPixel");
    const zh = createShell(b, d, "zh")!;
    zh.run("import neopixel");
    zh.run("np = neopixel.NeoPixel(Pin(18), 4)");
    zh.run("np.fill((7, 8, 9))");
    zh.run("np.write()");
    expect(colours(b, strip)[3]).toEqual([7, 8, 9]);
  });
});

describe("LED, buzzer and strip on the Pi 5 (gpiozero)", () => {
  it("LED drives the lamp", () => {
    const { d, board: id, led } = onPi();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("from gpiozero import LED");
    shell.run("l = LED(17)");
    shell.run("l.on()");
    expect(ledBrightness(b, led)).toBe(1);
    shell.run("l.off()");
    expect(ledBrightness(b, led)).toBe(0);
  });

  it("PWMLED value is the brightness", () => {
    const { d, board: id, led } = onPi();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("from gpiozero import PWMLED");
    shell.run("p = PWMLED(17)");
    shell.run("p.value = 0.25");
    expect(ledBrightness(b, led)).toBeCloseTo(0.25, 10);
    shell.run("p.on()");
    expect(ledBrightness(b, led)).toBe(1);
    expect(shell.run("p.value = 2")[0]).toMatch(/^OutputDeviceBadValue/);
    expect(ledBrightness(b, led)).toBe(1);
  });

  it("the buzzer: TonalBuzzer plays a tone, PWMOutputDevice a frequency", () => {
    const { d, board: id, buzzer } = onPi();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("from gpiozero import TonalBuzzer");
    shell.run("from gpiozero.tones import Tone");
    shell.run("t = TonalBuzzer(18)");
    expect(buzzerHz(b, buzzer)).toBeNull();
    shell.run("t.play(Tone(440.0))");
    expect(buzzerHz(b, buzzer)).toBeCloseTo(440, 6);
    shell.run('t.play(Tone("A5"))');
    expect(buzzerHz(b, buzzer)).toBeCloseTo(880, 6);
    expect(shell.run("t.play(Tone(2000.0))")[0]).toMatch(/^OutputDeviceBadValue/); // beyond one octave either side of A4
    expect(buzzerHz(b, buzzer)).toBeCloseTo(880, 6);
    shell.run("t.stop()");
    expect(buzzerHz(b, buzzer)).toBeNull();
    shell.run("from gpiozero import PWMOutputDevice");
    shell.run("b = PWMOutputDevice(18, frequency=2000)");
    shell.run("b.value = 0.5");
    expect(buzzerHz(b, buzzer)).toBe(2000);
    shell.run("b.frequency = 1000");
    expect(buzzerHz(b, buzzer)).toBe(1000);
    shell.run("b.off()");
    expect(buzzerHz(b, buzzer)).toBeNull();
    expect(shell.run("b.frequency = 0")[0]).toMatch(/^ValueError/);
  });

  it("pixels(colours) sends a list of tuples when DIN is on the SPI MOSI pin; the real SPI code is shown", () => {
    const { d, board: id, strip } = onPi();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    expect(shell.run("pixels([(255, 0, 0), (0, 255, 0)])")).toEqual([]);
    expect(colours(b, strip).slice(0, 3)).toEqual([[255, 0, 0], [0, 255, 0], [0, 0, 0]]);
    shell.run("pixels([(1, 2, 3)])"); // LEDs past the list keep their colour, as the stream stops there
    expect(colours(b, strip).slice(0, 3)).toEqual([[1, 2, 3], [0, 255, 0], [0, 0, 0]]);
    expect(shell.run("pixels([(1, 2, 300)])")).toEqual(["ValueError: bytes value out of range"]);
    expect(shell.run("pixels((1, 2, 3))")[0]).toMatch(/^TypeError/);
    expect(shell.run("pixels(5)")[0]).toMatch(/^TypeError/);
    expect(shell.run("help()").join("\n")).toContain("pixels()");
    expect(shell.code).toContain("def pixels(colours):");
    expect(shell.code).toContain("import spidev");
    expect(shell.code).toContain("SPI_BUS = 0");
  });
});

describe("LED, buzzer and strip on the RDK X5 (Hobot.GPIO)", () => {
  it("GPIO.output lights the LED and GPIO.PWM dims it", () => {
    const { d, board: id, led } = onRdk();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("import Hobot.GPIO as GPIO");
    shell.run("GPIO.setmode(GPIO.BOARD)");
    shell.run("GPIO.setup(11, GPIO.OUT)");
    shell.run("GPIO.output(11, GPIO.HIGH)");
    expect(ledBrightness(b, led)).toBe(1);
    shell.run("GPIO.output(11, GPIO.LOW)");
    expect(ledBrightness(b, led)).toBe(0);
    shell.run("p = GPIO.PWM(11, 1000)");
    shell.run("p.start(40)");
    expect(ledBrightness(b, led)).toBeCloseTo(0.4, 10);
    shell.run("p.ChangeDutyCycle(80)");
    expect(ledBrightness(b, led)).toBeCloseTo(0.8, 10);
  });

  it("the buzzer sounds on GPIO.PWM at its frequency and stops with stop()", () => {
    const { d, board: id, buzzer } = onRdk();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    shell.run("import Hobot.GPIO as GPIO");
    shell.run("GPIO.setmode(GPIO.BOARD)");
    shell.run("GPIO.setup(12, GPIO.OUT)");
    shell.run("GPIO.output(12, GPIO.HIGH)");
    expect(buzzerHz(b, buzzer)).toBeNull();
    shell.run("p = GPIO.PWM(12, 2000)");
    shell.run("p.start(50)");
    expect(buzzerHz(b, buzzer)).toBe(2000);
    shell.run("p.ChangeFrequency(1000)");
    expect(buzzerHz(b, buzzer)).toBe(1000);
    shell.run("p.stop()");
    expect(buzzerHz(b, buzzer)).toBeNull();
  });

  it("pixels(colours) works with DIN on header pin 19 and shows the real SPI code", () => {
    const { d, board: id, strip } = onRdk();
    const b = board(d, id);
    const shell = createShell(b, d, "en")!;
    expect(shell.run("pixels([(0, 0, 255), (0, 0, 255), (0, 0, 255)])")).toEqual([]);
    expect(colours(b, strip).slice(0, 4)).toEqual([[0, 0, 255], [0, 0, 255], [0, 0, 255], [0, 0, 0]]);
    expect(shell.code).toContain("def pixels(colours):");
    expect(shell.code).toContain("ls /dev/spidev*");
  });

  it("the three variants share the pixels() source lines", () => {
    const body = (code: string) => code.slice(code.indexOf("def pixels(colours):")).split("\n").slice(1, 17).join("\n").replace(/#.*/g, "");
    const [p, r] = [onPi(), onRdk()];
    const pi = createShell(board(p.d, p.board), p.d, "en")!.code;
    const rdk = createShell(board(r.d, r.board), r.d, "en")!.code;
    expect(body(pi)).toBe(body(rdk));
  });

  it("a strip whose DIN is not on the MOSI pin says why (Pi 5 and RDK)", () => {
    for (const make of [() => lowVoltage("raspberry-pi-5", { led: "pin11", buzzer: "pin12", data: "pin13", gnd: "pin14", v33: "pin1", v5: "pin2", gndB: "pin6" }), () => lowVoltage("rdk-x5", { led: "pin11", buzzer: "pin12", data: "pin13", gnd: "pin14", v33: "pin1", v5: "pin2", gndB: "pin6" })]) {
      const { d, board: id, strip } = make();
      const b = board(d, id);
      const shell = createShell(b, d, "en")!;
      const out = shell.run("pixels([(1, 2, 3)])");
      expect(out[0]).toMatch(/^RuntimeError: the strip's DIN is on pin \d+, not the SPI/);
      expect(colours(b, strip)[0]).toEqual([0, 0, 0]);
    }
  });
});
