// Servos behind a PCA9685: listed through the driver, moved by what the chip
// is written over I²C, and blocked (with a reason) when the driver isn't ready.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { MODE1_RUN, MODE1_SETUP, SERVO_PRESCALE, countsFor, ledReg } from "./devices/pca9685Math";
import { simModel } from "./model";
import type { SimBoard } from "./types";

function arm(opts: { vcc?: boolean } = {}) {
  const b = builder();
  const esp = b.add("esp32-devkitc");
  const driver = b.add("pca9685");
  const s3 = b.add("sg90");
  const s7 = b.add("sg90");
  const pack = b.add("aa-pack-4", { cells: "nimh" });
  if (opts.vcc !== false) b.wire([driver, "vcc"], [esp, "3v3"]);
  b.wire([driver, "gnd"], [esp, "gnd1"]);
  b.wire([driver, "sda"], [esp, "gpio21"]);
  b.wire([driver, "scl"], [esp, "gpio22"]);
  b.wire([driver, "pwm3"], [s3, "signal"]);
  b.wire([driver, "pwm7"], [s7, "signal"]);
  for (const s of [s3, s7]) {
    b.wire([pack, "plus"], [s, "vplus"]);
    b.wire([pack, "minus"], [s, "gnd"]);
  }
  b.wire([pack, "minus"], [driver, "gnd"]);
  return { d: b.design, esp, driver, s3, s7 };
}

const model = (d: Design, id: string) => simModel(d, runChecks(d), id);
const angleOf = (m: SimBoard, id: string) => {
  const v = m.devices.find((x) => x.part.id === id)!.device!.visual(m.now());
  return v.kind === "servo" ? v.angle : NaN;
};
/** What a library does: 50 Hz written asleep, then awake, then the channel's ON/OFF counts. */
const wake = (m: SimBoard) => {
  const i2c = m.i2cDevice(0x40)!.i2c!;
  i2c.write([0x00, MODE1_SETUP], m.now());
  i2c.write([0xfe, SERVO_PRESCALE], m.now());
  i2c.write([0x00, MODE1_RUN], m.now());
  return i2c;
};
const pulse = (m: SimBoard, channel: number, us: number) => {
  const off = countsFor(us);
  m.i2cDevice(0x40)!.i2c!.write([ledReg(channel), 0, 0, off & 0xff, off >> 8], m.now());
};

describe("servos behind a PCA9685", () => {
  it("the design is clean: no warnings, every part ready", () => {
    const { d } = arm();
    const w = runChecks(d);
    expect(w.map((x) => x.what)).toEqual([]);
    expect(readyParts(d, w).size).toBe(d.parts.length);
  });

  it("lists the driver at 0x40 and the servos as simulated, reached through the driver's outputs", () => {
    const { d, esp, driver, s3, s7 } = arm();
    const m = model(d, esp);
    expect(m.i2cScan()).toEqual([0x40]);
    const at = (id: string) => m.devices.find((x) => x.part.id === id)!;
    expect(at(driver).why).toBeNull();
    expect(at(driver).device?.type).toBe("pca9685");
    for (const [id, output] of [[s3, "pwm3"], [s7, "pwm7"]]) {
      expect(at(id).why).toBeNull();
      expect(at(id).device).not.toBeNull();
      expect(at(id).pins).toEqual([]);
      expect(at(id).driven).toEqual([{ driver, output, devicePin: "signal" }]);
    }
    // Only the parts behind a driver carry `driven`.
    expect(at(driver).driven).toBeUndefined();
  });

  it("a servo turns to the angle its pulse means when the chip is written over I²C; another channel is independent", () => {
    const { d, esp, s3, s7 } = arm();
    const m = model(d, esp);
    expect(angleOf(m, s3)).toBe(90);
    // Asleep at power-on: counts written now (with auto-increment on) move nothing.
    m.i2cDevice(0x40)!.i2c!.write([0x00, MODE1_SETUP], m.now());
    pulse(m, 3, 1000);
    expect(angleOf(m, s3)).toBe(90);
    wake(m);
    // Waking runs what was written: 1000 µs is 0°.
    expect(angleOf(m, s3)).toBeCloseTo(0, 0);
    expect(angleOf(m, s7)).toBe(90);
    pulse(m, 3, 2000);
    expect(angleOf(m, s3)).toBeCloseTo(180, 0);
    pulse(m, 7, 1500);
    expect(angleOf(m, s7)).toBeCloseTo(90, 0);
    expect(angleOf(m, s3)).toBeCloseTo(180, 0);
    // The angle is what the chip's counts make at its real 50.03 Hz: 307 counts is 1498 µs.
    expect(angleOf(m, s7)).toBeCloseTo(((307 * 122) / 25 - 1000) * 0.18, 6);
    // The driver's badge shows the two running channels and the frequency.
    const v = m.visuals().get(m.devices.find((x) => x.part.type === "pca9685")!.part.id)!;
    expect(v.kind).toBe("pwm");
    if (v.kind === "pwm") {
      expect(v.channels.filter((c) => c > 0)).toHaveLength(2);
      expect(v.freqHz).toBeCloseTo(50.03, 2);
    }
  });

  it("asleep again, or with OE driven high, no pulses reach the servo: it holds where it was", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const driver = b.add("pca9685");
    const s = b.add("sg90");
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    b.wire([driver, "vcc"], [esp, "3v3"]);
    b.wire([driver, "gnd"], [esp, "gnd1"]);
    b.wire([driver, "sda"], [esp, "gpio21"]);
    b.wire([driver, "scl"], [esp, "gpio22"]);
    b.wire([driver, "oe"], [esp, "gpio4"]);
    b.wire([driver, "pwm0"], [s, "signal"]);
    b.wire([pack, "plus"], [s, "vplus"]);
    b.wire([pack, "minus"], [s, "gnd"]);
    b.wire([pack, "minus"], [driver, "gnd"]);
    const m = model(b.design, esp);
    expect(m.devices.find((x) => x.part.id === s)?.why).toBeNull();
    const i2c = wake(m);
    pulse(m, 0, 2000);
    expect(angleOf(m, s)).toBeCloseTo(180, 0);
    m.write("gpio4", { kind: "level", level: 1 }); // OE high: outputs off
    pulse(m, 0, 1000);
    expect(angleOf(m, s)).toBeCloseTo(180, 0);
    m.write("gpio4", { kind: "level", level: 0 });
    expect(angleOf(m, s)).toBeCloseTo(0, 0);
    i2c.write([0x00, MODE1_SETUP], m.now()); // back to sleep
    expect(i2c.read(1, 0x00, m.now())[0] & 0x80).toBe(0x80); // RESTART: it slept with a channel running
    pulse(m, 0, 1500);
    expect(angleOf(m, s)).toBeCloseTo(0, 0);
  });

  it("with the driver's VCC unwired the servos are listed, not simulated, and say why", () => {
    const { d, esp, driver, s3 } = arm({ vcc: false });
    const m = model(d, esp);
    const drv = m.devices.find((x) => x.part.id === driver)!;
    expect(drv.device).toBeNull();
    const sv = m.devices.find((x) => x.part.id === s3)!;
    expect(sv.device).toBeNull();
    expect(sv.why?.status).toBe("via-driver");
    expect(sv.why).toMatchObject({ driver });
    const what = (sv.why as { what: string | null }).what;
    const own = runChecks(d).find((w) => w.parts.includes(driver));
    expect(what).toBe(own?.what ?? null);
    expect(m.i2cScan()).toEqual([]);
  });

  it("a design without the part is unchanged: nothing carries `driven`, nothing is via a driver", () => {
    const d = obstacleCar();
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!;
    const m = model(d, uno.id);
    expect(m.devices.map((x) => x.part.type)).toEqual(["aa-pack-6", "hc-sr04", "l298n", "tt-gear-motor", "tt-gear-motor"]);
    for (const x of m.devices) {
      expect("driven" in x).toBe(false);
      expect(x.why).toBeNull();
    }
  });
});
