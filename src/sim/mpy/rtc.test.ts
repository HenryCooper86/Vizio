// @vitest-environment node
// The DS3231 under real MicroPython: vizio.rtc_time(i2c) and rtc_set(i2c, ...)
// read and write the BCD registers in Python, against the simulated chip.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../checks";
import { builder } from "../../checks/testing";
import { pinSetup } from "../../export/pinSetup";
import { simModel } from "../model";
import type { SimBoard } from "../types";
import { exampleProgram } from "./example";
import { createRuntime, type Runtime } from "./runtime";
import { RTC_PY } from "./shims";
import { WASM_URL } from "./testing";

function design() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const rtc = b.add("ds3231");
  b.wire([rtc, "vin"], [pico, "pin36"]);
  b.wire([rtc, "gnd"], [pico, "pin3"]);
  b.wire([rtc, "sda"], [pico, "pin6"]); // GP4
  b.wire([rtc, "scl"], [pico, "pin7"]); // GP5
  return { design: b.design, pico, rtc };
}

describe("real MicroPython and the DS3231", () => {
  const { design: d, pico } = design();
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

  it("is simulated and found by a scan at 0x68", async () => {
    expect(board.devices.map((x) => [x.part.type, x.why])).toEqual([["ds3231", null]]);
    expect(await say("i2c.scan()")).toEqual(["[104]"]);
  });

  it("rtc_set(i2c, ...) sets the clock and rtc_time(i2c) reads it back, counting on", async () => {
    expect(await say("from vizio import rtc_time, rtc_set")).toEqual([]);
    expect(await say("rtc_time(i2c)")).toEqual(["'2000-01-01 00:00:00'"]);
    await say("rtc_set(i2c, 2026, 11, 23, 14, 5, 9)");
    expect(await say("rtc_time(i2c)")).toEqual(["'2026-11-23 14:05:09'"]);
    // The registers by hand, as a maker would: BCD, weekday 2 (Monday, 1 being Sunday).
    expect(await say("list(i2c.readfrom_mem(0x68, 0, 7))")).toEqual(["[9, 5, 20, 2, 35, 17, 38]"]);
    board.tick(2 * 60 * 1000);
    expect(await say("rtc_time(i2c)")).toEqual(["'2026-11-23 14:07:09'"]);
  });

  it("a 12-hour clock written by hand reads as the same time, and a leap day sets", async () => {
    await say("i2c.writeto_mem(0x68, 2, b'\\x72')"); // 0x72 = 0b01110010: 12-hour mode, PM, 12 o'clock
    expect((await say("rtc_time(i2c)"))[0]).toContain(" 12:07:09");
    await say("rtc_set(i2c, 2024, 2, 29, 23, 59, 59)");
    board.tick(1000);
    expect(await say("rtc_time(i2c)")).toEqual(["'2024-03-01 00:00:00'"]);
  });

  it("the Program editor's example prints it, and Vizio Lab's vizio.py has the same helpers", () => {
    const code = exampleProgram(board, pinSetup(d, pico, "en")!.code, "en");
    expect(code).toContain("from vizio import rtc_time");
    expect(code).toContain('print("clock", rtc_time(i2c))');
    expect(readFileSync(new URL("../../../lab/mpy/vizio.py", import.meta.url), "utf8")).toContain(RTC_PY);
  });
});
