// The commands the 3D view shows are the shells' own: each one, typed into
// the console the board gets, turns servo ID 1, and the arm's shoulder pan
// target follows.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { rdkX5Vision } from "../examples/rdkX5Vision";
import { boardsIn, buildBoard, createShell } from "../sim/console";
import { ARM_JOINTS, jointTargets, stepsToJoint } from "./arm";
import { esp32BusArm } from "../examples/esp32BusArm";
import { moveHelp, POSE_STEPS, PYTHON_MOVE, SERIAL_MONITOR_MOVE } from "./commands";

/** Types the lines into the design's first board's console, lets the servo travel, and returns the shoulder pan target. */
function run(d: Design, lines: string[]): { out: string[]; pan: number } {
  const board = buildBoard(d, runChecks(d), boardsIn(d)[0].id)!;
  const sh = createShell(board, d, "en")!;
  const out = lines.flatMap((l) => sh.run(l));
  for (let i = 0; i < 30; i++) board.tick(100);
  return { out, pan: jointTargets(d, board.visuals())[0] };
}

/** An ESP32 on its Serial1 pins (GPIO17 TX, GPIO16 RX), the adapter, servo ID 1 and a 2S LiPo. */
function espArm(): Design {
  const b = builder();
  const esp = b.add("esp32-devkitc");
  const bus = b.add("bus-servo-adapter");
  const servo = b.add("sts3215", { id: 1 });
  const lipo = b.add("lipo-2s");
  b.wire([esp, "gpio17"], [bus, "tx"]);
  b.wire([esp, "gpio16"], [bus, "rx"]);
  b.wire([esp, "gnd1"], [bus, "gnd"]);
  b.wire([lipo, "plus"], [bus, "dc-plus"]);
  b.wire([lipo, "minus"], [bus, "dc-minus"]);
  b.cable([bus, "servo1"], [servo, "bus1"]);
  return b.design;
}

describe("the commands that move the arm", () => {
  it("one entry per kind of shell: the Serial Monitor on an ESP32, Python on the Pico, Pi and RDK boards, a note on an Uno", () => {
    expect(moveHelp(espArm())).toEqual([{ kind: "code", lines: [SERIAL_MONITOR_MOVE] }]);
    expect(moveHelp(rdkX5Vision())).toEqual([{ kind: "code", lines: PYTHON_MOVE }]);
    expect(moveHelp(obstacleCar())).toEqual([{ kind: "avr" }]);
    const b = builder();
    b.add("pi-pico-2");
    b.add("raspberry-pi-5");
    b.add("esp32-s3-devkitc-1");
    expect(moveHelp(b.design)).toEqual([
      { kind: "code", lines: PYTHON_MOVE },
      { kind: "code", lines: [SERIAL_MONITOR_MOVE] },
    ]);
  });

  it("the Serial Monitor's command turns ID 1 on an ESP32", () => {
    const d = espArm();
    expect(runChecks(d).map((w) => w.rule)).toEqual([]);
    const { out, pan } = run(d, [SERIAL_MONITOR_MOVE]);
    expect(out.join("\n")).not.toMatch(/no answer|error/i);
    expect(pan).toBeCloseTo(stepsToJoint(3000, ARM_JOINTS[0]), 3);
  });

  it("the Python commands turn ID 1 on the Vision robot head's RDK X5", () => {
    const { out, pan } = run(rdkX5Vision(), PYTHON_MOVE);
    expect(out.join("\n")).not.toMatch(/Error/);
    expect(pan).toBeCloseTo(stepsToJoint(3000, ARM_JOINTS[0]), 3);
  });

  it("a whole arm also gets lines for joints 2 and 3, and they leave it raised, not folded (R193)", () => {
    const d = esp32BusArm();
    const [help] = moveHelp(d);
    expect(help).toEqual({ kind: "code", lines: [SERIAL_MONITOR_MOVE, "servo 2 2600", "servo 3 1700"] });
    const lines = help.kind === "code" ? help.lines : [];
    const board = buildBoard(d, runChecks(d), boardsIn(d)[0].id)!;
    const sh = createShell(board, d, "en")!;
    const out = lines.flatMap((l) => sh.run(l));
    expect(out.join("\n")).not.toMatch(/no answer|error/i);
    for (let i = 0; i < 30; i++) board.tick(100);
    const t = jointTargets(d, board.visuals());
    // each joint is inside its range, and the shoulder lift is raised past the middle of its range, the elbow bent less than a right angle
    expect(t[1]).toBeCloseTo(stepsToJoint(POSE_STEPS[2], ARM_JOINTS[1]), 3);
    expect(t[2]).toBeCloseTo(stepsToJoint(POSE_STEPS[3], ARM_JOINTS[2]), 3);
    expect(t[1]).toBeGreaterThan(-1.2);
    expect(t[1]).toBeLessThan(0);
    expect(t[2]).toBeLessThan(2);
  });
});
