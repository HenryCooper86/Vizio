import { describe, expect, it } from "vitest";
import { setPrice } from "../design/commands";
import { builder } from "../checks/testing";
import { freePins, pinTable, wireType } from "./pinTable";
import { partsList } from "./partsList";

describe("pinTable", () => {
  it("board end is always from", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    b.wire([sonar, "trig"], [uno, "d5"]);
    const [row] = pinTable(b.design);
    expect(row.from).toBe("Arduino Uno R3 · D5");
    expect(row.to).toBe("HC-SR04 ultrasonic sensor · Trig");
    expect(row.type).toBe("signal");
  });

  it("rows sorted by board pin order", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    b.wire([uno, "d2"], [sonar, "echo"]);
    b.wire([uno, "d13"], [sonar, "trig"]);
    const rows = pinTable(b.design);
    // Uno header lists D13 before D2.
    expect(rows.map((r) => r.from)).toEqual([
      "Arduino Uno R3 · D13",
      "Arduino Uno R3 · D2",
    ]);
  });

  it("ground wire typed ground", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    const g = b.wire([sonar, "gnd"], [uno, "gnd1"]);
    const p = b.wire([sonar, "vcc"], [uno, "5v"]);
    const w = (id: string) => b.design.wires.find((x) => x.id === id)!;
    expect(wireType(b.design, w(g))).toBe("ground");
    expect(wireType(b.design, w(p))).toBe("power");
  });

  it("motor wires are power: ground first, then power (incl. motor), then signal (R27)", () => {
    const b = builder();
    const drv = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    const uno = b.add("arduino-uno-r3");
    const m = b.wire([drv, "out1"], [motor, "m1"]);
    const g = b.wire([drv, "out2"], [uno, "gnd1"]); // nonsense, but ground wins
    const s = b.wire([drv, "in1"], [uno, "d4"]);
    const w = (id: string) => b.design.wires.find((x) => x.id === id)!;
    expect(wireType(b.design, w(m))).toBe("power");
    expect(wireType(b.design, w(g))).toBe("ground");
    expect(wireType(b.design, w(s))).toBe("signal");
    expect(pinTable(b.design).find((r) => r.wireId === m)!.type).toBe("power");
  });

  it("freePins excludes reserved and wired pins", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    b.wire([uno, "d5"], [sonar, "trig"]);
    const free = freePins(b.design);
    expect(free).toHaveLength(1);
    expect(free[0].part).toBe("Arduino Uno R3");
    expect(free[0].pins).toContain("D13");
    expect(free[0].pins).not.toContain("D5");
    expect(free[0].pins).not.toContain("AREF");
    expect(free[0].pins).not.toContain("5V");
  });
});

describe("partsList", () => {
  it("parts list groups quantities and applies price override", () => {
    const b = builder();
    b.add("arduino-uno-r3");
    b.add("sg90");
    b.add("sg90");
    const d = setPrice(b.design, "sg90", "4.5").design;
    const { rows } = partsList(d);
    expect(rows).toEqual([
      { type: "arduino-uno-r3", name: "Arduino Uno R3", qty: 1, unitUsd: 27, lineUsd: 27, overridden: false },
      expect.objectContaining({ type: "sg90", qty: 2, unitUsd: 4.5, lineUsd: 9, overridden: true }),
    ]);
  });

  it("total sums lines", () => {
    const b = builder();
    b.add("arduino-uno-r3");
    b.add("sg90");
    b.add("sg90");
    b.add("lipo-2s");
    expect(partsList(b.design).totalUsd).toBe(27 + 6 + 12);
    expect(partsList(setPrice(b.design, "sg90", "4.5").design).totalUsd).toBe(48);
  });
});

describe("wireType on a short", () => {
  it("types a wire from a live supply to ground as power", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const lipo = b.add("lipo-2s");
    const s = b.wire([lipo, "plus"], [uno, "gnd1"]);
    const w = b.design.wires.find((x) => x.id === s)!;
    expect(wireType(b.design, w)).toBe("power");
  });

  it("keeps a dead ground wire as ground", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const s = b.wire([uno, "5v"], [uno, "gnd1"]);
    const w = b.design.wires.find((x) => x.id === s)!;
    expect(wireType(b.design, w)).toBe("ground");
  });
});
