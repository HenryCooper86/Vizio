import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setPrice } from "../design/commands";
import { builder, installTestPorts, removeTestPorts } from "../checks/testing";
import { freePins, pinTable, wireType } from "./pinTable";
import { partsList } from "./partsList";
import { getPart } from "../parts/catalog";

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

  it("the board placed first is the from end of a board-to-board wire, whichever way it was drawn", () => {
    for (const flip of [false, true]) {
      const b = builder();
      const uno = b.add("arduino-uno-r3");
      const esp = b.add("esp32-devkitc");
      if (flip) b.wire([esp, "gnd1"], [uno, "gnd1"]);
      else b.wire([uno, "gnd1"], [esp, "gnd1"]);
      const [row] = pinTable(b.design);
      expect(row.from.startsWith("Arduino Uno R3 · "), String(flip)).toBe(true);
      expect(row.to.startsWith("ESP32 DevKitC"), String(flip)).toBe(true);
    }
    // Place the ESP32 first and it becomes the from end.
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const uno = b.add("arduino-uno-r3");
    b.wire([uno, "gnd1"], [esp, "gnd1"]);
    expect(pinTable(b.design)[0].from.startsWith("ESP32 DevKitC")).toBe(true);
  });

  it("rows of wires with no board end sort by from, then to", () => {
    const b = builder();
    const sonar = b.add("hc-sr04");
    const servo = b.add("sg90");
    b.wire([servo, "vplus"], [sonar, "vcc"]); // from "SG90…" is last
    b.wire([sonar, "trig"], [servo, "signal"]);
    b.wire([sonar, "echo"], [servo, "signal"]);
    b.wire([sonar, "echo"], [servo, "gnd"]);
    const rows = pinTable(b.design);
    const key = rows.map((r) => `${r.from} -> ${r.to}`);
    expect(key).toEqual([...key].sort());
    expect(rows.map((r) => r.from.split(" · ")[1])).toEqual(["Echo", "Echo", "Trig", "V+"]);
    expect(rows[0].to.split(" · ")[1] < rows[1].to.split(" · ")[1]).toBe(true);
  });

  it("a wire with a power-in end and a signal end is typed power", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("sg90");
    const id = b.wire([servo, "vplus"], [uno, "d9"]);
    const w = b.design.wires.find((x) => x.id === id)!;
    expect(wireType(b.design, w)).toBe("power");
    expect(pinTable(b.design)[0].type).toBe("power");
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
      expect.objectContaining({ kind: "part", type: "arduino-uno-r3", name: "Arduino Uno R3", qty: 1, unit: 27, line: 27, overridden: false, estimate: false }),
      expect.objectContaining({ type: "sg90", qty: 2, unit: 4.5, line: 9, overridden: true }),
    ]);
  });

  it("lists in yuan from the catalog, with buy links and estimate flags", () => {
    const b = builder();
    b.add("l298n");
    b.add("sg90");
    b.add("sg90");
    const { rows, total, estimate } = partsList(b.design, "cny");
    const want = rows.reduce((t, r) => t + getPart(r.type)!.priceCny!.value * r.qty, 0);
    expect(total).toBe(want);
    for (const r of rows) {
      expect(r.unit).toBe(getPart(r.type)!.priceCny!.value);
      expect(r.buy).toEqual(getPart(r.type)!.buy);
    }
    expect(rows.find((r) => r.type === "l298n")!.estimate).toBe(getPart("l298n")!.priceCny!.estimate ?? false);
    expect(estimate).toBe(rows.some((r) => r.estimate));
    expect(rows.some((r) => r.estimate)).toBe(true);
    expect(partsList(b.design).estimate).toBe(false);
  });

  it("a yuan override changes only the yuan total", () => {
    const b = builder();
    b.add("l298n");
    b.add("sg90");
    const usd = partsList(b.design).total;
    const cny = partsList(b.design, "cny").total;
    const d = setPrice(b.design, "l298n", "90", "cny").design;
    expect(partsList(d).total).toBe(usd);
    const after = partsList(d, "cny");
    expect(after.total).toBe(cny - getPart("l298n")!.priceCny!.value + 90);
    expect(after.rows.find((r) => r.type === "l298n")).toMatchObject({ unit: 90, overridden: true, estimate: false });
  });

  it("total sums lines", () => {
    const b = builder();
    b.add("arduino-uno-r3");
    b.add("sg90");
    b.add("sg90");
    b.add("lipo-2s");
    expect(partsList(b.design).total).toBe(27 + 6 + 12);
    expect(partsList(setPrice(b.design, "sg90", "4.5").design).total).toBe(48);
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

describe("cables in the tables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  function rig() {
    const b = builder();
    const board = b.add("test-board");
    const cam = b.add("test-camera");
    const bridge = b.add("test-bridge");
    const uno = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    b.wire([sonar, "trig"], [uno, "d5"]);
    return { b, board, cam, bridge };
  }

  it("cables are listed after wires in the pin table", () => {
    const { b, board, cam } = rig();
    const c = b.cable([cam, "cam"], [board, "cam1"]);
    const rows = pinTable(b.design);
    expect(rows.map((r) => r.kind)).toEqual(["wire", "cable"]);
    expect(rows[1]).toEqual({
      wireId: c,
      kind: "cable",
      from: "Test camera Camera ribbon",
      to: "Test board CAM 1",
      type: "cable",
      name: "Test csi-15 cable",
    });
  });

  it("a cable with no cable type joining its ports is named just Cable", () => {
    const b = builder();
    const hub = b.add("test-hub");
    const load = b.add("test-load");
    b.cable([hub, "a"], [load, "usb"]); // no fixture cable type joins USB-C
    expect(pinTable(b.design)).toEqual([
      expect.objectContaining({ kind: "cable", type: "cable", name: "Cable" }),
    ]);
  });

  it("a cable not in the box is a parts-list line; one in the box is not", () => {
    const { b, board, cam, bridge } = rig();
    b.cable([cam, "cam"], [board, "cam1"]); // csi-15: sold separately
    b.cable([bridge, "big"], [board, "cam0"]); // csi-22: ships with the bridge
    const { rows, total } = partsList(b.design);
    const cables = rows.filter((r) => r.kind === "cable");
    expect(cables).toEqual([
      { kind: "cable", type: "test-csi-15", name: "Test csi-15 cable", qty: 1, unit: 2.5, line: 2.5, overridden: false, estimate: false },
    ]);
    expect(rows.slice(-1)[0].kind).toBe("cable");
    expect(rows.filter((r) => r.kind === "part").every((r) => r.type !== "test-csi-15")).toBe(true);
    expect(total).toBeCloseTo(rows.reduce((t, r) => t + r.line, 0), 2);
  });

  it("a plug that doesn't fit adds no row", () => {
    const { b, board, cam } = rig();
    b.cable([cam, "cam"], [board, "cam0"]); // 15-pin into a 22-pin socket: no cable joins them
    expect(partsList(b.design).rows.some((r) => r.kind === "cable")).toBe(false);
  });

  it("price overrides apply to cables", () => {
    const { b, board, cam } = rig();
    b.cable([cam, "cam"], [board, "cam1"]);
    const r = setPrice(b.design, "test-csi-15", "6");
    expect(r.error).toBeNull();
    const row = partsList(r.design).rows.find((x) => x.type === "test-csi-15")!;
    expect(row).toMatchObject({ unit: 6, line: 6, overridden: true });
  });

  it("free pins ignore port line pins", () => {
    const b = builder();
    b.add("test-strict");
    expect(freePins(b.design)).toEqual([]);
  });
});
