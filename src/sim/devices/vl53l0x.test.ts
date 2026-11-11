import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { vl53l0x } from "./vl53l0x";
import { VL53L0X_ADDRESS, VL53L0X_NO_TARGET, VL53L0X_SIM_RANGE_MM, rangeMm, rangePython } from "./vl53l0xMath";

function make(shdnLow = false) {
  const ctx: DeviceContext = {
    partId: "t",
    part: { id: "t", type: "vl53l0x", name: "", x: 0, y: 0, settings: {} },
    def: getPart("vl53l0x")!,
    random: () => 0.5,
    fixedLevel: (pin) => (pin === "shdn" && shdnLow ? 0 : null),
    neighbour: () => null,
  };
  return vl53l0x(ctx);
}
const bus = (d: ReturnType<typeof make>, t = 0) => ({ write: (b: number[]) => d.i2c!.write(b, t), read: (n: number, r: number) => d.i2c!.read(n, r, t) });

describe("VL53L0X", () => {
  it("answers at 0x29 with its model and revision IDs", () => {
    const d = make();
    expect(d.i2c!.address).toBe(0x29);
    expect(VL53L0X_ADDRESS).toBe(0x29);
    expect(d.i2c!.read(1, 0xc0, 0)).toEqual([0xee]);
    expect(d.i2c!.read(1, 0xc2, 0)).toEqual([0x10]);
    expect(d.type).toBe("vl53l0x");
  });

  it("has one distance knob in mm whose span is the simulation's own range", () => {
    const d = make();
    expect(d.scene).toEqual([{ id: "distance", kind: "range", min: 0, max: VL53L0X_SIM_RANGE_MM.knobMax, step: 10, value: 300, unit: "mm" }]);
    d.setScene("distance", 99999);
    expect((d.scene[0] as { value: number }).value).toBe(VL53L0X_SIM_RANGE_MM.knobMax);
    d.setScene("distance", Number.NaN);
    expect((d.scene[0] as { value: number }).value).toBe(VL53L0X_SIM_RANGE_MM.knobMax);
  });

  it("a single shot: write 0x01 to 0x00, the status reads non-zero, 0x1E/0x1F hold the knob in mm, writing 0x0B clears the interrupt", () => {
    const d = make();
    d.setScene("distance", 740);
    const i2c = d.i2c!;
    expect(i2c.read(1, 0x13, 0)).toEqual([0]); // nothing measured yet
    i2c.write([0x00, 0x01], 0);
    expect(i2c.read(1, 0x00, 0)[0] & 1).toBe(0); // the start bit clears when it is done
    expect(i2c.read(1, 0x13, 0)[0] & 0x07).not.toBe(0);
    expect(i2c.read(2, 0x1e, 0)).toEqual([740 >> 8, 740 & 0xff]);
    i2c.write([0x0b, 0x01], 0);
    expect(i2c.read(1, 0x13, 0)).toEqual([0]);
    // The reading is the knob's value, exactly, with no noise; a new shot sees a new knob.
    d.setScene("distance", 50);
    expect(rangeMm(bus(d))).toBe(50);
    expect(rangeMm(bus(d))).toBe(50);
  });

  it("past the top of the simulated range it reads 8190, as the chip does with no target", () => {
    const d = make();
    d.setScene("distance", VL53L0X_SIM_RANGE_MM.top);
    expect(rangeMm(bus(d))).toBe(VL53L0X_SIM_RANGE_MM.top);
    d.setScene("distance", VL53L0X_SIM_RANGE_MM.top + 10);
    expect(rangeMm(bus(d))).toBe(VL53L0X_NO_TARGET);
    expect(VL53L0X_NO_TARGET).toBe(8190);
    expect(d.visual(0)).toEqual({ kind: "tof", distanceMm: null });
  });

  it("takes and keeps the writes of a long initialisation sequence", () => {
    const d = make();
    const i2c = d.i2c!;
    for (const [reg, v] of [[0x88, 0x00], [0x80, 0x01], [0xff, 0x01], [0x00, 0x00], [0x91, 0x3c], [0x80, 0x00], [0x60, 0x12], [0x84, 0x07]]) i2c.write([reg, v], 0);
    expect(i2c.read(1, 0x91, 0)).toEqual([0x3c]);
    expect(i2c.read(1, 0x60, 0)).toEqual([0x12]);
    // the model ID is read only, and the SPAD-info wait (0x83) ends by itself
    i2c.write([0xc0, 0x00], 0);
    expect(i2c.read(1, 0xc0, 0)).toEqual([0xee]);
    i2c.write([0x83, 0x00], 0);
    expect(i2c.read(1, 0x83, 0)[0]).not.toBe(0);
    // a burst write is auto-incremented
    i2c.write([0x50, 1, 2, 3], 0);
    expect(i2c.read(3, 0x50, 0)).toEqual([1, 2, 3]);
  });

  it("back-to-back mode (0x02) measures on every read until stopped", () => {
    const d = make();
    const i2c = d.i2c!;
    d.setScene("distance", 100);
    i2c.write([0x00, 0x02], 0);
    expect(i2c.read(2, 0x1e, 0)).toEqual([0, 100]);
    d.setScene("distance", 200);
    expect(i2c.read(2, 0x1e, 0)).toEqual([0, 200]);
    i2c.write([0x00, 0x00], 0);
    d.setScene("distance", 300);
    expect(i2c.read(2, 0x1e, 0)).toEqual([0, 200]);
  });

  it("SHDN driven low shuts it down: it does not answer or scan, and loses its registers; released, it wakes", () => {
    const d = make();
    const i2c = d.i2c!;
    i2c.write([0x91, 0x55], 0);
    d.write("shdn", { kind: "level", level: 0 }, 1);
    expect(i2c.present!()).toBe(false);
    expect(i2c.read(1, 0xc0, 1)).toEqual([]);
    i2c.write([0x91, 0x66], 1); // ignored
    d.write("shdn", { kind: "level", level: 1 }, 2);
    expect(i2c.present!()).toBe(true);
    expect(i2c.read(1, 0xc0, 2)).toEqual([0xee]);
    expect(i2c.read(1, 0x91, 2)).toEqual([0]); // the registers started over
    d.write("shdn", { kind: "float" }, 3); // an open pin is the module's pull-up
    expect(i2c.present!()).toBe(true);
  });

  it("SHDN tied to ground keeps it off", () => {
    const d = make(true);
    expect(d.i2c!.present!()).toBe(false);
    expect(rangeMm(bus(d))).toBeNull();
  });

  it("the Python source twin does the same steps", () => {
    const text = rangePython("machine", "").join("\n");
    expect(text).toContain("i2c.writeto_mem(0x29, 0x00, b'\\x01')");
    expect(text).toContain("0x13");
    expect(text).toContain("0x1E");
    expect(text).toContain("0x0B");
    expect(rangePython("smbus", "  ").join("\n")).toContain("bus.read_i2c_block_data(0x29, 0x1E, 2)");
  });
});
