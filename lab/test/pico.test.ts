// @vitest-environment node
// The Pico 2 image end to end (`npm run lab:test:pico` builds it as
// vizio-lab-pico:test): a session runs main.py in real MicroPython (the unix
// port) with Vizio's machine module over the bridge's TCP listener, and the
// companion's visuals follow the pins. Skipped unless VIZIO_LAB_IT is set.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builder } from "../../src/checks/testing";
import { runChecks } from "../../src/checks";
import { planWithParts } from "../../src/connect/withParts";
import { pi5Lidar } from "../../src/examples/pi5Lidar";
import { starterProgram } from "../../src/program/starterProgram";
import { picoBench, picoWBench } from "../src/fixtures";
import { heredoc, run, startLab, waitUntil, type Lab } from "./harness";

const IMAGE = process.env.VIZIO_LAB_IMAGE || "vizio-lab-pico:test";
let lab: Lab;

const MAIN = `from machine import Pin, I2C, time_pulse_us
import time
relay = Pin(15, Pin.OUT, value=1)
for i in range(6):
    relay.toggle()
    time.sleep_ms(300)
relay.value(1)
print("i2c", I2C(0).scan())
trig = Pin(16, Pin.OUT, value=0)
echo = Pin(17, Pin.IN)
trig.value(1)
time.sleep_us(10)
trig.value(0)
print("echo_us", time_pulse_us(echo, 1, 30000))
print("main done")`;

describe.skipIf(!process.env.VIZIO_LAB_IT)("Vizio Lab: the Pico 2 image", () => {
  beforeAll(async () => {
    lab = await startLab(IMAGE, "pico");
  }, 60_000);

  afterAll(() => lab?.stop());

  it("a Pi 5 design is the wrong family, naming the Linux image", async () => {
    const c = await lab.session(pi5Lidar(), "raspberry-pi-5");
    expect(await c.waitFor("error")).toEqual({ type: "error", code: "wrong-family", message: "ghcr.io/henrycooper86/vizio-lab" });
    c.ws.close();
  });

  it("main.py toggles GP15 (the relay follows), I2C(0) finds the MPU-6050, time_pulse_us times the sonar's echo", async () => {
    const d = picoBench();
    const c = await lab.session(d, "pi-pico-2");
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "maker", host: "pico2", setupFile: "pico/main.py", uarts: [] });
    await c.waitText(/maker@pico2:~\/pico \$ /);
    expect(c.text()).toContain("real MicroPython");
    await run(c, "ls; vizio build", /vizio build: 2 files OK/);
    expect(c.text()).toMatch(/console\.py\s+main\.py/);
    await run(c, heredoc("main.py", MAIN), /\$ $/);
    const relayId = d.parts.find((p) => p.type === "relay-module-5v-1ch")!.id;
    const states = () =>
      c.out
        .filter((m) => m.type === "visuals")
        .map((m) => (m as { entries: [string, { kind: string; on?: boolean }][] }).entries.find(([id]) => id === relayId)?.[1].on)
        .filter((x): x is boolean => x !== undefined);
    const before = states().length;
    const out = await run(c, "vizio run", /main done[\s\S]*>>> $/, 30_000);
    // Six toggles 300 ms apart, seen by the companion (visuals at most every 100 ms).
    const seen = states().slice(before);
    const flips = seen.filter((v, i) => i > 0 && v !== seen[i - 1]).length;
    expect(flips, `relay states ${seen.join(",")}`).toBeGreaterThanOrEqual(5);
    expect(out).toMatch(/i2c \[104\]/);
    const us = Number(out.match(/echo_us (-?\d+)/)![1]);
    expect(Math.abs(us - 42 * 58), `echo ${us} µs`).toBeLessThanOrEqual(2 * 58);
    // The REPL is the board's: a line runs against the same pins.
    await run(c, "print(Pin(15).value())", /\n\r?1\r\n>>> $/);
    // machine.UART reaches the HC-05 on GP0/GP1: vizio.bluetooth sends a line to "the phone".
    const hc = d.parts.find((p) => p.type === "hc05-bluetooth")!.id;
    c.ws.send(JSON.stringify({ type: "scene", partId: hc, id: "paired", value: true }));
    await run(c, "import vizio; vizio.bluetooth.send('hi phone')", />>> $/);
    await waitUntil(
      c,
      () =>
        c.out.some(
          (m) => m.type === "visuals" && m.entries.some(([id, v]) => id === hc && v.kind === "bluetooth" && v.toPhone === "hi phone"),
        ),
      5000,
      "the HC-05's line to the phone",
    );
    // Ctrl-D reboots (main.py again), a second one at once leaves for the shell.
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x04" }));
    await c.waitText(/MPY: soft reboot[\s\S]*main done[\s\S]*>>> $/, 30_000);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x04" }));
    await waitUntil(c, () => /maker@pico2:~\/pico \$ $/.test(c.text()), 10_000, "the shell prompt");
    c.ws.close();
  }, 120_000);

  it("Pico W (R177): Pin(\"LED\") is the wireless chip's LED, GP25 is no pin, the clock is the RP2040's, and there is no network module", async () => {
    const d = picoWBench();
    const c = await lab.session(d, "pi-pico-w");
    // The container's home is the last board's too: the Pico W's pin setup code lands beside the Pico 2 case's main.py.
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "maker", host: "picow", setupFile: expect.stringMatching(/^pico\/main\.py(\.new)?$/), uarts: [] });
    await c.waitText(/maker@picow:~\/pico \$ /);
    expect(c.text()).toContain("a Raspberry Pi Pico W for the design");
    expect(c.text()).toContain("No Wi-Fi or Bluetooth");
    await run(c, "if [ -f main.py.new ]; then mv main.py.new main.py; fi; vizio build", /vizio build: 2 files OK/);
    const boardId = d.parts.find((p) => p.type === "pi-pico-w")!.id;
    const ledId = d.parts.find((p) => p.type === "led-5mm")!.id;
    const lastVisual = (id: string) => {
      for (let i = c.out.length - 1; i >= 0; i--) {
        const m = c.out[i];
        if (m.type !== "visuals") continue;
        const v = m.entries.find(([x]) => x === id)?.[1];
        if (v) return v as Record<string, unknown>;
      }
      return null;
    };
    await run(c, "vizio repl", />>> $/, 30_000);
    await run(c, "from machine import Pin, I2C, freq", />>> $/);
    await run(c, 'led = Pin("LED", Pin.OUT); led.on(); print(led)', /Pin\(EXT_GPIO0, mode=OUT\)\r\n>>> $/);
    await waitUntil(c, () => (lastVisual(boardId)?.pins as Record<string, { level?: number }> | undefined)?.["wl-gpio0"]?.level === 1, 5000, "the on-board LED on");
    await run(c, "led.off(); print('off', led.value())", /off 0\r\n>>> $/);
    await waitUntil(c, () => (lastVisual(boardId)?.pins as Record<string, { level?: number }> | undefined)?.["wl-gpio0"]?.level === 0, 5000, "the on-board LED off");
    // GP25 is the wireless chip's, not a pin code can name; nor is the lab's own number for the LED.
    await run(c, "Pin(25, Pin.OUT)", /ValueError[^\r\n]*\r\n>>> $/);
    await run(c, "Pin(64, Pin.OUT)", /ValueError: invalid pin\r\n>>> $/);
    // The edge pins work as on a Pico 2: the LED on GP15 lights, I2C0 finds the MPU-6050.
    await run(c, "Pin(15, Pin.OUT).on(); print('i2c', I2C(0).scan(), freq())", /i2c \[104\] 125000000\r\n>>> $/);
    await waitUntil(c, () => Number(lastVisual(ledId)?.brightness) > 0, 5000, "the LED on GP15");
    await run(c, "import network", /ImportError[^\r\n]*\r\n>>> $/);
    c.ws.close();
  }, 120_000);

  it("vizio run console runs ~/pico/console.py, the console's program: its first output line comes from the wired parts", async () => {
    const c = await lab.session(picoBench(), "pi-pico-2");
    await c.waitFor("ready", 30_000);
    await c.waitText(/maker@pico2:~\/pico \$ /);
    expect(c.text()).toContain("console.py is the console's program (vizio run console)");
    const out = await run(c, "vizio run console", /\r\n(distance_cm|accel|button|line|lidar|1)[^\r\n]*\r\n/, 30_000);
    expect(out).toMatch(/distance_cm|accel|button|line|lidar|\b1\b/);
    c.ws.close();
  }, 90_000);

  it("machine.SPI (R209): the starter program draws on the SSD1331 on SPI(0) and takes a picture with the Arducam", async () => {
    // A Pico 2 with the colour screen and the camera, each wired by "Connect it for me" (SPI(0)'s GP18/GP19 shared, GP16 MISO).
    const b = builder();
    const pico = b.add("pi-pico-2");
    const screen = b.add("ssd1331-oled-96x64");
    const camera = b.add("arducam-mini-2mp-plus");
    let d = b.design;
    for (const id of [screen, camera]) {
      const r = planWithParts(d, id, { board: pico });
      if (!r.ok || !r.complete) throw new Error(`could not wire ${id}`);
      d = r.design;
    }
    expect(runChecks(d, "en").filter((w) => w.severity === "problem")).toEqual([]);
    const code = starterProgram(d, pico, "en")!.code;
    expect(code).toContain("SSD1331_OLED_96X64_SCK = 18");
    expect(code).toContain("SSD1331_OLED_96X64_MOSI = 19");
    const c = await lab.session(d, "pi-pico-2");
    await c.waitFor("ready", 30_000);
    await c.waitText(/maker@pico2:~\/pico \$ /);
    await run(c, heredoc("main.py", code), /\$ $/);
    const versions = () =>
      c.out
        .filter((m) => m.type === "visuals")
        .map((m) => (m as { entries: [string, { kind: string; version?: number }][] }).entries.find(([id]) => id === screen)?.[1])
        .filter((v): v is { kind: string; version: number } => !!v && v.kind === "screen" && typeof v.version === "number");
    c.ws.send(JSON.stringify({ type: "term.in", data: "vizio run\r" }));
    await waitUntil(c, () => versions().some((v) => v.version > 0), 60_000, "the screen's picture to change");
    await waitUntil(c, () => /picture taken, \d+ bytes, a JPEG/.test(c.text()), 60_000, "the camera's picture");
    expect(c.text().split("vizio run\r")[1] ?? c.text().split("$ vizio run")[1]).not.toMatch(/Traceback|no echo/);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    c.ws.close();
  }, 180_000);
});
