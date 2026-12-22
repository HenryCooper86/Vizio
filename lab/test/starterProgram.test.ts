// @vitest-environment node
// The starter programs (src/program/) for real: the Arduino ones compiled by
// the arduino-cli in the Uno/Nano/Mega and ESP32 images (both languages) and
// run there, the MicroPython, gpiozero and Hobot.GPIO ones run in theirs,
// each against the simulated parts of its design. Skipped
// unless VIZIO_LAB_IT is set, like the other image tests; it builds no image
// and wants all four (`npm run lab:test:<family>` builds each).

import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { builder } from "../../src/checks/testing";
import { deletePart, renamePart } from "../../src/design/commands";
import type { Design } from "../../src/design/types";
import { EXAMPLES } from "../../src/examples";
import { boardLanguage } from "../../src/export/pinSetupModel";
import type { Lang } from "../../src/i18n/lang";
import { starterProgram } from "../../src/program/starterProgram";
import { BENCHES, type Bench } from "../../src/program/testing";
import { esp32Imu, megaBench, picoBench, piSonar, unoBench } from "../src/fixtures";
import { LINGER_MS } from "../src/session";
import { heredoc, startLab, type Client, type Lab } from "./harness";

const IMAGE = { avr: "vizio-lab-avr:test", esp32: "vizio-lab-esp32:test", pico: "vizio-lab-pico:test", linux: "vizio-lab:test" };

// Parts whose library the Arduino images don't carry.
const NO_LIBRARY = ["ws2812b-strip", "vl53l0x"];
const without = (b: Bench, types: string[]): Bench => ({
  board: b.board,
  design: b.design.parts.filter((p) => types.includes(p.type)).reduce((d, p) => deletePart(d, p.id), b.design),
});
const code = (b: Bench, lang: Lang = "en") => starterProgram(b.design, b.board, lang)!.code;

/** Compile each sketch in one container, on at most four processors; returns what failed. */
function compile(image: string, sketches: [name: string, fqbn: string, code: string][]): string {
  const dir = mkdtempSync(join(tmpdir(), "vizio-starter-"));
  try {
    for (const [name, , src] of sketches) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, `${name}.ino`), src);
    }
    const script = sketches.map(([n, fqbn]) => `arduino-cli compile -b ${fqbn} /tmp/in/${n} >/tmp/out 2>&1 && echo "ok ${n}" || { echo "BAD ${n}"; grep error /tmp/out; }`).join("\n");
    return execFileSync("docker", ["run", "--rm", "--cpus", "4", "-v", `${dir}:/in:ro`, "--entrypoint", "bash", image, "-c", `cp -r /in /tmp/in\n${script}`], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Put the program in `file`, start it, and wait for its second round, or its end when nothing in it repeats; then Ctrl-C. Returns what it printed. */
async function play(c: Client, b: Bench, file: string, start: string, ms: number, done = /\n\r*\n[\s\S]*\n\r*\n/): Promise<string> {
  const type = (data: string) => c.ws.send(JSON.stringify({ type: "term.in", data }));
  type(`stty -echo\r${heredoc(file, code(b))}\recho wrote-$((40+2))\r`);
  await c.waitText(/wrote-42/, 30_000);
  const from = c.text().length;
  type(`${start}\r`);
  const until = Date.now() + ms;
  // Its first line, then a blank line after each round.
  const said = () => c.text().slice(from).split(/: starter program/)[1] ?? "";
  while (!done.test(said())) {
    if (Date.now() > until) throw new Error(`no second round:\n${c.text().slice(from)}`);
    if (/Traceback|rror:/.test(c.text().slice(from))) throw new Error(c.text().slice(from));
    await new Promise((r) => setTimeout(r, 100));
  }
  type("\x03");
  await new Promise((r) => setTimeout(r, 1000));
  return c.text().slice(from);
}

const DEAD = /no answer|reading failed|nothing received|no servo answered|no echo/;

// What is run: the example projects and the lab's own fixtures, which have
// their supplies and no problem (the companion checks a design itself, and
// leaves out a part with one), with what each should print.
const example = (id: string): Bench => {
  const design = EXAMPLES.find((e) => e.id === id)!.build("en");
  return { design, board: design.parts.find((p) => boardLanguage(p.type))!.id };
};
const fixture = (design: Design): Bench => ({ design, board: design.parts.find((p) => boardLanguage(p.type))!.id });
/** `done` is for a program with nothing to repeat: the last thing it says. */
type Run = [name: string, bench: () => Bench, wants: RegExp[], done?: RegExp];
const CM = /HC-SR04 ultrasonic sensor: (3[6-9]|4[0-5])\.\d cm/;
const RUNS: Record<keyof typeof IMAGE, { file: string; start: string; runs: Run[] }> = {
  avr: {
    file: "sketch.ino",
    start: "vizio run",
    runs: [
      ["uno-bluetooth-car", () => example("uno-bluetooth-car"), [/Left motor \(TB6612FNG motor driver A01\/A02\): forward[\s\S]*Right motor .*: back/, /HC-05 Bluetooth module: sent a line/]],
      ["uno-plant-monitor", () => example("uno-plant-monitor"), [/: \d+ of 1023/, /beep/]],
      ["nano-turntable", () => example("nano-turntable"), [/50 steps one way[\s\S]*50 steps back/]],
      ["unoBench", () => fixture(unoBench()), [CM, /MPU-6050 gyro and accelerometer: acceleration -?\d\.\d\d -?\d\.\d\d 1\.0\d g/, /TCRT5000 IR line sensor: \d+ of 1023/]],
      ["megaBench", () => fixture(megaBench()), [CM, /5 V relay module \(1 channel\): on/, /sent a line/]],
      ["mega-gps-rover", () => example("mega-gps-rover"), [/GPS.*: G[PN]\w+,/]],
    ],
  },
  esp32: {
    file: "sketch.ino",
    start: "vizio run",
    runs: [
      ["esp32-radar", () => example("esp32-radar"), [/Sweep servo: moving/, /Distance sensor: (39|4[0-5])\.\d cm/]],
      ["esp32-robot-arm", () => example("esp32-robot-arm"), [/channel 0 moving/], /channel 3 moving[^\n]*\n/],
      ["esp32-camera-slider", () => example("esp32-camera-slider"), [/Slider motor: 50 steps back/]],
      ["esp32Imu", () => fixture(esp32Imu()), [/acceleration -?\d\.\d\d -?\d\.\d\d 1\.0\d g/]],
    ],
  },
  pico: {
    file: "main.py",
    start: "vizio run",
    runs: [
      ["picoBench", () => fixture(picoBench()), [CM, /sent a line/, /acceleration -?\d\.\d+ -?\d\.\d+ [\d.]+ g/]],
      ["pico-sun-tracker", () => example("pico-sun-tracker"), [/moving to 60, 120, then 90 degrees/, /\d+ of 65535/]],
      ["picow-matrix-sign", () => example("picow-matrix-sign"), [/Next message button: not pressed/]],
    ],
  },
  linux: {
    file: "starter.py",
    start: "python3 starter.py",
    runs: [
      ["Pi 5 sonar", () => fixture(piSonar()), [CM, /acceleration -?\d\.\d+/]],
      ["pi4-motion-camera", () => example("pi4-motion-camera"), [/Chime: beep/, /no movement|movement/]],
      ["pi5-pan-tilt", () => example("pi5-pan-tilt"), [/moving to 60, 120, then 90 degrees/], /Tilt servo: moving[^\n]*\n/],
      ["pi5-robot-dog", () => example("pi5-robot-dog"), [/ID 1 is at \d+[\s\S]*ID 12 is at \d+/]],
      ["rdk-x5-vision", () => example("rdk-x5-vision"), [/ID 1 is at \d+/]],
      ["RDK X5 moves", rdkMoves, [/Slider: 50 steps back/, /: forward[\s\S]*: back/, /moving to 60/, /acceleration -?\d\.\d+/, /pressed/]],
    ],
  },
};

/** An RDK X5 with a servo on its hardware PWM pin, a motor, a stepper, a button and an IMU, all supplied. */
function rdkMoves(): Bench {
  const b = builder();
  const x5 = b.add("rdk-x5");
  const imu = b.add("mpu6050-gy521");
  const button = b.add("push-button-6mm");
  const servo = b.add("sg90");
  const tt = b.add("tt-gear-motor");
  const tb = b.add("tb6612fng");
  const aa = b.add("aa-pack-4");
  const nema = b.add("nema17-stepper");
  const drv = b.add("a4988");
  const lipo = b.add("lipo-3s");
  b.wire([imu, "vcc"], [x5, "pin1"]);
  b.wire([imu, "gnd"], [x5, "pin6"]);
  b.wire([imu, "sda"], [x5, "pin3"]);
  b.wire([imu, "scl"], [x5, "pin5"]);
  b.wire([button, "p1"], [x5, "pin11"]);
  b.wire([button, "p3"], [x5, "pin9"]);
  b.wire([servo, "signal"], [x5, "pin32"]);
  b.wire([servo, "vplus"], [aa, "plus"]);
  b.wire([servo, "gnd"], [x5, "pin14"]);
  b.wire([aa, "plus"], [tb, "vm"]);
  b.wire([aa, "minus"], [tb, "gnd1"]);
  b.wire([tb, "gnd2"], [x5, "pin20"]);
  b.wire([tb, "vcc"], [x5, "pin17"]);
  b.wire([tb, "ao1"], [tt, "m1"]);
  b.wire([tb, "ao2"], [tt, "m2"]);
  for (const [p, to] of [["ain1", "pin16"], ["ain2", "pin18"], ["pwma", "pin33"], ["stby", "pin22"]]) b.wire([tb, p], [x5, to]);
  b.wire([lipo, "plus"], [drv, "vmot"]);
  b.wire([lipo, "minus"], [drv, "gnd1"]);
  b.wire([drv, "gnd2"], [x5, "pin25"]);
  b.wire([drv, "vdd"], [x5, "pin17"]);
  b.wire([drv, "rst"], [drv, "slp"]);
  for (const [a, m] of [["out1a", "a1"], ["out1b", "a2"], ["out2a", "b1"], ["out2b", "b2"]]) b.wire([drv, a], [nema, m]);
  b.wire([drv, "step"], [x5, "pin36"]);
  b.wire([drv, "dir"], [x5, "pin37"]);
  const d = renamePart(b.design, nema, "Slider");
  return { design: { ...d, name: "RDK moves" }, board: x5 };
}

describe.skipIf(!process.env.VIZIO_LAB_IT)("the starter programs in the Vizio Lab images", () => {
  let lab: Lab | null = null;
  afterEach(() => {
    lab?.stop();
    lab = null;
  });

  it("compile for the Uno, Nano and Mega, in English and Chinese", () => {
    const boards: Record<string, string> = { unoSensors: "uno", unoMotors: "uno", unoBus: "uno", nano: "nano", mega: "mega", megaPairs: "mega" };
    const sketches = Object.entries(boards).flatMap(([n, f]) => (["en", "zh"] as const).map((l): [string, string, string] => [`${n}_${l}`, `arduino:avr:${f}`, code(without(BENCHES[n](), NO_LIBRARY), l)]));
    const out = compile(IMAGE.avr, sketches);
    expect(out.match(/^ok /gm)?.length, out).toBe(sketches.length);
  }, 400_000);

  it("compile for the ESP32 (the lab's native core), in English and Chinese", () => {
    const sketches = ["esp32", "esp32Moves"].flatMap((n) => (["en", "zh"] as const).map((l): [string, string, string] => [`${n}_${l}`, "vizio:esp32:devkitc", code(without(BENCHES[n](), NO_LIBRARY), l)]));
    const out = compile(IMAGE.esp32, sketches);
    expect(out.match(/^ok /gm)?.length, out).toBe(sketches.length);
  }, 400_000);

  it.each(Object.keys(RUNS) as (keyof typeof IMAGE)[])("run in the %s image: every example answers, twice round, and Ctrl-C stops it", async (family) => {
    lab = await startLab(IMAGE[family], family, ["--cpus", "4"]);
    const { file, start, runs } = RUNS[family];
    const failed: string[] = [];
    for (const [name, make, wants, done] of runs) {
      const b = make();
      const c = await lab.session(b.design, b.design.parts.find((p) => p.id === b.board)!.type);
      await c.waitFor("ready", 30_000);
      await c.waitText(/\$ $/, 30_000);
      try {
        const out = await play(c, b, file, start, 180_000, done);
        for (const want of wants) if (!want.test(out)) failed.push(`${name}: no ${want} in\n${out}`);
        if (DEAD.test(out)) failed.push(`${name}: ${out.match(new RegExp(`.*(${DEAD.source}).*`))![0]}`);
        if (family === "linux" && !done && !out.includes("Stopped")) failed.push(`${name}: not stopped by Ctrl-C`);
      } catch (e) {
        failed.push(`${name}: ${(e as Error).message.slice(-1500)}`);
      }
      c.ws.close();
      // A closed session keeps its serial port a few seconds, for a page that reloads.
      await new Promise((r) => setTimeout(r, LINGER_MS + 1000));
    }
    expect(failed.join("\n\n")).toBe("");
  }, 900_000);
});
