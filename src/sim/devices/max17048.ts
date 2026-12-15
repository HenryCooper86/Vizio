// MAX17048 LiPo fuel gauge (Adafruit's breakout, product 5580) on I²C at 0x36.
// Registers from the datasheet's Table 2 (see max17048Math.ts): VCELL (0x02,
// 78.125 µV a bit), SOC (0x04, 1 %/256), MODE, VERSION (0x001_), HIBRT,
// CONFIG (0x971C), VALRT, CRATE, VRESET/ID, STATUS (RI set at power-up) and
// CMD (0x5400 is a power-on reset). A write to a register keeps what it was
// given; a write to STATUS clears the bits written as 0 ("clear the RI bit").
// The world: the cell. Its volts are the live volts on the Bat net, and its
// charge is the 1S LiPo part's own `charge` knob when that part is what is
// wired there; any other source of volts gets the console's own curve.
// Left out: ModelGauge's learning (the percent follows the cell part's charge
// exactly), CRATE (reads 0), alerts (INT stays released) and hibernate.

import type { Device, DeviceFactory } from "../types";
import { MAX17048_ADDRESS, MAX17048_DEFAULTS, MAX17048_REG, percentFromVolts, socRegister, vcellRegister } from "./max17048Math";

export const max17048: DeviceFactory = (ctx) => {
  const regs = new Map<number, number>([
    [MAX17048_REG.mode, 0],
    [MAX17048_REG.hibrt, MAX17048_DEFAULTS.hibrt],
    [MAX17048_REG.config, MAX17048_DEFAULTS.config],
    [MAX17048_REG.valrt, MAX17048_DEFAULTS.valrt],
    [MAX17048_REG.status, MAX17048_DEFAULTS.status],
  ]);
  const cellPart = (d: Device) => {
    const v = d.visual(0);
    return v.kind === "power" && v.charge !== null;
  };
  const cell = () => {
    // A battery part on the Bat net says its own volts and charge; any other source gets the live net volts and the console's curve.
    const v = ctx.neighbour("bat", cellPart)?.device.visual(0);
    if (v && v.kind === "power" && v.charge !== null) return { volts: v.volts, percent: v.charge };
    const volts = ctx.netVolts?.("bat") ?? 0;
    return { volts, percent: percentFromVolts(volts) };
  };
  const word = (reg: number): number => {
    switch (reg) {
      case MAX17048_REG.vcell:
        return vcellRegister(cell().volts);
      case MAX17048_REG.soc:
        return socRegister(cell().percent);
      case MAX17048_REG.version:
        return MAX17048_DEFAULTS.version;
      case MAX17048_REG.crate:
        return 0;
      case MAX17048_REG.id:
        return 0x9600; // VRESET's default 0x96, the ID byte unprogrammed
      default:
        return regs.get(reg) ?? 0xffff;
    }
  };
  const byteAt = (addr: number): number => {
    const w = word(addr & ~1);
    return addr & 1 ? w & 0xff : (w >> 8) & 0xff;
  };
  let pointer: number = MAX17048_REG.vcell;
  return {
    type: "max17048-fuel-gauge",
    partId: ctx.partId,
    scene: [],
    setScene() {},
    write() {},
    read: () => null,
    i2c: {
      address: MAX17048_ADDRESS,
      write(bytes) {
        if (!bytes.length) return;
        pointer = bytes[0];
        if (bytes.length >= 3) {
          const value = (bytes[1] << 8) | bytes[2];
          if (pointer === MAX17048_REG.cmd) {
            if (value === 0x5400) regs.set(MAX17048_REG.status, MAX17048_DEFAULTS.status); // power-on reset
          } else if (pointer === MAX17048_REG.status) {
            regs.set(pointer, (regs.get(pointer) ?? 0) & value);
          } else if (regs.has(pointer)) {
            regs.set(pointer, value);
          }
        }
      },
      read(count, register) {
        if (register !== undefined) pointer = register;
        const out = Array.from({ length: Math.min(count, 256) }, (_, i) => byteAt(pointer + i));
        pointer += out.length;
        return out;
      },
    },
    tick() {},
    // The cell: its volts and percent, drawn as a rail with a charge.
    visual: () => {
      const c = cell();
      return { kind: "power", volts: Math.round(c.volts * 100) / 100, amps: 0, charge: Math.round(c.percent) };
    },
  };
};
