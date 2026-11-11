// @vitest-environment node
// A servo behind a PCA9685 under real MicroPython: vizio.servo_driver(i2c, ...)
// does the register writes in Python, and raw machine.I2C reaches the chip too.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { pinSetup } from "../../export/pinSetup";
import { countsFor, pulseUsOf, SERVO_PRESCALE } from "../devices/pca9685Math";
import { simModel } from "../model";
import type { SimBoard } from "../types";
import { exampleProgram } from "./example";
import { createRuntime, type Runtime } from "./runtime";
import { SERVO_DRIVER_PY } from "./shims";
import { WASM_URL } from "./testing";

function design() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const driver = b.add("pca9685");
  const s3 = b.add("sg90");
  const s9 = b.add("sg90");
  const pack = b.add("aa-pack-4", { cells: "nimh" });
  b.wire([driver, "vcc"], [pico, "pin36"]);
  b.wire([driver, "gnd"], [pico, "pin3"]);
  b.wire([driver, "sda"], [pico, "pin6"]); // GP4
  b.wire([driver, "scl"], [pico, "pin7"]); // GP5
  b.wire([driver, "pwm3"], [s3, "signal"]);
  b.wire([driver, "pwm9"], [s9, "signal"]);
  for (const s of [s3, s9]) {
    b.wire([pack, "plus"], [s, "vplus"]);
    b.wire([pack, "minus"], [s, "gnd"]);
  }
  b.wire([pack, "minus"], [driver, "gnd"]);
  return { design: b.design, pico, s3, s9 };
}

const angleFor = (counts: number) => Math.min(180, Math.max(0, ((pulseUsOf(counts, SERVO_PRESCALE) - 1000) / 1000) * 180));

describe("real MicroPython and the PCA9685", () => {
  const { design: d, pico, s3, s9 } = design();
  let board: SimBoard;
  let rt: Runtime;
  const out: string[] = [];
  const say = async (line: string) => {
    out.length = 0;
    await rt.feedLine(line);
    return [...out];
  };
  const angleOf = (id: string) => {
    const v = board.devices.find((x) => x.part.id === id)!.device!.visual(board.now());
    return v.kind === "servo" ? v.angle : NaN;
  };

  beforeAll(async () => {
    board = simModel(d, runChecks(d), pico);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: (l) => out.push(l) });
    rt.preRun(pinSetup(d, pico, "en")!.code);
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("the chip is found by a scan at 0x40 and the servos are simulated through it", async () => {
    expect(board.devices.map((x) => [x.part.type, x.why])).toEqual([
      ["pca9685", null],
      ["sg90", null],
      ["sg90", null],
    ]);
    expect(await say("i2c.scan()")).toEqual(["[64]"]);
  });

  it("servo_driver(i2c, channel, angle) moves the servo on that output, computed in Python", async () => {
    expect(await say("from vizio import servo_driver")).toEqual([]);
    expect(await say("servo_driver(i2c, 3, 0)")).toEqual([]);
    expect(angleOf(s3)).toBeCloseTo(angleFor(countsFor(1000)), 6);
    expect(angleOf(s9)).toBe(90);
    expect(await say("servo_driver(i2c, 9, 135)")).toEqual([]);
    expect(angleOf(s9)).toBeCloseTo(angleFor(countsFor(1750)), 6);
    expect(angleOf(s3)).toBeCloseTo(0, 0);
    expect((await say("servo_driver(i2c, 16, 90)")).join("\n")).toContain("ValueError: channel is 0 to 15 and angle 0 to 180");
  });

  it("raw machine.I2C register writes reach the chip", async () => {
    expect(await say("i2c.writeto_mem(0x40, 0x12, bytes([0, 0, 0x9A, 0x01]))")).toEqual([]);
    expect(angleOf(s3)).toBeGreaterThan(179);
    expect(await say("i2c.readfrom_mem(0x40, 0xFE, 1)")).toEqual(["b'y'"]);
  });

  it("the Program editor's example centres the servos with it", () => {
    const code = exampleProgram(board, pinSetup(d, pico, "en")!.code, "en");
    expect(code).toContain("from vizio import servo_driver");
    expect(code).toContain("servo_driver(i2c, 3, 90)");
    expect(code).toContain("servo_driver(i2c, 9, 90)");
  });

  it("Vizio Lab's vizio.py has the same servo_driver", () => {
    const lab = readFileSync(new URL("../../../lab/mpy/vizio.py", import.meta.url), "utf8");
    expect(lab).toContain(SERVO_DRIVER_PY);
  });
});
