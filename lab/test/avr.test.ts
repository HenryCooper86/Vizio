// @vitest-environment node
// The Uno/Nano image end to end (`npm run lab:test:avr` builds it as
// vizio-lab-avr:test): arduino-cli builds a blink the test writes over
// ~/sketch/sketch.ino, `vizio run` runs it on avr8js, and the companion's
// visuals follow the pin while Serial reaches the terminal. Skipped unless
// VIZIO_LAB_IT is set.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../src/checks";
import { builder } from "../../src/checks/testing";
import { planWithParts } from "../../src/connect/withParts";
import type { Design } from "../../src/design/types";
import { starterProgram } from "../../src/program/starterProgram";
import { megaBench, unoRelay } from "../src/fixtures";
import { heredoc, run, startLab, waitUntil, type Lab } from "./harness";

const IMAGE = process.env.VIZIO_LAB_IMAGE || "vizio-lab-avr:test";
let lab: Lab;

const BLINK = `void setup() {
  Serial.begin(9600);
  pinMode(7, OUTPUT);
  Serial.println("blink up");
}
void loop() {
  digitalWrite(7, HIGH);
  delay(500);
  digitalWrite(7, LOW);
  delay(500);
  if (Serial.available()) {
    String s = Serial.readStringUntil('\\n');
    Serial.print("got ");
    Serial.println(s);
  }
}`;

// The Mega (R177): what only its chip has. Every timer's PWM, Serial1 with the
// HC-05, the ADC's channel 8, the TWI on D20/D21, EEPROM past the Uno's 1 KB,
// an interrupt on port E, the sonar on port A and the relay on port L.
const MEGA = `#include <Servo.h>
#include <Wire.h>
#include <EEPROM.h>
Servo arm;
volatile unsigned int edges = 0;
void onEdge() { edges++; }
void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  pinMode(42, OUTPUT);
  pinMode(22, OUTPUT);
  pinMode(23, INPUT);
  analogWrite(4, 200);
  analogWrite(11, 32);
  analogWrite(10, 96);
  analogWrite(5, 128);
  analogWrite(6, 64);
  arm.attach(9);
  arm.write(90);
  attachInterrupt(digitalPinToInterrupt(3), onEdge, CHANGE);
  Wire.begin();
  EEPROM.update(4000, 0x5a);
  Serial.println(F("mega up"));
}
void loop() {
  static byte n = 0;
  digitalWrite(42, n & 1);
  Serial.print(F("n=")); Serial.print(n);
  Serial.print(F(" a8=")); Serial.print(analogRead(A8));
  Serial.print(F(" ee=")); Serial.print(EEPROM.read(4000), HEX);
  digitalWrite(22, LOW); delayMicroseconds(2);
  digitalWrite(22, HIGH); delayMicroseconds(10);
  digitalWrite(22, LOW);
  Serial.print(F(" echo=")); Serial.print(pulseIn(23, HIGH, 30000UL));
  Wire.beginTransmission(0x68);
  Wire.write(0x75);
  byte err = Wire.endTransmission(false);
  Wire.requestFrom(0x68, 1);
  Serial.print(F(" imu=")); Serial.print(err); Serial.print('/'); Serial.print(Wire.read(), HEX);
  Serial.print(F(" edges=")); Serial.println(edges);
  Serial1.print(F("hi "));
  Serial1.println(n);
  while (Serial1.available()) { Serial.print(F("bt:")); Serial.println((char)Serial1.read()); }
  n++;
  delay(500);
}`;

/** An Uno with an SSD1331 colour OLED and an Arducam Mini 2MP Plus, wired by "Connect it for me" so the checks say nothing (R209). */
function unoSpi(): { design: Design; board: string } {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const screen = b.add("ssd1331-oled-96x64");
  const camera = b.add("arducam-mini-2mp-plus");
  let design = b.design;
  for (const id of [screen, camera]) {
    const r = planWithParts(design, id);
    if (!r.ok || !r.complete) throw new Error("the SPI parts did not wire");
    design = r.design;
  }
  expect(runChecks(design).filter((w) => w.severity === "problem")).toEqual([]);
  return { design, board: uno };
}

describe.skipIf(!process.env.VIZIO_LAB_IT)("Vizio Lab: the Uno/Nano image", () => {
  beforeAll(async () => {
    lab = await startLab(IMAGE, "avr");
  }, 60_000);

  afterAll(() => lab?.stop());

  it("vizio run builds a blink and runs it: the relay on D7 toggles at 1 Hz, at real time, with Serial both ways", async () => {
    const d = unoRelay();
    const c = await lab.session(d, "arduino-uno-r3");
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "maker", host: "uno", setupFile: "sketch/sketch.ino", uarts: [] });
    await c.waitText(/maker@uno:~\/sketch \$ /);
    expect(c.text()).toContain("avr8js");
    // The pin setup code and the console's sketch build as they are.
    // (Each check prints a sum, so the echo of the typed line can't match it.)
    await run(c, "vizio build && echo BUILD-$((40+2))", /BUILD-42/, 120_000);
    await run(c, "vizio build console && echo CONSOLE-$((40+2))", /CONSOLE-42/, 120_000);
    await run(c, heredoc("sketch.ino", BLINK), /\$ $/);

    const relayId = d.parts.find((p) => p.type === "relay-module-5v-1ch")!.id;
    const flips = () => {
      const out: { at: number; on: boolean }[] = [];
      c.out.forEach((m, i) => {
        if (m.type !== "visuals") return;
        const v = m.entries.find(([id]) => id === relayId)?.[1];
        if (v?.kind === "relay" && out.at(-1)?.on !== v.on) out.push({ at: c.at[i], on: v.on });
      });
      return out;
    };
    const out = await run(c, "vizio run", /blink up/, 120_000);
    expect(out).toMatch(/running sketch\.ino\.hex on the Uno \(\d+ bytes of flash\)/);
    const from = flips().length;
    const speed = Number((await c.waitText(/runs at [\d.]+× real time/, 10_000)).match(/([\d.]+)×/)![1]);
    expect(speed).toBeGreaterThanOrEqual(0.9);
    await new Promise((r) => setTimeout(r, 4000));
    const seen = flips().slice(from);
    const gaps = seen.slice(1).map((f, i) => f.at - seen[i].at);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(gaps.length, `flips at ${seen.map((f) => f.at).join(",")}`).toBeGreaterThanOrEqual(5);
    expect(mean).toBeGreaterThan(400);
    expect(mean).toBeLessThan(600);
    // A line typed goes to Serial with a newline; the sketch answers.
    c.ws.send(JSON.stringify({ type: "term.in", data: "hello uno\r" }));
    await c.waitText(/got hello uno/, 10_000);
    // Ctrl-C stops the sketch and gives the shell back.
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    await waitUntil(c, () => /\[vizio\] stopped[\s\S]*maker@uno:~\/sketch \$ $/.test(c.text()), 10_000, "the stop");
    await run(c, "vizio status", /no sketch runs/);
    // arduino-cli upload goes to the emulator too (platform.local.txt), without the monitor.
    await run(c, "arduino-cli upload -p /dev/ttyACM0 --fqbn arduino:avr:uno ~/sketch", /is running on the Uno/, 60_000);
    await run(c, "vizio status", /a sketch runs/);
    await run(c, "vizio stop", /stopped/);
    c.ws.close();
  }, 300_000);

  it("Mega 2560 (R177): a real sketch runs on the ATmega2560: the relay on D42, Serial1 with the HC-05, A8, I²C on D20/D21, an interrupt, six timers", async () => {
    const d = megaBench();
    const c = await lab.session(d, "arduino-mega-2560-r3");
    // The container's home is the last board's too: the Mega's pin setup code lands beside the Uno case's sketch.
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "maker", host: "mega", setupFile: expect.stringMatching(/^sketch\/sketch\.ino(\.new)?$/), uarts: [] });
    await c.waitText(/maker@mega:~\/sketch \$ /);
    expect(c.text()).toContain("an ATmega2560 emulator");
    // The pin setup code and the console's sketch build for the Mega as they are.
    await run(c, "if [ -f sketch.ino.new ]; then mv sketch.ino.new sketch.ino; fi; grep -c Serial1 sketch.ino; vizio build && echo BUILD-$((40+2))", /BUILD-42/, 180_000);
    await run(c, "vizio build console && echo CONSOLE-$((40+2))", /CONSOLE-42/, 180_000);
    await run(c, heredoc("sketch.ino", MEGA), /\$ $/);
    const id = (t: string) => d.parts.find((p) => p.type === t)!.id;
    const visuals = (partId: string) =>
      c.out.flatMap((m, i) => {
        if (m.type !== "visuals") return [];
        const v = m.entries.find(([x]) => x === partId)?.[1];
        return v ? [{ at: c.at[i], v: v as Record<string, unknown> }] : [];
      });
    c.ws.send(JSON.stringify({ type: "scene", partId: id("hc05-bluetooth"), id: "paired", value: true }));
    const out = await run(c, "vizio run", /mega up/, 180_000);
    expect(out).toMatch(/running sketch\.ino\.hex on the Mega 2560 \(\d+ bytes of flash\)/);
    const speed = Number((await c.waitText(/runs at [\d.]+× real time/, 10_000)).match(/([\d.]+)×/)![1]);
    expect(speed).toBeGreaterThanOrEqual(0.9);
    // Light surface: A8 reads 0; the IMU answers WHO_AM_I; the sonar's 42 cm; EEPROM cell 4000 holds.
    const line = await c.waitText(/n=\d+ a8=0 ee=5A echo=(\d+) imu=0\/68 edges=0/, 10_000);
    const us = Number(line.match(/echo=(\d+)/)![1]);
    expect(Math.abs(us - 42 * 58), `echo ${us} µs`).toBeLessThanOrEqual(3 * 58);
    // A dark surface: AO goes to 5 V (1023) and DO's edge is INT5.
    c.ws.send(JSON.stringify({ type: "scene", partId: id("tcrt5000"), id: "dark", value: true }));
    await c.waitText(/a8=1023 [^\r\n]*edges=1/, 10_000);
    // Serial1 both ways: the sketch's lines reach the phone, the phone's message comes back on Serial.
    await waitUntil(c, () => visuals(id("hc05-bluetooth")).some((x) => /^hi \d+$/.test(String(x.v.toPhone))), 10_000, "Serial1's line at the phone");
    c.ws.send(JSON.stringify({ type: "scene", partId: id("hc05-bluetooth"), id: "message", value: "yo" }));
    // println's CR LF reaches the terminal as CR CR LF: the tty adds a CR of its own.
    await c.waitText(/bt:y\r+\n[\s\S]*bt:o\r+\n/, 10_000);
    // The relay on D42 (PL7) toggles once a pass.
    const relay = visuals(id("relay-module-5v-1ch")).map((x) => x.v.on);
    expect(relay.filter((v, i) => i > 0 && v !== relay[i - 1]).length).toBeGreaterThanOrEqual(3);
    // Every timer's PWM shows on the board's pins: Timer0–Timer4 by analogWrite, Timer5 by Servo.
    const pins = visuals(id("arduino-mega-2560-r3")).at(-1)!.v.pins as Record<string, { kind: string; duty?: number; hz?: number }>;
    for (const [pin, duty, hz] of [["d4", 200 / 256, 976], ["d11", 32 / 255, 490], ["d10", 96 / 255, 490], ["d5", 128 / 255, 490], ["d6", 64 / 255, 490], ["d9", 0.0736, 50]] as const) {
      expect(pins[pin], pin).toMatchObject({ kind: "pwm" });
      expect(Math.abs(pins[pin].duty! - duty), `${pin} duty ${pins[pin].duty}`).toBeLessThan(0.02);
      expect(Math.abs(pins[pin].hz! - hz) / hz, `${pin} hz ${pins[pin].hz}`).toBeLessThan(0.05);
    }
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    await waitUntil(c, () => /\[vizio\] stopped[\s\S]*maker@mega:~\/sketch \$ $/.test(c.text()), 10_000, "the stop");
    await run(c, "arduino-cli upload -p /dev/ttyACM0 --fqbn arduino:avr:mega ~/sketch", /is running on the Mega 2560/, 60_000);
    await run(c, "vizio stop", /stopped/);
    c.ws.close();
  }, 480_000);

  it("hardware SPI (R209): the starter program drives an SSD1331 and an Arducam through SPI.h, on the Uno's SCK/MOSI", async () => {
    const { design, board } = unoSpi();
    const program = starterProgram(design, board, "en")!;
    expect(program.left).toEqual([]);
    const c = await lab.session(design, "arduino-uno-r3");
    await c.waitFor("ready", 30_000);
    await c.waitText(/maker@uno:~\/sketch \$ /);
    await run(c, "stty -echo\r" + heredoc("sketch.ino", program.code) + "\recho wrote-$((40+2))", /wrote-42/, 30_000);
    const screenId = design.parts.find((p) => p.type === "ssd1331-oled-96x64")!.id;
    const versions = () =>
      c.out.flatMap((m) => {
        if (m.type !== "visuals") return [];
        const v = m.entries.find(([x]) => x === screenId)?.[1] as { kind: string; version?: number } | undefined;
        return v?.kind === "screen" ? [v.version ?? 0] : [];
      });
    await run(c, "vizio run", /Untitled robot: starter program/, 240_000);
    // The camera's ArduChip answers over SPI (the test register echoes, the JPEG burst clocks back) and the sensor over I²C.
    await c.waitText(/Arducam Mini 2MP Plus \(OV2640\): picture taken, \d+ bytes, a JPEG/, 60_000);
    // The screen's frame memory moved: the start-up, the fill and the text all went through SPDR.
    await waitUntil(c, () => Math.max(0, ...versions()) > 0, 30_000, "the screen's picture to change");
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    await waitUntil(c, () => /\[vizio\] stopped/.test(c.text()), 10_000, "the stop");
    c.ws.close();
  }, 480_000);
});
