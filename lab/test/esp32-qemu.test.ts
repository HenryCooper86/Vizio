// @vitest-environment node
// The ESP32 firmware image end to end (`npm run lab:test:esp32-qemu` builds it
// as vizio-lab-esp32-qemu:test): `vizio firmware build` compiles a serial-print
// sketch with Espressif's arduino-esp32 core, `vizio firmware run` boots it in
// Espressif's QEMU with UART0 on the terminal, typed keys reach the sketch,
// and Ctrl-C quits QEMU back to the prompt. The native core (`vizio build`)
// is still there. Skipped unless VIZIO_LAB_IT is set.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { esp32Imu } from "../src/fixtures";
import { heredoc, run, startLab, waitUntil, type Lab } from "./harness";

const IMAGE = process.env.VIZIO_LAB_IMAGE || "vizio-lab-esp32-qemu:test";
let lab: Lab;

// Real firmware: the chip model comes from QEMU's eFuses, and each key typed
// on the terminal arrives in Serial as it is (QEMU puts the terminal in raw mode).
const HELLO = `void setup() { Serial.begin(115200); }
void loop() {
  Serial.printf("hello from %s at %lu ms\\n", ESP.getChipModel(), millis());
  while (Serial.available()) {
    int c = Serial.read();
    if (c > 32 && c < 127) Serial.printf("got %c\\n", c);
  }
  delay(500);
}`;

const PROMPT = /maker@esp32:~\/sketch \$ $/;

describe.skipIf(!process.env.VIZIO_LAB_IT)("Vizio Lab: the ESP32 firmware (QEMU) image", () => {
  beforeAll(async () => {
    lab = await startLab(IMAGE, "esp32");
  }, 60_000);

  afterAll(() => lab?.stop());

  it("builds real firmware and boots it in QEMU on the terminal; Ctrl-C returns the prompt; the S3 builds and boots", async () => {
    const c = await lab.session(esp32Imu(), "esp32-devkitc");
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "maker", host: "esp32", setupFile: "sketch/sketch.ino" });
    await c.waitText(/maker@esp32:~\/sketch \$ /);
    const motd = c.text();
    expect(motd).toContain("vizio firmware build compiles the sketch with Espressif's arduino-esp32 core");
    expect(motd).toContain("serial only: the diagram's parts are not driven");
    await run(c, "vizio help", /vizio firmware run \[SKETCH\][\s\S]*\$ $/);

    // The native core is still the image's `vizio build`.
    await run(c, "vizio build && echo BUILD-$((40+2))", /BUILD-42/, 120_000);

    // Real firmware: build, then boot. (Each check prints a sum, so the echo of the typed line can't match it.)
    await run(c, "mkdir -p ~/fw", /\$ $/);
    await run(c, heredoc("~/fw/fw.ino", HELLO), /\$ $/);
    await run(c, "vizio firmware build ~/fw && ls ~/fw/firmware/fw.ino.merged.bin && echo FW-$((40+2))", /fw\.ino\.merged\.bin[\s\S]*FW-42/, 180_000);
    const t0 = Date.now();
    await run(c, "vizio firmware run ~/fw", /hello from ESP32-D0WD/, 30_000);
    const bootMs = Date.now() - t0;
    expect(c.text()).toMatch(/ets Jul 29 2019/); // the ESP32's ROM bootloader
    c.ws.send(JSON.stringify({ type: "term.in", data: "v" }));
    await c.waitText(/got v/, 10_000);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    await waitUntil(c, () => PROMPT.test(c.text()), 10_000, "the shell after Ctrl-C");
    expect(c.text()).toMatch(/terminating on signal 2/);
    // The terminal is a terminal again: a typed command echoes and runs.
    await run(c, "echo BACK-$((40+2))", /BACK-42/);

    // The ESP32-S3 (experimental under QEMU): built for it in the same folder, and booted.
    await run(c, "VIZIO_BOARD=esp32-s3-devkitc-1 vizio firmware build ~/fw && echo S3-$((40+2))", /experimental[\s\S]*S3-42/, 180_000);
    await run(c, "VIZIO_BOARD=esp32-s3-devkitc-1 vizio firmware run ~/fw", /hello from ESP32-S3/, 30_000);
    c.ws.send(JSON.stringify({ type: "term.in", data: "\x03" }));
    await waitUntil(c, () => PROMPT.test(c.text()), 10_000, "the shell after the S3 run");
    c.ws.close();
    console.log(`firmware boot to the first line: ${bootMs} ms`);
  }, 600_000);
});
