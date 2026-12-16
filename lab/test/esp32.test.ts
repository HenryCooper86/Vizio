// @vitest-environment node
// The ESP32 image end to end (`npm run lab:test:esp32` builds it as
// vizio-lab-esp32:test): arduino-cli builds sketches the test writes with the
// native core (gcc, no ESP32 firmware), `vizio run` runs the Linux program on
// the terminal, and the companion's visuals follow the pins. Skipped unless
// VIZIO_LAB_IT is set.

import { appendFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXAMPLES } from "../../src/examples";
import { boardLanguage } from "../../src/export/pinSetupModel";
import { starterProgram } from "../../src/program/starterProgram";
import { getPart } from "../../src/parts/catalog";
import { wiringOf } from "../../src/wiring/pairs";
import { c3Bench, esp32Bench, esp32Sonar } from "../src/fixtures";
import { heredoc, run, startLab, waitUntil, type Lab } from "./harness";

const IMAGE = process.env.VIZIO_LAB_IMAGE || "vizio-lab-esp32:test";
let lab: Lab;

// The built-in LED is GPIO2 on the DevKitC; the design wires a relay there.
const BLINK = `void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.println("blink up");
}
void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
  if (Serial.available()) {
    String s = Serial.readStringUntil('\\n');
    Serial.print("got ");
    Serial.println(s);
  }
}`;

const SCAN = `#include <Wire.h>
void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  for (byte a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      Serial.print("found 0x");
      Serial.println(a, HEX);
    }
  }
  Serial.println("scan done");
  Serial.flush();
  exit(0);
}
void loop() {}`;

const WIFI = `#include <WiFi.h>
void setup() {
  Serial.begin(115200);
  WiFi.begin("vizio-lab", "not-a-real-network");
  delay(300);
  Serial.print("status ");
  Serial.println((int)WiFi.status());
  Serial.println(WiFi.status() == WL_NO_SHIELD ? "no shield" : "has a radio?");
  Serial.flush();
  exit(0);
}
void loop() {}`;

// The C3: its own pins (Wire on GPIO8/9, A0 on GPIO0), one core at 160 MHz, an LED on GPIO3.
const C3 = `#include <Wire.h>
void setup() {
  Serial.begin(115200);
  pinMode(3, OUTPUT);
  Wire.begin();
  for (byte a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      Serial.print("found 0x");
      Serial.println(a, HEX);
    }
  }
  Serial.printf("chip %s cores %d mhz %d\\n", ESP.getChipModel(), (int)ESP.getChipCores(), (int)ESP.getCpuFreqMHz());
  Serial.printf("sda %d scl %d a0 %d led %d\\n", SDA, SCL, A0, LED_BUILTIN);
  Serial.println("c3 up");
}
void loop() {
  digitalWrite(3, HIGH);
  delay(500);
  digitalWrite(3, LOW);
  delay(500);
}`;

const RMT = `#include <driver/rmt.h>
void setup() {}
void loop() {}`;

// A sonar read by polling digitalRead(), not pulseIn(): the echo window the
// bridge reports (gpio.write's `echo.gpio`) is what the loops see.
const SONAR_POLL = `void setup() {
  Serial.begin(115200);
  pinMode(5, OUTPUT);
  pinMode(18, INPUT);
  digitalWrite(5, LOW);
  delayMicroseconds(2);
  digitalWrite(5, HIGH);
  delayMicroseconds(10);
  digitalWrite(5, LOW);
  unsigned long guard = micros();
  while (digitalRead(18) == LOW && micros() - guard < 50000UL) {}
  unsigned long t0 = micros();
  while (digitalRead(18) == HIGH && micros() - t0 < 50000UL) {}
  Serial.print("polled ");
  Serial.println((long)(micros() - t0));
  Serial.flush();
  exit(0);
}
void loop() {}`;

describe.skipIf(!process.env.VIZIO_LAB_IT)("Vizio Lab: the ESP32 image", () => {
  beforeAll(async () => {
    lab = await startLab(IMAGE, "esp32");
  }, 60_000);

  afterAll(() => lab?.stop());

  it("builds and runs sketches: a blink toggles the relay on GPIO2, Wire finds the OLED, WiFi has no radio, driver/rmt.h is not emulated, the S3 builds", async () => {
    const d = esp32Bench();
    const c = await lab.session(d, "esp32-devkitc");
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "maker", host: "esp32", setupFile: "sketch/sketch.ino", uarts: [] });
    await c.waitText(/maker@esp32:~\/sketch \$ /);
    expect(c.text()).toContain("not real ESP32 firmware");
    // The pin setup code and the console's sketch build as they are.
    // (Each check prints a sum, so the echo of the typed line can't match it.)
    await run(c, "vizio build && echo BUILD-$((40+2))", /BUILD-42/, 120_000);
    await run(c, "vizio build console && echo CONSOLE-$((40+2))", /CONSOLE-42/, 120_000);

    // A blink: the relay follows GPIO2 at 1 Hz; Serial goes both ways; Ctrl-C stops it.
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
    await run(c, "vizio run", /blink up/, 120_000);
    const from = flips().length;
    await new Promise((r) => setTimeout(r, 4500));
    const seen = flips().slice(from);
    const gaps = seen.slice(1).map((f, i) => f.at - seen[i].at);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(gaps.length, `flips at ${seen.map((f) => f.at).join(",")}`).toBeGreaterThanOrEqual(4);
    expect(mean).toBeGreaterThan(400);
    expect(mean).toBeLessThan(600);
    c.ws.send(JSON.stringify({ type: "term.in", data: "hello esp\r" }));
    await c.waitText(/got hello esp/, 10_000);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    await waitUntil(c, () => /maker@esp32:~\/sketch \$ $/.test(c.text()), 10_000, "the shell after Ctrl-C");

    // Wire: a scan finds the design's SSD1306 at 0x3C.
    await run(c, "mkdir -p ~/scan", /\$ $/);
    await run(c, heredoc("~/scan/scan.ino", SCAN), /\$ $/);
    await run(c, "timeout -s INT 10 vizio run ~/scan", /scan done/, 120_000);
    await waitUntil(c, () => /maker@esp32:~\/sketch \$ $/.test(c.text()), 15_000, "the shell after the scan");
    expect(c.text()).toContain("found 0x3C");

    // WiFi compiles and reports no radio.
    await run(c, "mkdir -p ~/wifi", /\$ $/);
    await run(c, heredoc("~/wifi/wifi.ino", WIFI), /\$ $/);
    await run(c, "timeout -s INT 10 vizio run ~/wifi", /no shield/, 120_000);
    await waitUntil(c, () => /maker@esp32:~\/sketch \$ $/.test(c.text()), 15_000, "the shell after the wifi sketch");

    // A driver header the lab doesn't emulate stops the build and says so.
    await run(c, "mkdir -p ~/rmt", /\$ $/);
    await run(c, heredoc("~/rmt/rmt.ino", RMT), /\$ $/);
    await run(c, "vizio build ~/rmt || echo BUILD-FAILED-$((40+2))", /BUILD-FAILED-42/, 120_000);
    expect(c.text()).toMatch(/not emulated by Vizio Lab/);

    // The ESP32-S3 core builds the blink too.
    await run(c, "arduino-cli compile --fqbn vizio:esp32:s3devkitc1 --output-dir ~/s3out ~/sketch > /dev/null && ls ~/s3out && echo S3-$((40+2))", /sketch\.ino\.elf[\s\S]*S3-42/, 120_000);

    // Real firmware under QEMU is the other image's, and the command says which.
    await run(c, "vizio firmware run || echo NOFW-$((40+2))", /ghcr\.io\/henrycooper86\/vizio-lab-esp32-qemu[\s\S]*NOFW-42/);
    await run(c, "vizio help | grep -c 'vizio firmware'; echo HELP-$((40+2))", /[\r\n]0\r?\n[\s\S]*HELP-42/);
    c.ws.close();
  }, 480_000);

  it("ESP32-C3-DevKitM-1 (R177): a sketch blinks the LED on GPIO3, Wire finds the OLED on GPIO8/9, the chip is a one-core ESP32-C3 with no Serial2", async () => {
    const d = c3Bench();
    const c = await lab.session(d, "esp32-c3-devkitm-1");
    // The container's home is the last board's too: the C3's pin setup code lands beside the DevKitC case's sketch.
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "maker", host: "esp32-c3", setupFile: expect.stringMatching(/^sketch\/sketch\.ino(\.new)?$/), uarts: [] });
    await c.waitText(/maker@esp32-c3:~\/sketch \$ /);
    expect(c.text()).toContain("an ESP32-C3-DevKitM-1 for the design");
    await run(c, "if [ -f sketch.ino.new ]; then mv sketch.ino.new sketch.ino; fi; vizio build && echo BUILD-$((40+2))", /BUILD-42/, 120_000);
    await run(c, "vizio build console && echo CONSOLE-$((40+2))", /CONSOLE-42/, 120_000);
    await run(c, heredoc("sketch.ino", C3), /\$ $/);
    const ledId = d.parts.find((p) => p.type === "led-5mm")!.id;
    const flips = () => {
      const out: { at: number; on: boolean }[] = [];
      c.out.forEach((m, i) => {
        if (m.type !== "visuals") return;
        const v = m.entries.find(([id]) => id === ledId)?.[1] as { kind: string; brightness?: number } | undefined;
        if (v?.kind !== "led") return;
        const on = Number(v.brightness) > 0;
        if (out.at(-1)?.on !== on) out.push({ at: c.at[i], on });
      });
      return out;
    };
    const out = await run(c, "vizio run", /c3 up/, 120_000);
    expect(out).toMatch(/found 0x3C/);
    expect(out).toMatch(/chip ESP32-C3 cores 1 mhz 160/);
    expect(out).toMatch(/sda 8 scl 9 a0 0 led 8/);
    const from = flips().length;
    await new Promise((r) => setTimeout(r, 4500));
    const seen = flips().slice(from);
    const gaps = seen.slice(1).map((f, i) => f.at - seen[i].at);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(gaps.length, `flips at ${seen.map((f) => f.at).join(",")}`).toBeGreaterThanOrEqual(4);
    expect(mean).toBeGreaterThan(400);
    expect(mean).toBeLessThan(600);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    await waitUntil(c, () => /maker@esp32-c3:~\/sketch \$ $/.test(c.text()), 10_000, "the shell after Ctrl-C");
    // No Serial2 or Wire1 on this chip, as in arduino-esp32: a sketch naming one doesn't build.
    await run(c, "mkdir -p ~/s2", /\$ $/);
    await run(c, heredoc("~/s2/s2.ino", "void setup() { Serial2.begin(9600); }\nvoid loop() {}"), /\$ $/);
    await run(c, "vizio build ~/s2 || echo NO-SERIAL2-$((40+2))", /NO-SERIAL2-42/, 120_000);
    expect(c.text()).toMatch(/Serial2. was not declared/);
    // Real firmware under QEMU is not offered for the C3.
    await run(c, "vizio firmware run || echo NOFW-$((40+2))", /not offered for the ESP32-C3-DevKitM-1[\s\S]*NOFW-42/);
    c.ws.close();
  }, 480_000);

  it("a sketch that polls the Echo pin measures the sonar's pulse", async () => {
    const c = await lab.session(esp32Sonar(), "esp32-devkitc");
    await c.waitFor("ready", 30_000);
    await c.waitText(/maker@esp32:~\/sketch \$ /);
    await run(c, "mkdir -p ~/poll", /\$ $/);
    await run(c, heredoc("~/poll/poll.ino", SONAR_POLL), /\$ $/);
    await run(c, "timeout -s INT 20 vizio run ~/poll", /polled \d+/, 120_000);
    const us = Number(c.text().match(/polled (\d+)/)![1]);
    expect(Math.abs(us - 42 * 58)).toBeLessThan(800); // the model's 42 cm, give or take scheduling
    c.ws.close();
  }, 240_000);

  it("hardware SPI (R209): the smart helmet's starter program draws on its SSD1331 and reads the Arducam through SPI.begin(15, 17, 16)", async () => {
    // The ESP32-S3 helmet: screen on GPIO15 SCK / GPIO16 MOSI (CS 4, DC 5, RST 6), camera on the same two, MISO 17, CS 7.
    const d = EXAMPLES.find((e) => e.id === "s3-smart-helmet")!.build("en");
    const board = d.parts.find((p) => boardLanguage(p.type))!.id;
    const program = starterProgram(d, board, "en")!;
    expect(program.code).toContain("SPI.begin(COLOUR_HUD_SCK, REAR_CAMERA_MISO, COLOUR_HUD_MOSI)");
    const screen = d.parts.find((p) => p.type === "ssd1331-oled-96x64")!.id;
    const c = await lab.session(d, "esp32-s3-devkitc-1");
    await c.waitFor("ready", 30_000);
    await c.waitText(/maker@esp32-s3:~\/sketch \$ /);
    await run(c, heredoc("sketch.ino", program.code), /\$ $/);
    await run(c, "vizio run", /Rear camera: picture taken, \d+ bytes, a JPEG/, 240_000);
    expect(c.text().slice(c.text().lastIndexOf("vizio run"))).not.toMatch(/SPI is not emulated|Rear camera: no answer|SPI\.begin\(\) was not called/);
    const versions = c.out.flatMap((m) => (m.type === "visuals" ? [m.entries.find(([id]) => id === screen)?.[1] as { kind: string; version?: number } | undefined] : []));
    const best = Math.max(0, ...versions.map((v) => (v?.kind === "screen" ? Number(v.version) : 0)));
    expect(best, "the screen's picture changed").toBeGreaterThan(0);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    c.ws.close();
  }, 400_000);

  it("SPI.transfer() a byte at a time fills a 240x320 ILI9341 in seconds (R210): bytes no device can answer go as writes", async () => {
    // The ILI9341's wiring guide on the ESP32-S3; its starter program fills the screen with SPI.transfer(), 153,600 calls.
    const w = wiringOf(getPart("ili9341-tft-touch")!, getPart("esp32-s3-devkitc-1")!)!;
    const d = w.plan.design;
    const code = starterProgram(d, w.boardId, "en")!.code.replace(
      "  screen_fill(0x0010);\n",
      '  unsigned long filling = millis();\n  screen_fill(0x0010);\n  Serial.printf("filled in %lu ms\\n", millis() - filling);\n',
    );
    expect(code).toContain("filled in");
    const screen = w.partId;
    const c = await lab.session(d, "esp32-s3-devkitc-1");
    await c.waitFor("ready", 30_000);
    await c.waitText(/maker@esp32-s3:~\/sketch \$ /);
    await run(c, heredoc("sketch.ino", code), /\$ $/);
    await run(c, "vizio run", /filled in \d+ ms/, 300_000);
    const ms = Number(/filled in (\d+) ms/.exec(c.text())![1]);
    if (process.env.VIZIO_LAB_TIMES) appendFileSync(process.env.VIZIO_LAB_TIMES, `ILI9341 fill: ${ms} ms\n`);
    // The 1.0.8 image took about 1.1 s on an Apple M-series Mac, one bridge round trip a byte; with R210 about 20 ms.
    expect(ms).toBeLessThan(500);
    // The fill can end before the companion's next visuals message: wait for it.
    const best = () =>
      Math.max(
        0,
        ...c.out.flatMap((m) => {
          if (m.type !== "visuals") return [];
          const v = m.entries.find(([id]) => id === screen)?.[1] as { kind: string; version?: number } | undefined;
          return v?.kind === "screen" ? [Number(v.version)] : [];
        }),
      );
    await waitUntil(c, () => best() > 0, 10_000, "the screen's picture to change");
    // Every pixel under the two lines of text (rows 48 to 319) is the fill's dark blue: no byte was lost or misread.
    const last = c.out.flatMap((m) => (m.type === "visuals" ? [m.entries.find(([id]) => id === screen)?.[1] as { kind: string; pixels?: Record<string, number> } | undefined] : [])).filter((v) => v?.kind === "screen").at(-1)!;
    const wrong = Array.from({ length: 240 * 272 }, (_, i) => 240 * 48 + i).filter((i) => last.pixels![String(i)] !== 0x0010);
    expect(wrong.length, "pixels not the fill colour below the text").toBe(0);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    c.ws.close();
  }, 400_000);
});
