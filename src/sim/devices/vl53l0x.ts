// VL53L0X time-of-flight distance sensor (Adafruit's breakout) on I²C at 0x29
// (the part's description). The registers a driver needs for one range, from
// ST's VL53L0X API and the Pololu and Adafruit drivers built on it:
// - 0x00 SYSRANGE_START: writing 0x01 starts one measurement; the bit clears
//   when it is done (instantly here). Writing 0x02 starts back-to-back
//   measurements, which stay on until 0x00 is written.
// - 0x0B SYSTEM_INTERRUPT_CLEAR: writing it clears the interrupt status.
// - 0x13 RESULT_INTERRUPT_STATUS: reads non-zero (0x04, "new sample ready")
//   once a measurement is done; drivers wait for `& 0x07`.
// - 0x14 RESULT_RANGE_STATUS + 10 = 0x1E, 0x1F: the distance in mm, a
//   big-endian 16-bit word.
// - 0xC0 model ID reads 0xEE, 0xC2 revision ID reads 0x10.
// A real driver also writes a long initialisation sequence (tuning registers
// and calibration); every register above the read-only ones takes and keeps
// what is written so that sequence runs, but none of it changes the reading.
// One register in that sequence is chip-driven, so it is answered: 0x83 reads
// non-zero when it holds 0 (the SPAD-info wait loop in the Pololu driver ends).
//
// What is left out: the range status byte at 0x14 (it reads what was
// written, 0), signal-rate and ambient results, the SPAD map, the GPIO1
// interrupt output (the GPIO pin is not driven), timing budgets and the real
// chip's calibration and noise. SHDN low (driven by the board, or tied to
// ground) shuts the sensor down: it does not answer, and it loses its
// registers; released, it wakes with its power-on values.
//
// The world: one knob, the distance in mm. The knob's span is the
// simulation's own range, not a figure about the part: the catalog gives no
// range, so the console never presents it as one. A distance past the top of
// that span reads 8190, the value the VL53L0X API gives when it sees no
// target; there is no noise, so a reading is the knob's value.

import type { DeviceFactory, Drive, SceneKnob } from "../types";
import { VL53L0X_ADDRESS, VL53L0X_MODEL_ID, VL53L0X_NO_TARGET, VL53L0X_REG, VL53L0X_REVISION, VL53L0X_SIM_RANGE_MM } from "./vl53l0xMath";

export { VL53L0X_ADDRESS, VL53L0X_NO_TARGET, VL53L0X_REG, VL53L0X_SIM_RANGE_MM };

const READ_ONLY = new Set<number>([VL53L0X_REG.interruptStatus, VL53L0X_REG.modelId, VL53L0X_REG.modelId + 1, VL53L0X_REG.revision]);

export const vl53l0x: DeviceFactory = (ctx) => {
  let distance: number = VL53L0X_SIM_RANGE_MM.start;
  let regs = new Uint8Array(256);
  let pointer = 0;
  let continuous = false;
  let shdn = true; // the pin's level; an input the module pulls up, so open means awake
  let lastMm: number | null = null;

  const awake = () => shdn && ctx.fixedLevel("shdn") !== 0;
  const mm = () => (distance > VL53L0X_SIM_RANGE_MM.top ? VL53L0X_NO_TARGET : Math.round(distance));

  const powerOn = () => {
    regs = new Uint8Array(256);
    regs[VL53L0X_REG.modelId] = VL53L0X_MODEL_ID;
    regs[VL53L0X_REG.revision] = VL53L0X_REVISION;
    continuous = false;
    lastMm = null;
  };
  powerOn();

  /** One measurement into the result registers. */
  const measure = () => {
    const v = mm();
    regs[VL53L0X_REG.rangeMm] = v >> 8;
    regs[VL53L0X_REG.rangeMm + 1] = v & 0xff;
    regs[VL53L0X_REG.interruptStatus] = 0x04;
    lastMm = v === VL53L0X_NO_TARGET ? null : v;
  };

  const writeReg = (reg: number, value: number) => {
    const v = value & 0xff;
    if (reg === VL53L0X_REG.sysrangeStart) {
      continuous = (v & 0x02) !== 0;
      if (v & 0x03) measure();
      regs[reg] = continuous ? v & ~0x01 : v & ~0x01 & ~0x02;
      return;
    }
    if (reg === VL53L0X_REG.interruptClear) {
      regs[VL53L0X_REG.interruptStatus] = 0;
      return;
    }
    if (READ_ONLY.has(reg)) return;
    regs[reg] = v;
  };

  const readReg = (reg: number): number => {
    if (continuous && (reg === VL53L0X_REG.interruptStatus || reg === VL53L0X_REG.rangeMm || reg === VL53L0X_REG.rangeMm + 1)) measure();
    if (reg === 0x83 && regs[reg] === 0) return 0x01; // the chip answers a SPAD-info request by itself
    return regs[reg];
  };

  return {
    type: "vl53l0x",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      const r = VL53L0X_SIM_RANGE_MM;
      return [{ id: "distance", kind: "range", min: r.min, max: r.knobMax, step: r.step, value: distance, unit: "mm" }];
    },
    setScene(id, value) {
      if (id !== "distance" || typeof value !== "number" || !Number.isFinite(value)) return;
      distance = Math.min(VL53L0X_SIM_RANGE_MM.knobMax, Math.max(VL53L0X_SIM_RANGE_MM.min, value));
    },
    write(pin: string, drive: Drive) {
      if (pin !== "shdn") return;
      const high = drive.kind === "level" ? drive.level === 1 : true; // a float is the module's pull-up
      if (shdn && !high) powerOn(); // shutdown loses the registers
      shdn = high;
    },
    read: () => null,
    i2c: {
      address: VL53L0X_ADDRESS,
      present: awake,
      write(bytes) {
        if (!awake() || !bytes.length) return;
        pointer = bytes[0] & 0xff;
        for (const b of bytes.slice(1)) {
          writeReg(pointer, b);
          pointer = (pointer + 1) & 0xff;
        }
      },
      read(count, register) {
        if (!awake()) return [];
        if (register !== undefined) pointer = register & 0xff;
        const out: number[] = [];
        for (let i = 0; i < Math.min(count, 4096); i++) {
          out.push(readReg(pointer));
          pointer = (pointer + 1) & 0xff;
        }
        return out;
      },
    },
    tick() {},
    // The badge shows the last distance a driver measured, else what the knob says now.
    visual: () => ({ kind: "tof", distanceMm: awake() ? (lastMm ?? (mm() === VL53L0X_NO_TARGET ? null : mm())) : null }),
  };
};
