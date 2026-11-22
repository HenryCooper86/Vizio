// The 28BYJ-48 and its ULN2003 board from the community registry (rulings
// R176): a driver board as an own part, its outputs a "motor-out" pin.

import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import { COMMUNITY_PARTS } from "./community";
import { customPartDef, parseCustomPart, specProblems } from "./custom";
import { resetCustomParts } from "./customRegistry";
import { useLibrary } from "./customTesting";

const part = (name: string) => COMMUNITY_PARTS.find((c) => c.part.name === name)!.part;
const MOTOR = part("28BYJ-48 stepper motor (5 V)");
const BOARD = part("ULN2003 stepper driver board");

describe("the 28BYJ-48 and its ULN2003 board", () => {
  afterEach(() => resetCustomParts());

  it("the board's outputs are driver outputs fed from its VCC", () => {
    const def = customPartDef(BOARD);
    const outs = def.pins instanceof Function ? [] : def.pins.filter((p) => p.kind === "motor-out");
    expect(outs.map((p) => p.label)).toEqual(["OUT1", "OUT2", "OUT3", "OUT4"]);
    for (const p of outs) expect(p.drawsFrom).toEqual({ pins: ["p6"], converter: "linear" });
  });

  it("wired as the kit is, on its own 5 V supply, it has no warnings and every part is ready", () => {
    useLibrary(MOTOR, BOARD);
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const board = b.add(BOARD.id);
    const motor = b.add(MOTOR.id);
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    b.wire([pack, "plus"], [board, "p6"]);
    b.wire([pack, "minus"], [board, "p5"]);
    b.wire([board, "p5"], [uno, "gnd1"]);
    for (const [i, d] of ["d8", "d9", "d10", "d11"].entries()) b.wire([uno, d], [board, `p${i + 1}`]);
    for (let i = 1; i <= 4; i++) b.wire([board, `p${i + 6}`], [motor, `p${i}`]);
    b.wire([board, "p11"], [motor, "p5"]);
    const warnings = runChecks(b.design);
    expect(warnings.map((w) => [w.rule, w.what])).toEqual([]);
    expect([...readyParts(b.design, warnings)].sort()).toEqual([uno, board, motor, pack].sort());
  });

  it("a coil wire on a board pin is still a motor on a pin", () => {
    useLibrary(MOTOR, BOARD);
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add(MOTOR.id);
    b.wire([motor, "p1"], [uno, "d8"]);
    expect(runChecks(b.design).some((w) => w.rule === "motor-on-pin")).toBe(true);
  });

  it("a driver output must name one of the part's own power inputs", () => {
    const bad = { ...BOARD, pins: BOARD.pins.map((p) => (p.id === "p7" ? { ...p, from: "p5" } : p)) };
    expect(specProblems(bad as typeof BOARD)).toEqual([{ pin: 6, field: "from", problem: "no-such-power-in" }]);
    expect(parseCustomPart({ ...BOARD, pins: [...BOARD.pins.slice(0, 6), { id: "p7", label: "OUT1", kind: "motor-out", peakMa: 5 }] })).toBeNull();
  });
});
