// The device models of rulings R175: the DRV8825, the photoresistor module,
// the IR obstacle sensor, the soil moisture sensor, and the new batteries and
// servo that share an older model.

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { resolvePins } from "../../parts/types";
import type { Device, DeviceContext, Level } from "../types";
import { drv8825, drv8825Microsteps } from "./drv8825";
import { DEVICE_FACTORIES } from "./index";
import { irObstacle } from "./irObstacle";
import { photoresistor } from "./photoresistor";
import { power } from "./power";
import { servo, SERVO_PULSE_US } from "./servo";
import { SOIL_DRY_COUNT, SOIL_WET_COUNT, soilMoisture, soilVolts } from "./soilMoisture";

const make = (type: string, volts: number | null = 5, fixed: Record<string, Level> = {}, settings = {}): DeviceContext => ({
  partId: "x",
  part: { id: "x", type, name: "", x: 0, y: 0, settings },
  def: getPart(type)!,
  random: () => 0,
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
  netVolts: () => volts,
  loadMa: () => 0,
});
const hi = { kind: "level" as const, level: 1 as const };
const lo = { kind: "level" as const, level: 0 as const };
const steps = (d: Device, n: number) => {
  for (let i = 0; i < n; i++) {
    d.write("step", hi, i);
    d.write("step", lo, i);
  }
};

describe("DRV8825", () => {
  it("is registered, and stays still until RST and SLP are both high", () => {
    expect(DEVICE_FACTORIES.drv8825).toBe(drv8825);
    const d = drv8825(make("drv8825"));
    steps(d, 10);
    expect(d.rotor!(0)).toBe(0);
    expect(d.visual(0)).toEqual({ kind: "driver", channels: [0] });
    d.write("slp", hi, 0);
    steps(d, 10);
    expect(d.rotor!(0)).toBe(0);
    d.write("rst", hi, 0);
    d.write("dir", hi, 0);
    steps(d, 10);
    expect(d.rotor!(0)).toBeCloseTo(18);
    expect(d.visual(0)).toEqual({ kind: "driver", channels: [1] });
  });

  it("steps with RST and SLP held by one high pin, back with DIR low, and not while EN is high", () => {
    const d = drv8825(make("drv8825", 5, { rst: 1, slp: 1 }));
    d.write("dir", hi, 0);
    steps(d, 200);
    expect(d.rotor!(0)).toBeCloseTo(360);
    d.write("dir", lo, 0);
    steps(d, 100);
    expect(d.rotor!(0)).toBeCloseTo(180);
    d.write("en", hi, 0);
    steps(d, 50);
    expect(d.rotor!(0)).toBeCloseTo(180);
  });

  it("M0–M2 set the microstep, as Pololu's table has it", () => {
    const table: [number, number, number, number][] = [
      [0, 0, 0, 1],
      [1, 0, 0, 2],
      [0, 1, 0, 4],
      [1, 1, 0, 8],
      [0, 0, 1, 16],
      [1, 0, 1, 32],
      [0, 1, 1, 32],
      [1, 1, 1, 32],
    ];
    for (const [m0, m1, m2, micro] of table) {
      expect(drv8825Microsteps(!!m0, !!m1, !!m2), `${m0}${m1}${m2}`).toBe(micro);
      const d = drv8825(make("drv8825", 5, { rst: 1, slp: 1, dir: 1, m0: m0 as Level, m1: m1 as Level, m2: m2 as Level }));
      steps(d, micro);
      expect(d.rotor!(0), `${m0}${m1}${m2}`).toBeCloseTo(1.8);
    }
  });

  it("a pulse train on STEP turns it at that rate", () => {
    const d = drv8825(make("drv8825", 5, { rst: 1, slp: 1, dir: 1 }));
    d.write("step", { kind: "pwm", freqHz: 200, duty: 0.5 }, 0);
    d.tick(1000, 1000);
    expect(d.rotor!(0)).toBeCloseTo(360);
  });
});

describe("photoresistor module", () => {
  it("S rises with the light, from 0 V to its own supply", () => {
    const d = photoresistor(make("photoresistor-ky018", 5));
    expect(d.scene).toEqual([{ id: "light", kind: "range", min: 0, max: 100, step: 1, value: 50, unit: "%" }]);
    for (const [light, v] of [[0, 0], [20, 1], [50, 2.5], [100, 5]] as const) {
      d.setScene("light", light);
      expect(d.readAnalog!("s", 0)).toBe(v);
    }
    expect(d.visual(0)).toEqual({ kind: "gauge", what: "light", percent: 100 });
    d.setScene("light", 400);
    expect(d.readAnalog!("s", 0)).toBe(5);
  });

  it("follows a 3.3 V supply, and gives nothing without power", () => {
    const d = photoresistor(make("photoresistor-ky018", 3.3));
    d.setScene("light", 100);
    expect(d.readAnalog!("s", 0)).toBe(3.3);
    expect(d.readAnalog!("vcc", 0)).toBeNull();
    expect(d.read("s", 0)).toBeNull();
    expect(photoresistor(make("photoresistor-ky018", null)).readAnalog!("s", 0)).toBeNull();
  });
});

describe("IR obstacle sensor", () => {
  it("S is high with a clear path and low while something is in range", () => {
    const d = irObstacle(make("ir-obstacle-ky032"));
    expect(d.scene).toEqual([{ id: "obstacle", kind: "toggle", value: false }]);
    expect(d.read("s", 0)).toBe(1);
    expect(d.visual(0)).toEqual({ kind: "obstacle", seen: false });
    d.setScene("obstacle", true);
    expect(d.read("s", 0)).toBe(0);
    expect(d.visual(0)).toEqual({ kind: "obstacle", seen: true });
    expect(d.read("en", 0)).toBeNull();
  });

  it("EN driven low switches detection off; high, or let go, switches it on again", () => {
    const d = irObstacle(make("ir-obstacle-ky032"));
    d.setScene("obstacle", true);
    d.write("en", lo, 0);
    expect(d.read("s", 0)).toBe(1);
    d.write("en", hi, 0);
    expect(d.read("s", 0)).toBe(0);
    d.write("en", lo, 0);
    d.write("en", { kind: "float" }, 0);
    expect(d.read("s", 0)).toBe(0);
  });
});

describe("capacitive soil moisture sensor", () => {
  it("AOUT falls from DFRobot's reading in air to its reading in water, whatever the supply", () => {
    const dry = (SOIL_DRY_COUNT * 5) / 1023;
    const wet = (SOIL_WET_COUNT * 5) / 1023;
    expect(dry).toBeCloseTo(2.54, 2);
    expect(wet).toBeCloseTo(1.27, 2);
    for (const supply of [3.3, 5]) {
      const d = soilMoisture(make("soil-moisture-capacitive", supply));
      d.setScene("moisture", 0);
      expect(d.readAnalog!("aout", 0)).toBeCloseTo(dry, 6);
      d.setScene("moisture", 100);
      expect(d.readAnalog!("aout", 0)).toBeCloseTo(wet, 6);
      d.setScene("moisture", 50);
      expect(d.readAnalog!("aout", 0)).toBeCloseTo((dry + wet) / 2, 6);
    }
  });

  it("never passes the part's 3.0 V, and gives nothing without power", () => {
    const top = resolvePins(getPart("soil-moisture-capacitive")!, {}).find((p) => p.id === "aout")!.logic as { value: number };
    for (let m = 0; m <= 100; m += 5) {
      expect(soilVolts(m)).toBeLessThanOrEqual(top.value);
      expect(soilVolts(m)).toBeGreaterThan(0);
    }
    expect(soilVolts(-20)).toBe(soilVolts(0));
    expect(soilVolts(300)).toBe(soilVolts(100));
    const off = soilMoisture(make("soil-moisture-capacitive", null));
    expect(off.readAnalog!("aout", 0)).toBeNull();
    expect(off.visual(0)).toEqual({ kind: "gauge", what: "moisture", percent: 30 });
  });
});

describe("the parts that share an older model", () => {
  const at = (type: string, charge: number) => {
    const d = power(make(type, null));
    d.setScene("charge", charge);
    return (d.visual(0) as { volts: number }).volts;
  };

  it("3S LiPo: 12.6 V full, 11.1 V at half, 9.9 V empty", () => {
    expect([at("lipo-3s", 100), at("lipo-3s", 50), at("lipo-3s", 0)]).toEqual([12.6, 11.1, 9.9]);
  });

  it("9 V battery: 9 V down to half, then to the 4.8 V its sheet discharges to", () => {
    expect([at("battery-9v", 100), at("battery-9v", 50), at("battery-9v", 0)]).toEqual([9, 9, 4.8]);
    expect(power(make("battery-9v", null)).scene.map((k) => k.id)).toEqual(["charge"]);
  });

  it("the MG90S is a hobby servo: 1 ms is 0°, 1.5 ms 90°, 2 ms 180°", () => {
    expect(DEVICE_FACTORIES.mg90s).toBe(servo);
    expect(SERVO_PULSE_US.mg90s).toEqual({ min: 1000, max: 2000 });
    const d = servo(make("mg90s"));
    for (const [us, angle] of [[1000, 0], [1500, 90], [2000, 180]] as const) {
      d.write("signal", { kind: "pwm", freqHz: 50, duty: (us / 1e6) * 50 }, 0);
      d.tick(2000, 2000);
      expect((d.visual(0) as { angle: number }).angle).toBeCloseTo(angle, 4);
    }
  });
});
