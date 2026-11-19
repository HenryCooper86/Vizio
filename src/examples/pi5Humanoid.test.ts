// The twenty-servo humanoid (R163): four groups of at most six servos, each
// on its own serial port of the Pi 5 and its own supply; the Pi's Python
// console reaches every servo, by the shortcut and by each port's own name;
// all twenty joints of the 3D humanoid follow.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { buildNets } from "../checks/nets";
import type { Design } from "../design/types";
import { pinSetup } from "../export/pinSetup";
import { getPart } from "../parts/catalog";
import { serialPortOf } from "../parts/serialPorts";
import { defaultSettings, resolvePins } from "../parts/types";
import { boardsIn, buildBoard, createShell } from "../sim/console";
import { armIn, jointTargets, ROBOTS, stepsToJoint, defaultRobotFor } from "../sim3d/arm";
import { moveHelp, PYTHON_MOVE } from "../sim3d/commands";
import { pi5Humanoid } from "./pi5Humanoid";

function consoleOf(d: Design) {
  const board = buildBoard(d, runChecks(d), boardsIn(d)[0].id)!;
  const sh = createShell(board, d, "en")!;
  const run = (lines: string[]) => {
    const out = lines.flatMap((l) => sh.run(l));
    for (let i = 0; i < 30; i++) board.tick(100);
    return out;
  };
  return { board, run };
}

// The humanoid the example is laid out as (R171): the Asimov 1, whose first twenty joints it drives.
const HUMANOID = ROBOTS["asimov-1"];

describe("the twenty-servo humanoid", () => {
  it("has twenty servos with bus IDs 1 to 20, four adapters and four supplies", () => {
    const d = pi5Humanoid();
    const servos = d.parts.filter((p) => p.type === "sts3215");
    expect(servos.map((p) => p.settings.id)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(d.parts.filter((p) => p.type === "bus-servo-adapter")).toHaveLength(4);
    expect(d.parts.filter((p) => p.type === "power-supply-12v-5a")).toHaveLength(4);
  });

  it("no supply feeds more than six servos, and no two supplies share a 12 V net", () => {
    const d = pi5Humanoid();
    const type = (id: string) => d.parts.find((p) => p.id === id)!.type;
    const fed = buildNets(d)
      .map((net) => net.pins.map((p) => p.ref))
      .filter((pins) => pins.some((r) => type(r.part) === "power-supply-12v-5a" && r.pin === "plus"));
    expect(fed).toHaveLength(4);
    const counts = fed.map((pins) => new Set(pins.filter((r) => type(r.part) === "sts3215").map((r) => r.part)).size);
    expect(counts.sort()).toEqual([2, 6, 6, 6]);
    for (const pins of fed) expect(new Set(pins.filter((r) => type(r.part) === "power-supply-12v-5a").map((r) => r.part)).size).toBe(1);
  });

  it("every adapter's TX and RX are a TX and RX pin of one serial port of the Pi", () => {
    const d = pi5Humanoid();
    const pi = d.parts.find((p) => p.type === "raspberry-pi-5")!;
    const def = getPart(pi.type)!;
    const pins = resolvePins(def, { ...defaultSettings(def), ...pi.settings });
    const ports: number[] = [];
    for (const bus of d.parts.filter((p) => p.type === "bus-servo-adapter")) {
      const boardPin = (pin: string) => {
        const w = d.wires.find((x) => [x.a, x.b].some((e) => e.part === bus.id && e.pin === pin))!;
        const end = w.a.part === pi.id ? w.a : w.b;
        return pins.find((p) => p.id === end.pin)!;
      };
      const tx = boardPin("tx");
      const rx = boardPin("rx");
      expect([...(tx.caps ?? []), ...(tx.routable ?? [])]).toContain("uart-tx");
      expect([...(rx.caps ?? []), ...(rx.routable ?? [])]).toContain("uart-rx");
      const a = serialPortOf(pi.type, tx.id)!;
      const b = serialPortOf(pi.type, rx.id)!;
      expect([a.line, b.line]).toEqual(["tx", "rx"]);
      expect(a.port).toBe(b.port);
      ports.push(a.port);
    }
    expect(ports.sort()).toEqual([0, 2, 3, 4]);
  });

  it("the pin setup export names each port's device and overlay, and no split", () => {
    const d = pi5Humanoid();
    const code = pinSetup(d, boardsIn(d)[0].id, "en")!.code;
    for (const n of [0, 2, 3, 4]) {
      expect(code).toContain(`/dev/ttyAMA${n}`);
      expect(code).toContain(`dtoverlay=uart${n}-pi5`);
    }
    expect(code).not.toMatch(/must be on the same port/);
  });

  it("the 3D view's own Python lines move ID 1, and the shortcut reaches a servo on every port", () => {
    const d = pi5Humanoid();
    expect(moveHelp(d)).toEqual([{ kind: "code", lines: PYTHON_MOVE }]);
    const { board, run } = consoleOf(d);
    const out = run([...PYTHON_MOVE, "vizio.bus_servo(8).move(2500)", "vizio.bus_servo(14).move(1500)", "vizio.bus_servo(20).move(2300)"]);
    expect(out.join("\n")).not.toMatch(/Error/);
    // Once the servos have travelled, the one on the third port reports where it is.
    expect(run(["vizio.bus_servo(14).position()"])).toEqual(["1500"]);
    const targets = jointTargets(d, board.visuals(), HUMANOID);
    const at = (id: number) => targets[HUMANOID.joints.findIndex((j) => j.id === id)];
    const want = (id: number, steps: number) => stepsToJoint(steps, HUMANOID.joints.find((j) => j.id === id)!, HUMANOID.middle);
    expect(at(1)).toBeCloseTo(want(1, 3000), 3);
    expect(at(8)).toBeCloseTo(want(8, 2500), 3);
    expect(at(14)).toBeCloseTo(want(14, 1500), 3);
    expect(at(20)).toBeCloseTo(want(20, 2300), 3);
    expect(at(2)).toBeCloseTo(want(2, 2048), 3);
  });

  it("a servo that isn't there gets no answer, as with one adapter", () => {
    const { run } = consoleOf(pi5Humanoid());
    expect(run(["import vizio", "vizio.bus_servo(30).position()"]).join("\n")).toMatch(/OSError/);
  });

  it("pyserial opens each port by its device name: a packet on /dev/ttyAMA3 reaches that port's servos only", () => {
    const d = pi5Humanoid();
    const { board, run } = consoleOf(d);
    // PING: FF FF id 02 01 checksum. ID 13 is on the third adapter (UART3); ID 1 is on UART0.
    const ping = (id: number) => `bytes([255, 255, ${id}, 2, 1, ${~(id + 2 + 1) & 0xff}])`;
    const out = run([
      "import serial",
      "p = serial.Serial('/dev/ttyAMA3', 1000000)",
      `p.write(${ping(13)})`,
      "len(p.read(6))",
      `p.write(${ping(1)})`,
      "len(p.read(6))",
    ]);
    expect(out.join("\n")).not.toMatch(/Error/);
    expect(out.filter((l) => /^\d+$/.test(l))).toEqual(["6", "6", "6", "0"]);
    expect(board.devices.length).toBeGreaterThan(20);
  });

  it("drives the Asimov 1's legs, waist, left arm and neck in the 3D view; its right arm (21 to 25) has no servo (R171)", () => {
    const arm = armIn(pi5Humanoid(), HUMANOID);
    expect(arm.kind).toBe("arm");
    if (arm.kind === "arm") expect([arm.missing, arm.shared]).toEqual([[21, 22, 23, 24, 25], []]);
    expect(defaultRobotFor(pi5Humanoid())).toBe("asimov-1");
  });

  it("is named in Chinese too", () => {
    const d = pi5Humanoid("zh");
    expect(d.parts.find((p) => p.type === "sts3215")!.name).toBe("左髋俯仰舵机");
    expect(d.parts.find((p) => p.type === "bus-servo-adapter")!.name).toBe("左腿适配板");
  });
});
