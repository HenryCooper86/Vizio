// MPU-6050 (GY-521) on I²C. Registers from InvenSense's "MPU-6000 and
// MPU-6050 Register Map and Descriptions" Rev 4.2
// (https://invensense.tdk.com/wp-content/uploads/2015/02/MPU-6000-Register-Map1.pdf):
// - 0x1B GYRO_CONFIG, FS_SEL bits 4:3: ±250, ±500, ±1000, ±2000 °/s at 131,
//   65.5, 32.8, 16.4 LSB/°/s.
// - 0x1C ACCEL_CONFIG, AFS_SEL bits 4:3: ±2, ±4, ±8, ±16 g at 16384, 8192,
//   4096, 2048 LSB/g.
// - 0x3B–0x40 ACCEL_XOUT_H … ACCEL_ZOUT_L, 0x41–0x42 TEMP_OUT_H/L, 0x43–0x48
//   GYRO_XOUT_H … GYRO_ZOUT_L: 16-bit two's complement, high byte first.
// - "Temperature in degrees C = (TEMP_OUT Register Value as a signed
//   quantity)/340 + 36.53".
// - 0x6B PWR_MGMT_1: DEVICE_RESET bit 7, SLEEP bit 6. 0x75 WHO_AM_I: 0x68.
// - "The reset value is 0x00 for all registers other than the registers
//   below. Register 107: 0x40. Register 117: 0x68." So the chip starts asleep;
//   while it sleeps the data registers keep their last values (0 from reset).
// The address: "AD0 picks the I²C address, 0x68 or 0x69" (the def, from the
// Playground); AD0 tied to a supply gives 0x69.
//
// The readings: gravity split by the scene's pitch and roll, plus ±0.02 g of
// noise; the gyro at rest, ±1 °/s of noise; 25 °C. Made up, not measured.

import { busAddress } from "./busAddress";
import type { DeviceFactory, SceneKnob } from "../types";

/** The most bytes one read returns, whatever the code asks for. */
const READ_MAX = 4096;

export const MPU6050_ADDRESS = 0x68;
const GYRO_CONFIG = 0x1b;
const ACCEL_CONFIG = 0x1c;
const DATA_FIRST = 0x3b;
const DATA_LAST = 0x48;
const PWR_MGMT_1 = 0x6b;
const WHO_AM_I = 0x75;
const ACCEL_LSB = [16384, 8192, 4096, 2048];
const GYRO_LSB = [131, 65.5, 32.8, 16.4];
const TEMP_C = 25;
const ACCEL_NOISE_G = 0.02;
const GYRO_NOISE_DPS = 1;

const int16 = (v: number) => Math.min(32767, Math.max(-32768, Math.round(v)));
const rad = (deg: number) => (deg * Math.PI) / 180;

function resetRegs(): Uint8Array {
  const r = new Uint8Array(128);
  r[PWR_MGMT_1] = 0x40;
  r[WHO_AM_I] = 0x68;
  return r;
}

export const mpu6050: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  let pitch = 0;
  let roll = 0;
  let regs = resetRegs();
  let pointer = 0;
  let data = new Array<number>(DATA_LAST - DATA_FIRST + 1).fill(0);
  let sampledAt: number | null = null;

  const asleep = () => (regs[PWR_MGMT_1] & 0x40) !== 0;
  const noise = (span: number) => (ctx.random() * 2 - 1) * span;

  /** The 14 data bytes at time t: one sample per moment, so a burst reads one sample. */
  const sample = (t: number) => {
    if (asleep() || sampledAt === t) return data;
    sampledAt = t;
    const p = rad(pitch);
    const r = rad(roll);
    const g = [-Math.sin(p), Math.sin(r) * Math.cos(p), Math.cos(r) * Math.cos(p)].map((v) => v + noise(ACCEL_NOISE_G));
    const w = [0, 0, 0].map(() => noise(GYRO_NOISE_DPS));
    const aLsb = ACCEL_LSB[(regs[ACCEL_CONFIG] >> 3) & 3];
    const gLsb = GYRO_LSB[(regs[GYRO_CONFIG] >> 3) & 3];
    // TEMP_OUT = (°C − 36.53) × 340, the datasheet formula turned round.
    const words = [...g.map((v) => v * aLsb), (TEMP_C - 36.53) * 340, ...w.map((v) => v * gLsb)].map(int16);
    data = words.flatMap((v) => [(v >> 8) & 0xff, v & 0xff]);
    return data;
  };

  const writeReg = (reg: number, value: number) => {
    if ((reg >= DATA_FIRST && reg <= DATA_LAST) || reg === WHO_AM_I) return; // read-only
    sampledAt = null; // a new range or wake-up shows in the very next read
    if (reg === PWR_MGMT_1 && value & 0x80) {
      regs = resetRegs(); // DEVICE_RESET: back to the reset values, asleep
      return;
    }
    regs[reg] = value & 0xff;
  };

  return {
    type: "mpu6050-gy521",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [
        { id: "pitch", kind: "range", min: -90, max: 90, step: 1, value: pitch, unit: "deg" },
        { id: "roll", kind: "range", min: -90, max: 90, step: 1, value: roll, unit: "deg" },
      ];
    },
    setScene(id, value) {
      if (typeof value !== "number" || !Number.isFinite(value)) return;
      const v = Math.min(90, Math.max(-90, value));
      sampledAt = null;
      if (id === "pitch") pitch = v;
      else if (id === "roll") roll = v;
    },
    write: at.write,
    read: () => null,
    i2c: {
      get address() {
        return at.now();
      },
      write(bytes) {
        if (!bytes.length) return;
        pointer = bytes[0] & 0x7f;
        for (const b of bytes.slice(1)) {
          writeReg(pointer, b);
          pointer = (pointer + 1) & 0x7f;
        }
      },
      read(count, register, t) {
        if (register !== undefined) pointer = register & 0x7f;
        const d = sample(t);
        const out: number[] = [];
        for (let i = 0; i < Math.min(count, READ_MAX); i++) {
          out.push(pointer >= DATA_FIRST && pointer <= DATA_LAST ? d[pointer - DATA_FIRST] : regs[pointer]);
          pointer = (pointer + 1) & 0x7f;
        }
        return out;
      },
    },
    tick() {},
    visual: () => ({ kind: "imu", pitch, roll }),
  };
};
