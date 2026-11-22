// DS3231 real-time clock (Adafruit's breakout) on I²C, address 0x68 (fixed).
// Registers from Maxim's DS3231 data sheet (19-5170, Rev 10, 3/15), "Address
// Map" and the register descriptions; the calendar maths is ds3231Math.ts.
// - 00h-06h time and calendar, BCD. A write sets that field, and a write to the
//   seconds register restarts the second ("The countdown chain is reset
//   whenever the seconds register is written").
// - 07h-0Dh the two alarms: kept as written; they are not fired here.
// - 0Eh control, power-on 0x1C. CONV (bit 5) starts a temperature conversion
//   and is back to 0 when it ends; here that is instant, so it reads 0.
// - 0Fh status, power-on 0x88: OSF (bit 7) stays 1 until code writes it 0
//   ("This bit can only be written to logic 0"), EN32kHz (bit 3) is writable,
//   BSY reads 0 (a conversion is instant), the alarm flags stay 0 (the alarms
//   are not fired).
// - 10h aging offset, kept as written.
// - 11h/12h temperature, read only: a 10-bit two's complement count of 0.25 C,
//   the integer part in 11h and the two fraction bits in the top of 12h.
//   Here it follows the knob at once (the chip converts every 64 seconds).
// - The address pointer is set by a write's first byte, goes up after every
//   byte and wraps from 12h to 00h. "On an I2C START or address pointer
//   incrementing to location 00h, the current time is transferred to a second
//   set of registers": a read takes its time bytes from a copy made at its
//   start, and a new one when it wraps to 00h. An address past 12h is not
//   described: it reads 0xFF, as an idle bus does, and writes there are
//   ignored.
//
// The clock: at power-on it reads 2000-01-01 00:00:00 with OSF set (the data
// sheet leaves the registers undefined at first power; this is the
// simulation's choice) and then counts the simulation's own milliseconds
// (the `t` every call carries), never the wall clock. Writing the time
// registers sets it; a month's length, leap years and the century bit roll
// over as the chip does.

import type { DeviceFactory, SceneKnob } from "../types";
import {
  DS3231_ADDRESS, DS3231_DEGREES_PER_COUNT, DS3231_LAST_REG, DS3231_POR, DS3231_REG, DS3231_SIM_TEMP, DS3231_STATUS,
  POWER_ON_CLOCK, advanceClock, clockBytes, writeClockRegister, type RawClock,
} from "./ds3231Math";

export { DS3231_ADDRESS, DS3231_SIM_TEMP };

const READ_MAX = 4096;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** "YYYY-MM-DD HH:MM:SS" of a clock, in 24 hours (the visual and the tests). */
export function clockLabel(c: RawClock): string {
  return `${pad(2000 + c.year + 100 * c.century, 4)}-${pad(c.month)}-${pad(c.date)} ${pad(c.hour)}:${pad(c.minute)}:${pad(c.second)}`;
}

export const ds3231: DeviceFactory = (ctx) => {
  let temperature: number = DS3231_SIM_TEMP.start;
  let clock: RawClock = { ...POWER_ON_CLOCK };
  let syncedAt = 0; // the model's ms at which `clock` was last brought up to date, less the part of a second already counted
  const regs = new Uint8Array(DS3231_LAST_REG + 1); // 07h-10h live here; the time and the temperature are computed
  regs[DS3231_REG.control] = DS3231_POR.control;
  regs[DS3231_REG.status] = DS3231_POR.status;
  let pointer = 0;
  let latch: number[] = clockBytes(clock);

  /** Bring the clock up to the model's time `t`, whole seconds at a time. */
  const sync = (t: number) => {
    const whole = Math.floor((t - syncedAt) / 1000);
    if (whole >= 1) {
      clock = advanceClock(clock, whole);
      syncedAt += whole * 1000;
    }
  };

  const tempBytes = (): [number, number] => {
    const counts = Math.round(clamp(temperature, DS3231_SIM_TEMP.min, DS3231_SIM_TEMP.max) / DS3231_DEGREES_PER_COUNT);
    const word = counts & 0x3ff; // 10-bit two's complement
    return [(word >> 2) & 0xff, (word & 3) << 6];
  };

  const readReg = (reg: number): number => {
    if (reg < 7) return latch[reg];
    if (reg === DS3231_REG.tempHigh) return tempBytes()[0];
    if (reg === DS3231_REG.tempLow) return tempBytes()[1];
    if (reg > DS3231_LAST_REG) return 0xff;
    return regs[reg];
  };

  const writeReg = (reg: number, value: number, t: number) => {
    value &= 0xff;
    if (reg < 7) {
      sync(t);
      clock = writeClockRegister(clock, reg, value);
      if (reg === DS3231_REG.seconds) syncedAt = t; // the countdown chain restarts
    } else if (reg === DS3231_REG.control) {
      regs[reg] = value & ~0x20; // CONV: a conversion is over at once
    } else if (reg === DS3231_REG.status) {
      // OSF and the alarm flags can only be written to 0; EN32kHz is a plain bit.
      regs[reg] = (regs[reg] & value & DS3231_STATUS.osf) | (value & DS3231_STATUS.en32k);
    } else if (reg < DS3231_REG.tempHigh) {
      regs[reg] = value; // alarms and the aging offset
    }
    // 11h and 12h are read only, and nothing is past 12h
  };

  return {
    type: "ds3231",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      const r = DS3231_SIM_TEMP;
      return [{ id: "temperature", kind: "range", min: r.min, max: r.max, step: r.step, value: temperature, unit: "degC" }];
    },
    setScene(id, value) {
      if (id !== "temperature" || typeof value !== "number" || !Number.isFinite(value)) return;
      temperature = clamp(value, DS3231_SIM_TEMP.min, DS3231_SIM_TEMP.max);
    },
    write() {},
    read: () => null,
    i2c: {
      address: DS3231_ADDRESS,
      write(bytes, t) {
        if (!bytes.length) return;
        pointer = bytes[0] & 0xff;
        for (const b of bytes.slice(1)) {
          writeReg(pointer, b, t);
          pointer = pointer === DS3231_LAST_REG ? 0 : (pointer + 1) & 0xff;
        }
      },
      read(count, register, t) {
        if (register !== undefined) pointer = register & 0xff;
        sync(t);
        latch = clockBytes(clock); // a START copies the time
        const out: number[] = [];
        for (let i = 0; i < Math.min(count, READ_MAX); i++) {
          out.push(readReg(pointer));
          pointer = pointer === DS3231_LAST_REG ? 0 : (pointer + 1) & 0xff;
          if (pointer === 0) latch = clockBytes(clock); // wrapping to 00h copies it again (the clock has not moved within one moment)
        }
        return out;
      },
    },
    tick() {},
    visual(t) {
      sync(t);
      return { kind: "clock", text: clockLabel(clock) };
    },
  };
};
