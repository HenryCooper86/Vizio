// @vitest-environment node
// The BNO085 under real MicroPython: vizio.orientation(i2c) sends the Set
// Feature packet, reads the SHTP packets and does the quaternion's maths in
// Python, against the simulated chip.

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
  const s = b.add("bno085");
  b.wire([s, "vin"], [pico, "pin36"]);
  b.wire([s, "gnd"], [pico, "pin3"]);
  b.wire([s, "sda"], [pico, "pin6"]); // GP4
  b.wire([s, "scl"], [pico, "pin7"]); // GP5
  return { design: b.design, pico, s };
}

describe("real MicroPython and the BNO085", () => {
  const { design: d, pico, s } = design();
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

  it("is simulated and found by a scan at 0x4A", async () => {
    expect(board.devices.map((x) => [x.part.type, x.why])).toEqual([["bno085", null]]);
    expect(await say("i2c.scan()")).toEqual(["[74]"]);
  });

  it("orientation(i2c) returns the knobs' angles, from the packets the chip sent", async () => {
    expect(await say("from vizio import orientation")).toEqual([]);
    const [yaw0, pitch0, roll0] = JSON.parse((await say("list(orientation(i2c))"))[0]);
    expect(Math.abs(yaw0) + Math.abs(pitch0) + Math.abs(roll0)).toBeLessThan(0.5);
    const dev = board.devices.find((x) => x.part.id === s)!.device!;
    dev.setScene("yaw", 75);
    dev.setScene("pitch", 20);
    dev.setScene("roll", -35);
    const [yaw, pitch, roll] = JSON.parse((await say("list(orientation(i2c))"))[0]);
    expect(Math.abs(yaw - 75)).toBeLessThan(0.3);
    expect(Math.abs(pitch - 20)).toBeLessThan(0.3);
    expect(Math.abs(roll + 35)).toBeLessThan(0.3);
  });

  it("the Program editor's example prints it", () => {
    const code = exampleProgram(board, pinSetup(d, pico, "en")!.code, "en");
    expect(code).toContain("from vizio import orientation");
    expect(code).toContain('print("orientation", orientation(i2c))');
  });
});
