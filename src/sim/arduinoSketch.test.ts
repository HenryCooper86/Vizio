import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import { obstacleCar } from "../examples/obstacleCar";
import { pinSetup } from "../export/pinSetup";
import type { Lang } from "../i18n/lang";
import { consoleDevices, consoleSketch } from "./arduinoSketch";

/** Every device kind on an Uno (no power wiring: the sketch only reads pins). */
export function fullRobot() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const sonar = b.add("hc-sr04");
  const servo = b.add("sg90");
  const servo2 = b.add("mg996r");
  const drv = b.add("l298n");
  const tb = b.add("tb6612fng");
  const step = b.add("a4988");
  const relay = b.add("relay-module-5v-1ch");
  const oled = b.add("ssd1306-oled-i2c");
  const imu = b.add("mpu6050-gy521");
  const line = b.add("tcrt5000");
  const btn = b.add("push-button-6mm");
  const lidar = b.add("ld19-lidar");
  b.wire([uno, "d2"], [lidar, "tx"]);
  b.wire([uno, "d3"], [sonar, "trig"]);
  b.wire([uno, "d4"], [sonar, "echo"]);
  b.wire([uno, "d7"], [servo, "signal"]);
  b.wire([uno, "d8"], [servo2, "signal"]);
  b.wire([uno, "d9"], [drv, "in1"]);
  b.wire([uno, "d10"], [drv, "in2"]);
  b.wire([uno, "d11"], [drv, "ena"]);
  b.wire([uno, "d12"], [drv, "in3"]);
  b.wire([uno, "d13"], [drv, "in4"]);
  b.wire([uno, "a0"], [tb, "ain1"]);
  b.wire([uno, "a1"], [tb, "ain2"]);
  b.wire([uno, "d0"], [step, "step"]);
  b.wire([uno, "d1"], [step, "dir"]);
  b.wire([uno, "a3"], [relay, "in"]);
  b.wire([uno, "a4"], [oled, "sda"]);
  b.wire([uno, "a5"], [oled, "scl"]);
  b.wire([uno, "a4"], [imu, "sda"]);
  b.wire([uno, "a5"], [imu, "scl"]);
  b.wire([uno, "a2"], [line, "ao"]);
  b.wire([uno, "d5"], [line, "do"]);
  b.wire([uno, "gnd1"], [btn, "p3"]);
  return { d: { ...b.design, name: "Full robot" }, board: uno };
}

describe("consoleSketch", () => {
  it("is null for a board that isn't Arduino-language", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    expect(consoleSketch(b.design, pico, "en")).toBeNull();
  });

  for (const [lang, name] of [["en", "car-en"], ["zh", "car-zh"]] as [Lang, string][]) {
    it(`car sketch, ${lang}`, async () => {
      const d = obstacleCar(lang);
      const board = d.parts.find((p) => p.type === "arduino-uno-r3")!.id;
      const out = consoleSketch(d, board, lang)!;
      await expect(out.code).toMatchFileSnapshot(`./__fixtures__/sketch/${name}.txt`);
      expect(out.filename.endsWith(".ino")).toBe(true);
    });

    it(`keeps the pin setup constants and pin modes verbatim, ${lang}`, () => {
      const d = obstacleCar(lang);
      const board = d.parts.find((p) => p.type === "arduino-uno-r3")!.id;
      const base = pinSetup(d, board, lang)!.code;
      const out = consoleSketch(d, board, lang)!.code;
      const consts = base.slice(0, base.indexOf("void setup()"));
      for (const line of consts.split("\n").filter((l) => l.trim())) expect(out).toContain(line);
      const setup = base.slice(base.indexOf("void setup() {\n") + 15, base.indexOf("\n}\n"));
      for (const line of setup.split("\n")) expect(out).toContain(line);
      expect(out).not.toContain("your code here");
      expect(out).not.toContain("你的代码");
    });
  }

  it("has balanced braces and parentheses, and ASCII outside strings and comments", () => {
    const { d, board } = fullRobot();
    const code = consoleSketch(d, board, "en")!.code;
    const bare = code
      .split("\n")
      .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/'(?:[^'\\]|\\.)'/g, "''").replace(/\/\/.*$/, ""))
      .join("\n");
    const count = (ch: string) => bare.split(ch).length - 1;
    expect(count("{")).toBe(count("}"));
    expect(count("(")).toBe(count(")"));
    expect(bare).toMatch(/^[\x00-\x7f]*$/);
    for (const inc of ["<Servo.h>", "<Wire.h>", "<Adafruit_SSD1306.h>", "<Adafruit_GFX.h>", "<SoftwareSerial.h>"])
      expect(code).toContain(`#include ${inc}`);
    expect(code).toContain("Serial.begin(115200);");
    expect(code).toContain("void loop() {");
  });

  it("the OLED prints 4 rows of 16 characters, 16 pixels apart", () => {
    const { d, board } = fullRobot();
    const code = consoleSketch(d, board, "en")!.code;
    expect(code).toContain("for (int row = 0; row < 4; row++)");
    expect(code).toContain("oledDisplay.setCursor(0, 16 * row);");
    expect(code).toContain("arg.substring(row * 16, (row + 1) * 16)");
    expect(code).not.toContain("oled: no answer");
  });

  it("uses a cast Wire.requestFrom and integer lidar angles", () => {
    const { d, board } = fullRobot();
    const code = consoleSketch(d, board, "en")!.code;
    expect(code).toContain("Wire.requestFrom((uint8_t)0x68, (uint8_t)14, (uint8_t)true)");
    expect(code).toContain("(long)round(from)");
  });

  it("an ESP32 sketch includes ESP32Servo, an Uno keeps Servo.h", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const servo = b.add("sg90");
    b.wire([esp, "gpio18"], [servo, "signal"]);
    const code = consoleSketch(b.design, esp, "en")!.code;
    expect(code).toContain("#include <ESP32Servo.h> // ESP32Servo by Kevin Harrington");
    expect(code).not.toContain("<Servo.h>");
    const full = fullRobot();
    const uno = consoleSketch(full.d, full.board, "en")!.code;
    expect(uno).toContain("#include <Servo.h>");
    expect(uno).not.toContain("ESP32Servo");
  });

  it("names devices by design order", () => {
    const { d, board } = fullRobot();
    const names = consoleDevices(d, board)!.map((x) => x.name);
    expect(names).toEqual(
      expect.arrayContaining(["distance", "servo1", "servo2", "motor_a", "motor_b", "motor_c", "stepper", "relay", "oled", "imu", "line", "lidar"]),
    );
    expect(names.indexOf("distance")).toBeLessThan(names.indexOf("servo1"));
    expect(names.indexOf("servo1")).toBeLessThan(names.indexOf("motor_a"));
  });

  it("the car has distance, motor_a and motor_b", () => {
    const d = obstacleCar("en");
    const board = d.parts.find((p) => p.type === "arduino-uno-r3")!.id;
    expect(consoleDevices(d, board)!.map((x) => x.name)).toEqual(["distance", "motor_a", "motor_b"]);
  });
});

describe("through a level shifter (R117)", () => {
  it("an ESP32 names the HC-SR04 whose Echo crosses a BSS138 channel, and the sketch sets the echo pin's mode", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: true });
    const sonar = b.add("hc-sr04");
    const shifter = b.add("level-shifter-bss138");
    b.wire([sonar, "vcc"], [esp, "5v"]);
    b.wire([sonar, "gnd"], [esp, "gnd1"]);
    b.wire([sonar, "trig"], [esp, "gpio16"]);
    b.wire([sonar, "echo"], [shifter, "hv1"]);
    b.wire([shifter, "lv1"], [esp, "gpio17"]);
    b.wire([shifter, "lv"], [esp, "3v3"]);
    b.wire([shifter, "hv"], [esp, "5v"]);
    b.wire([shifter, "gnd1"], [esp, "gnd2"]);
    expect(runChecks(b.design).filter((w) => w.severity === "problem")).toEqual([]);
    const devices = consoleDevices(b.design, esp)!;
    const d = devices.find((x) => x.kind === "distance");
    expect(d && d.kind === "distance" ? [d.trig.boardPin, d.echo.boardPin] : null).toEqual(["gpio16", "gpio17"]);
    const code = consoleSketch(b.design, esp, "en")!.code;
    expect(code).toMatch(/pinMode\(\w*ECHO\w*|pinMode\(\w+, INPUT\);/);
    expect(code).toContain("pulseIn(");
  });
});
