// BH1750 light sensor (the GY-302 module) on I²C. The protocol is ROHM's
// BH1750FVI technical note (No.11046EDT01, Rev.D), "Instruction Set
// Architecture" and the pages after it. There are no registers: a write is one
// opcode, a read is the 16-bit data register, high byte first.
// - 0x00 power down, 0x01 power on, 0x07 reset ("Reset Data register value.
//   Reset command is not acceptable in Power Down mode"; the data register's
//   initial and reset value is 0).
// - 0x10 / 0x11 / 0x13: continuous H-resolution (1 lx), H-resolution mode 2
//   (0.5 lx) and L-resolution (4 lx). 0x20 / 0x21 / 0x23: the same one time:
//   "It is automatically set to Power Down mode after measurement." A
//   measurement command works from power down ("'Power On' Command is
//   possible to omit").
// - 0100_0MMM and 011M_MMMM: the high three and low five bits of MTreg
//   (default 0100_0101 = 69, changeable 31..254). "Illuminance per 1 count =
//   1 / 1.2 * (69 / X)", and half of that in H-resolution mode 2, whose low
//   bit is 2^-1 (the note's example: 0x0012 gives (2^3 + 2^0) / 1.2 = 7.5 lx).
// - "Don't input the other opecode": any other byte is ignored, and so is
//   everything after the first byte of a write ("not able to accept plural
//   command without stop condition").
// The address: ADDR below 0.7 x VCC (or open) is 0x23; at 0.7 x VCC or more,
// 0x5C (ROHM; AZ-Delivery's data sheet for the GY-302 says the same).
//
// A read that carries a register (a repeated-start read, as smbus's block
// read does) first sends it as the opcode, as the wire does; the two result
// bytes follow, and any byte past them reads 0xFF, as an idle bus does.
//
// What is left out: a measurement is instant here (the note says up to 180 ms
// in H-resolution modes and 24 ms in L-resolution, and the data register keeps
// its old value until then), and the chip's dark count of up to 3 and its
// accuracy spread (0.96 to 1.44 times) are not modelled beyond half a count of
// noise on a lit sensor.
//
// The world: one knob, the light in lux. Its span is the simulation's own, not
// a figure about the part. The count is the knob run back through the note's
// formula, clamped to 16 bits.

import { busAddress } from "./busAddress";
import type { DeviceFactory, SceneKnob } from "../types";
import { BH1750_ADDRESS, BH1750_ADDRESS_HIGH, BH1750_COUNTS_PER_LUX, BH1750_MTREG, BH1750_OP, BH1750_SIM_LUX } from "./bh1750Math";

export { BH1750_ADDRESS, BH1750_ADDRESS_HIGH, BH1750_OP, BH1750_SIM_LUX };

const NOISE_COUNTS = 0.5;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

type Res = "high" | "high2" | "low";
const MEASURE: Record<number, { res: Res; once: boolean }> = {
  [BH1750_OP.contHigh]: { res: "high", once: false },
  [BH1750_OP.contHigh2]: { res: "high2", once: false },
  [BH1750_OP.contLow]: { res: "low", once: false },
  [BH1750_OP.onceHigh]: { res: "high", once: true },
  [BH1750_OP.onceHigh2]: { res: "high2", once: true },
  [BH1750_OP.onceLow]: { res: "low", once: true },
};

export const bh1750: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  let lux: number = BH1750_SIM_LUX.start;
  let powered = false; // the chip starts in power down
  let continuous = false;
  let res: Res = "high";
  let mtreg: number = BH1750_MTREG.default;
  let data = 0; // the 16-bit data register
  let sampledAt: number | null = null;

  /** One measurement of the light as the mode and MTreg now say, as a count. */
  const measure = (): number => {
    const seen = res === "low" ? Math.round(lux / 4) * 4 : lux; // "L-Resolution Mode Resolution 4 lx"
    const perLux = BH1750_COUNTS_PER_LUX * (mtreg / BH1750_MTREG.default) * (res === "high2" ? 2 : 1);
    const noise = seen > 0 ? (ctx.random() * 2 - 1) * NOISE_COUNTS : 0;
    return clamp(Math.round(seen * perLux + noise), 0, 0xffff);
  };

  const command = (op: number) => {
    op &= 0xff;
    const m = MEASURE[op];
    if (m) {
      powered = true;
      res = m.res;
      continuous = !m.once;
      data = measure();
      sampledAt = null;
      if (m.once) {
        powered = false; // one time: back to power down once the result is in
        continuous = false;
      }
    } else if (op === BH1750_OP.powerDown) {
      powered = false;
      continuous = false;
    } else if (op === BH1750_OP.powerOn) {
      powered = true;
    } else if (op === BH1750_OP.reset) {
      if (powered) data = 0;
    } else if ((op & 0xf8) === 0x40) {
      mtreg = clamp((mtreg & 0x1f) | ((op & 0x07) << 5), BH1750_MTREG.min, BH1750_MTREG.max);
    } else if ((op & 0xe0) === 0x60) {
      mtreg = clamp((mtreg & 0xe0) | (op & 0x1f), BH1750_MTREG.min, BH1750_MTREG.max);
    }
    // any other opcode: ignored
  };

  return {
    type: "bh1750",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      const r = BH1750_SIM_LUX;
      return [{ id: "illuminance", kind: "range", min: r.min, max: r.max, step: r.step, value: lux, unit: "lx" }];
    },
    setScene(id, value) {
      if (id !== "illuminance" || typeof value !== "number" || !Number.isFinite(value)) return;
      lux = clamp(value, BH1750_SIM_LUX.min, BH1750_SIM_LUX.max);
      sampledAt = null; // the next continuous read shows it; a one-time result already taken stays
    },
    write: at.write,
    read: () => null,
    i2c: {
      get address() {
        return at.now();
      },
      write(bytes) {
        if (bytes.length) command(bytes[0]);
      },
      read(count, register, t) {
        if (register !== undefined) command(register);
        if (continuous && sampledAt !== t) {
          sampledAt = t; // continuous mode takes one sample per moment, so a burst reads one sample
          data = measure();
        }
        const word = [(data >> 8) & 0xff, data & 0xff];
        return Array.from({ length: Math.min(count, 4096) }, (_, i) => word[i] ?? 0xff);
      },
    },
    tick() {},
    visual: () => ({ kind: "lux", lux }),
  };
};
