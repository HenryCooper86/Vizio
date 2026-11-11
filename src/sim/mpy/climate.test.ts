// @vitest-environment node
// The BME280 under real MicroPython: vizio.climate(i2c) does the register reads
// and the data sheet's maths in Python, against the simulated chip.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { pinSetup } from "../../export/pinSetup";
import { simModel } from "../model";
import type { SimBoard } from "../types";
import { exampleProgram } from "./example";
import { createRuntime, type Runtime } from "./runtime";
import { WASM_URL } from "./testing";

function design() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const wx = b.add("bme280");
  b.wire([wx, "vin"], [pico, "pin36"]);
  b.wire([wx, "gnd"], [pico, "pin3"]);
  b.wire([wx, "sdi"], [pico, "pin6"]); // GP4
  b.wire([wx, "sck"], [pico, "pin7"]); // GP5
  return { design: b.design, pico, wx };
}

describe("real MicroPython and the BME280", () => {
  const { design: d, pico, wx } = design();
  let board: SimBoard;
  let rt: Runtime;
  const out: string[] = [];
  const say = async (line: string) => {
    out.length = 0;
    await rt.feedLine(line);
    return [...out];
  };

  beforeAll(async () => {
    board = simModel(d, runChecks(d), pico);
    rt = await createRuntime(board, { wasmUrl: WASM_URL, onStdout: (l) => out.push(l), onStderr: () => {} });
    rt.preRun(pinSetup(d, pico, "en")!.code);
  }, 30_000);
  afterAll(() => rt?.dispose());

  it("is simulated and found by a scan at 0x77", async () => {
    expect(board.devices.map((x) => [x.part.type, x.why])).toEqual([["bme280", null]]);
    expect(await say("i2c.scan()")).toEqual(["[119]"]);
  });

  it("climate(i2c) returns (degC, %RH, hPa) from the knobs, computed in Python", async () => {
    expect(await say("from vizio import climate")).toEqual([]);
    const parse = (line: string) => /^\((-?[\d.]+), ([\d.]+), ([\d.]+)\)$/.exec(line)!.slice(1).map(Number);
    let [c, h, p] = parse((await say("climate(i2c)"))[0]);
    expect(Math.abs(c - 22)).toBeLessThan(0.15);
    expect(Math.abs(h - 45)).toBeLessThan(0.6);
    expect(Math.abs(p - 1013)).toBeLessThan(0.2); // 32-bit floats in MicroPython: a little coarser
    const dev = board.devices.find((x) => x.part.id === wx)!.device!;
    dev.setScene("temperature", -20);
    dev.setScene("humidity", 90);
    dev.setScene("pressure", 700);
    [c, h, p] = parse((await say("climate(i2c)"))[0]);
    expect(Math.abs(c + 20)).toBeLessThan(0.2);
    expect(Math.abs(h - 90)).toBeLessThan(0.7);
    expect(Math.abs(p - 700)).toBeLessThan(0.3);
  });

  it("the Program editor's example prints it", () => {
    const code = exampleProgram(board, pinSetup(d, pico, "en")!.code, "en");
    expect(code).toContain("from vizio import climate");
    expect(code).toContain('print("climate", climate(i2c))');
  });
});
