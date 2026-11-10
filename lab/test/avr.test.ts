// @vitest-environment node
// The Uno/Nano image end to end (`npm run lab:test:avr` builds it as
// vizio-lab-avr:test): arduino-cli builds a blink the test writes over
// ~/sketch/sketch.ino, `vizio run` runs it on avr8js, and the companion's
// visuals follow the pin while Serial reaches the terminal. Skipped unless
// VIZIO_LAB_IT is set.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unoRelay } from "../src/fixtures";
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
});
