// @vitest-environment node
// The BH1750 under real MicroPython: vizio.lux(i2c) sends the opcode, waits and
// reads the two bytes in Python, against the simulated chip.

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
  const ls = b.add("bh1750");
  b.wire([ls, "vcc"], [pico, "pin36"]);
  b.wire([ls, "gnd"], [pico, "pin3"]);
  b.wire([ls, "sda"], [pico, "pin6"]); // GP4
  b.wire([ls, "scl"], [pico, "pin7"]); // GP5
  return { design: b.design, pico, ls };
}

describe("real MicroPython and the BH1750", () => {
  const { design: d, pico, ls } = design();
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

  it("is simulated and found by a scan at 0x23", async () => {
    expect(board.devices.map((x) => [x.part.type, x.why])).toEqual([["bh1750", null]]);
    expect(await say("i2c.scan()")).toEqual(["[35]"]);
  });

  it("lux(i2c) returns the knob's light in lux, from the two bytes the chip sent", async () => {
    expect(await say("from vizio import lux")).toEqual([]);
    expect(Math.abs(Number((await say("lux(i2c)"))[0]) - 300)).toBeLessThan(1);
    board.devices.find((x) => x.part.id === ls)!.device!.setScene("illuminance", 4200);
    expect(Math.abs(Number((await say("lux(i2c)"))[0]) - 4200)).toBeLessThan(1);
    // The same chip by hand, as a maker would: the opcode, then the data register.
    expect(await say("i2c.writeto(0x23, b'\\x20')")).toEqual(["1"]); // one byte written
    const [hi, lo] = JSON.parse((await say("list(i2c.readfrom(0x23, 2))"))[0]);
    expect(Math.abs(((hi << 8) | lo) / 1.2 - 4200)).toBeLessThan(1);
  });

  it("the Program editor's example prints it", () => {
    const code = exampleProgram(board, pinSetup(d, pico, "en")!.code, "en");
    expect(code).toContain("from vizio import lux");
    expect(code).toContain('print("lux", lux(i2c))');
  });
});
