// PCA9685 16-channel 12-bit PWM driver (Adafruit's servo board) on I²C at
// 0x40. Registers from NXP's "PCA9685 Product data sheet" (Rev. 4), 7.3; the
// arithmetic is in pca9685Math.ts.
// - MODE1 powers on 0x11 (SLEEP, ALLCALL). RESTART (bit 7) reads 1 after the
//   chip was put to sleep with a channel running; writing 1 clears it, 0 does
//   nothing; a write to a PWM register clears it too. EXTCLK (bit 6) is sticky
//   and kept, but the internal 25 MHz clock is what the outputs run from.
//   AI (bit 5): "the Control register is automatically incremented after a
//   read or write"; past 0x45 it points to MODE1, and 0xFA..0xFE roll over to
//   0. Without AI a multi-byte write keeps writing the same register.
// - MODE2 powers on 0x04: INVRT (bit 4) inverts the outputs while OE is low;
//   OUTNE[1:0] says what they do while OE is high (00 low, 01 high with the
//   totem pole, 1x high-impedance); OCH is kept (outputs change at once here).
// - LEDn_ON/OFF: 12-bit counts; bit 4 of ON_H is full on, bit 4 of OFF_H full
//   off (the power-on value), and full off "takes precedence". Bits 7:5 of
//   the H registers are read-only 0. Equal ON and OFF counts ("should never
//   be programmed with the same values") give no high time here.
// - ALL_LED_* (0xFA..0xFD) load every channel's register; they read 0.
// - PRE_SCALE (0xFE) powers on 0x1E; "Writes to PRE_SCALE register are
//   blocked when SLEEP bit is logic 0", and the hardware forces at least 3.
// - Registers 0x46..0xF9 and 0xFF (test mode) take no writes and read 0.
// While SLEEP is set the oscillator is off and every output is low (the
// power-on state; the data sheet: "No PWM control is possible when the
// oscillator is off"). The 500 µs the oscillator takes to start is not
// modelled. OE (pin `oe`): open or low enables the outputs (Adafruit's board
// pulls it low); driven high, the outputs follow OUTNE.
//
// Each output pushes its drive to the devices on its net, as a board pin does
// (a servo reads the pulse's width from a pwm drive): `simModel` builds the
// devices there because this chip is on the board's bus (servoDrivers.ts).

import { busAddress } from "./busAddress";
import type { Device, DeviceFactory, Drive, SceneKnob } from "../types";
import {
  FULL, MODE1, MODE1_POWER_ON, MODE2, MODE2_POWER_ON, PCA9685_ADDRESS, PRESCALE_MIN, PRESCALE_POWER_ON, REG, STEPS, freqOf, ledReg,
} from "./pca9685Math";

export const PCA9685_CHANNELS = 16;
/** The most bytes one read returns, whatever the code asks for. */
const READ_MAX = 4096;

const isLed = (reg: number) => reg >= REG.LED0 && reg <= REG.LAST_LED;
const isAllLed = (reg: number) => reg >= REG.ALL_LED && reg < REG.PRE_SCALE;
/** LEDn_ON_H and LEDn_OFF_H (and ALL_LED_*_H): bits 7:5 are read-only 0. */
const isHigh = (offset: number) => offset % 2 === 1;

export const pca9685: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  const regs = new Uint8Array(256);
  let restart = false;
  let pointer = 0;
  /** OE driven high (or tied to a supply): outputs disabled. */
  let oeHigh = ctx.fixedLevel("oe") === 1;

  const reset = () => {
    regs.fill(0);
    regs[REG.MODE1] = MODE1_POWER_ON;
    regs[REG.MODE2] = MODE2_POWER_ON;
    regs[0x05] = 0xe0; // ALLCALLADR: 1110 000X
    regs[0x02] = 0xe2; // SUBADR1..3 (7.3.6's defaults)
    regs[0x03] = 0xe4;
    regs[0x04] = 0xe8;
    for (let n = 0; n < PCA9685_CHANNELS; n++) regs[ledReg(n) + 3] = FULL;
    regs[REG.PRE_SCALE] = PRESCALE_POWER_ON;
  };
  reset();

  const asleep = () => (regs[REG.MODE1] & MODE1.SLEEP) !== 0;
  const counts = (lo: number, hi: number) => ((regs[hi] & 0x0f) << 8) | regs[lo];

  /** What output `n` puts on its pin right now. */
  const driveOf = (n: number): Drive => {
    const mode2 = regs[REG.MODE2];
    if (oeHigh) {
      const outne = mode2 & MODE2.OUTNE;
      if (outne === 0) return { kind: "level", level: 0 };
      if (outne === 1 && mode2 & MODE2.OUTDRV) return { kind: "level", level: 1 };
      return { kind: "float" };
    }
    const r = ledReg(n);
    let high: number; // 0..1 of the period
    if (asleep() || regs[r + 3] & FULL) high = 0;
    else if (regs[r + 1] & FULL) high = 1;
    else high = (((counts(r + 2, r + 3) - counts(r, r + 1)) % STEPS) + STEPS) % STEPS / STEPS;
    if (mode2 & MODE2.INVRT) high = 1 - high;
    if (high === 0 || high === 1) return { kind: "level", level: high };
    return { kind: "pwm", freqHz: freqOf(regs[REG.PRE_SCALE]), duty: high };
  };

  // What each output last pushed, so a register write moves only what changed.
  const pushed: string[] = Array.from({ length: PCA9685_CHANNELS }, () => JSON.stringify({ kind: "level", level: 0 }));
  const update = (t: number) => {
    for (let n = 0; n < PCA9685_CHANNELS; n++) {
      const d = driveOf(n);
      const key = JSON.stringify(d);
      if (key === pushed[n]) continue;
      pushed[n] = key;
      const seen = new Set<Device>();
      for (;;) {
        const found = ctx.neighbour(`pwm${n}`, (x) => !seen.has(x));
        if (!found) break;
        seen.add(found.device);
        found.device.write(found.pin, d, t);
      }
    }
  };

  const store = (reg: number, value: number) => {
    const v = value & 0xff;
    if (reg === REG.MODE1) {
      const wasAsleep = asleep();
      if (v & MODE1.RESTART) restart = false;
      regs[REG.MODE1] = (v & 0x7f) | (regs[REG.MODE1] & MODE1.EXTCLK);
      const running = Array.from({ length: PCA9685_CHANNELS }, (_, n) => !(regs[ledReg(n) + 3] & FULL)).some(Boolean);
      if (!wasAsleep && asleep() && running) restart = true;
    } else if (reg === REG.MODE2) regs[REG.MODE2] = v & 0x1f;
    else if (reg >= 0x02 && reg <= 0x05) regs[reg] = v & 0xfe; // bit 0 reads 0
    else if (isLed(reg)) {
      regs[reg] = isHigh(reg - REG.LED0) ? v & 0x1f : v;
      restart = false;
    } else if (isAllLed(reg)) {
      const offset = reg - REG.ALL_LED;
      for (let n = 0; n < PCA9685_CHANNELS; n++) regs[ledReg(n) + offset] = isHigh(offset) ? v & 0x1f : v;
      restart = false;
    } else if (reg === REG.PRE_SCALE) {
      if (asleep()) regs[REG.PRE_SCALE] = Math.max(PRESCALE_MIN, v);
    }
    // 0x46..0xF9 and 0xFF: not acknowledged / test mode; nothing is stored.
  };
  const load = (reg: number): number => {
    if (reg === REG.MODE1) return regs[REG.MODE1] | (restart ? MODE1.RESTART : 0);
    if (reg <= REG.LAST_LED || reg === REG.PRE_SCALE) return regs[reg];
    return 0;
  };
  /** The register after `reg` (auto-increment), or `reg` itself without AI. */
  const next = (reg: number): number => {
    if (!(regs[REG.MODE1] & MODE1.AI)) return reg;
    if (reg === REG.LAST_LED || reg >= REG.PRE_SCALE) return REG.MODE1;
    return reg + 1;
  };

  return {
    type: "pca9685",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive, t) {
      if (pin !== "oe") return;
      oeHigh = drive.kind === "level" && drive.level === 1;
      update(t);
    },
    read: () => null,
    i2c: {
      get address() {
        return at.now();
      },
      write(bytes, t) {
        if (!bytes.length) return;
        pointer = bytes[0] & 0xff;
        for (const b of bytes.slice(1)) {
          store(pointer, b);
          pointer = next(pointer);
        }
        update(t);
      },
      read(count, register) {
        if (register !== undefined) pointer = register & 0xff;
        const out: number[] = [];
        for (let i = 0; i < Math.min(count, READ_MAX); i++) {
          out.push(load(pointer));
          pointer = next(pointer);
        }
        return out;
      },
    },
    tick() {},
    visual: () => {
      const channels = Array.from({ length: PCA9685_CHANNELS }, (_, n) => {
        const d = driveOf(n);
        return d.kind === "pwm" ? d.duty : d.kind === "level" ? d.level : 0;
      });
      return { kind: "pwm", channels, freqHz: asleep() ? null : freqOf(regs[REG.PRE_SCALE]) };
    },
  };
};
