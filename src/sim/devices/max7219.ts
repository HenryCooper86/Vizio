// The MAX7219 behind an 8x8 LED matrix. "serial data at DIN, sent in 16-bit
// packets, is shifted into the internal 16-bit shift register with each
// rising edge of CLK regardless of the state of LOAD … latched into either
// the digit or control registers on the rising edge of LOAD/CS … D8–D11
// contain the register address. D0–D7 contain the data … The first received
// is D15" (datasheet). So pin writes from any code clock a packet in.
//
// "On initial power-up, all control registers are reset, the display is
// blanked, and the MAX7219/MAX7221 enter shutdown mode … it will initially be
// set to scan one digit" (datasheet): nothing shows until the code leaves
// shutdown (register 0xC bit 0) and sets the scan limit (0xB). Display test
// (0xF) lights every LED. The matrix is drawn with digit 0 as its top row and
// D7 at the left; how a real module's matrix is turned is its maker's choice.

import type { DeviceFactory, SceneKnob } from "../types";
import { valueOf } from "./drive";

export const MAX7219_ROWS = 8;
export const MAX7219_REG = { digit0: 0x1, decode: 0x9, intensity: 0xa, scanLimit: 0xb, shutdown: 0xc, test: 0xf } as const;

export const max7219: DeviceFactory = (ctx) => {
  const digits = new Array<number>(MAX7219_ROWS).fill(0);
  let shift = 0;
  let clk = false;
  let cs = false;
  let din = false;
  let running = false; // out of shutdown
  let scan = 0; // digits 0..scan are scanned
  let test = false;

  const latch = (packet: number) => {
    const address = (packet >> 8) & 0x0f;
    const data = packet & 0xff;
    if (address >= MAX7219_REG.digit0 && address < MAX7219_REG.digit0 + MAX7219_ROWS) digits[address - MAX7219_REG.digit0] = data;
    else if (address === MAX7219_REG.shutdown) running = (data & 1) === 1;
    else if (address === MAX7219_REG.scanLimit) scan = data & 0x07;
    else if (address === MAX7219_REG.test) test = (data & 1) === 1;
  };
  const rows = () => {
    if (test) return new Array<number>(MAX7219_ROWS).fill(0xff);
    return digits.map((d, i) => (running && i <= scan ? d : 0));
  };

  return {
    type: "max7219-matrix",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      const level = (valueOf(drive) ?? 0) >= 0.5;
      if (pin === "din") din = level;
      else if (pin === "clk") {
        if (level && !clk) shift = ((shift << 1) | (din ? 1 : 0)) & 0xffff;
        clk = level;
      } else if (pin === "cs") {
        if (level && !cs) latch(shift);
        cs = level;
      }
    },
    read: () => null,
    /** A whole packet at once, for a shell that mirrors what its sketch shifts out. */
    setRegister(address: number, data: number) {
      latch(((address & 0x0f) << 8) | (data & 0xff));
    },
    tick() {},
    visual: () => ({ kind: "matrix", rows: rows() }),
  };
};
