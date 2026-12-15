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
import { codeBCell, codeBOf, maxRawToCell } from "./digitsMath";

export const MAX7219_ROWS = 8;
export const MAX7219_REG = { digit0: 0x1, decode: 0x9, intensity: 0xa, scanLimit: 0xb, shutdown: 0xc, test: 0xf } as const;

/**
 * The chip's side of the three wires, shared by the 8x8 matrix module and the
 * 8-digit module: the packets, the digit registers, the decode mode (0x9, one
 * bit a digit: Code B or no decode), the intensity (0xA), the scan limit, the
 * shutdown and the display test.
 */
function createChip() {
  const digits = new Array<number>(MAX7219_ROWS).fill(0);
  let shift = 0;
  let clk = false;
  let cs = false;
  let din = false;
  let running = false; // out of shutdown
  let scan = 0; // digits 0..scan are scanned
  let test = false;
  let decode = 0;
  let intensity = 0;

  const latch = (packet: number) => {
    const address = (packet >> 8) & 0x0f;
    const data = packet & 0xff;
    if (address >= MAX7219_REG.digit0 && address < MAX7219_REG.digit0 + MAX7219_ROWS) digits[address - MAX7219_REG.digit0] = data;
    else if (address === MAX7219_REG.decode) decode = data;
    else if (address === MAX7219_REG.intensity) intensity = data & 0x0f;
    else if (address === MAX7219_REG.shutdown) running = (data & 1) === 1;
    else if (address === MAX7219_REG.scanLimit) scan = data & 0x07;
    else if (address === MAX7219_REG.test) test = (data & 1) === 1;
  };
  return {
    latch,
    write(pin: string, level: boolean) {
      if (pin === "din") din = level;
      else if (pin === "clk") {
        if (level && !clk) shift = ((shift << 1) | (din ? 1 : 0)) & 0xffff;
        clk = level;
      } else if (pin === "cs") {
        if (level && !cs) latch(shift);
        cs = level;
      }
    },
    /** What each digit register shows: its byte as a matrix row, 0 when scanned out or in shutdown, all on in display test. */
    rows(): number[] {
      if (test) return new Array<number>(MAX7219_ROWS).fill(0xff);
      return digits.map((d, i) => (running && i <= scan ? d : 0));
    },
    /** The eight digits as segment cells, digit 0 first: Code B decoded where the decode mode says, else the segment lines as wired. */
    cells(): number[] {
      // A digit the scan limit leaves out, or shutdown, is dark: Code B's 0 would otherwise show.
      return digits.map((d, i) => (test ? 0xff : !running || i > scan ? 0 : (decode >> i) & 1 ? codeBCell(d) : maxRawToCell(d)));
    },
    /** The intensity register's brightness, 1/32 of the peak current at 0 up to 31/32 ("scales the average segment current in 16 steps from a maximum of 31/32 down to 1/32"). */
    level: () => (running || test ? (intensity * 2 + 1) / 32 : 0),
  };
}

export const max7219: DeviceFactory = (ctx) => {
  const chip = createChip();
  return {
    type: "max7219-matrix",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      chip.write(pin, (valueOf(drive) ?? 0) >= 0.5);
    },
    read: () => null,
    /** A whole packet at once, for a shell that mirrors what its sketch shifts out. */
    setRegister(address: number, data: number) {
      chip.latch(((address & 0x0f) << 8) | (data & 0xff));
    },
    tick() {},
    visual: () => ({ kind: "matrix", rows: chip.rows() }),
  };
};

/**
 * The 8-digit 7-segment module: the same chip, its eight digit registers
 * driving eight digits. Digit 0 is the rightmost on the usual module (estimate:
 * the AZ-Delivery sheet gives no order; LedControl, the library most guides
 * use, counts digits from the right), so the visual lists the leftmost first.
 */
export const max7219Digits: DeviceFactory = (ctx) => {
  const chip = createChip();
  return {
    type: "max7219-digits",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      chip.write(pin, (valueOf(drive) ?? 0) >= 0.5);
    },
    read: () => null,
    setRegister(address: number, data: number) {
      chip.latch(((address & 0x0f) << 8) | (data & 0xff));
    },
    /** The text a library's print would show, rightmost digit last, set the way the sketches set it: Code B for every digit. */
    showText(lines) {
      const text = [...String(lines[0] ?? "")];
      const spots: number[] = [];
      for (const ch of text) {
        if (ch === "." && spots.length > 0 && !(spots[spots.length - 1] & 0x80)) spots[spots.length - 1] |= 0x80;
        else spots.push(codeBNibble(ch));
      }
      const shown = spots.slice(0, MAX7219_ROWS);
      for (const [reg, value] of [[MAX7219_REG.test, 0], [MAX7219_REG.decode, 0xff], [MAX7219_REG.scanLimit, 7], [MAX7219_REG.intensity, 1], [MAX7219_REG.shutdown, 1]]) chip.latch((reg << 8) | value);
      for (let i = 0; i < MAX7219_ROWS; i++) chip.latch(((MAX7219_REG.digit0 + i) << 8) | (shown[shown.length - 1 - i] ?? 0x0f));
    },
    tick() {},
    visual: () => ({ kind: "digits", cells: chip.cells().reverse(), segments: 7, level: chip.level() }),
  };
};

/** A character as Code B's lower nibble (blank where Code B has nothing for it). */
function codeBNibble(ch: string): number {
  return codeBOf(ch) ?? 0x0f;
}
