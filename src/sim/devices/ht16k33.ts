// The HT16K33 on Adafruit's 0.54" Quad Alphanumeric backpack: an I2C slave at
// 0x70 (jumpers A0 to A2 add 1, 2 and 4: "The default I2C address is 0x70").
// Holtek's data sheet: a write is an address byte (1110 A2 A1 A0 R/W) and then
// either a command or a display RAM address 0000 xxxx with the data bytes after
// it, "R/W address auto increment". The commands: 0x20 | S, "System set, 1: turn on
// system oscillator", 0x80 | B1 B0 D, "Display set, {D} 1: display on, {B1,B0} the
// blink rate", and 0xE0 | P3..P0, "ROW driver output pulse width", 1/16 to 16/16
// duty. The chip's 16 RAM bytes hold one 16-bit word a digit, low byte first (the
// way Adafruit's library writes its displaybuffer: byte 2n then 2n+1), whose bits are
// the segments (segmentFonts.ts). "At initial system power on, the System
// Oscillator is in the stop state", so nothing shows until the code turns the
// oscillator and the display on; the RAM powers up as garbage ("internal RAM
// powers up with garbage/random values", the library's own comment), which is
// taken as clear.

import { busAddress } from "./busAddress";
import type { DeviceFactory, SceneKnob } from "../types";
import { textCells } from "./digitsMath";

export const HT16K33_ADDRESS = 0x70;
export const ALPHA_DIGITS = 4;

export const ht16k33: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  const ram = new Array<number>(16).fill(0);
  let oscillator = false;
  let displayOn = false;
  let dim = 15;
  let pointer = 0;

  const command = (b: number) => {
    const top = b & 0xf0;
    if (top === 0x20) oscillator = (b & 1) === 1;
    else if (top === 0x80) displayOn = (b & 1) === 1;
    else if (top === 0xe0) dim = b & 0x0f;
  };

  return {
    type: "ht16k33-alphanumeric",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    i2c: {
      get address() {
        return at.now();
      },
      write(bytes) {
        if (bytes.length === 0) return;
        const first = bytes[0] & 0xff;
        if ((first & 0xf0) === 0x00) {
          pointer = first & 0x0f;
          for (const b of bytes.slice(1)) {
            ram[pointer] = b & 0xff;
            pointer = (pointer + 1) & 0x0f;
          }
        } else for (const b of bytes) command(b & 0xff);
      },
      read: (count) => new Array<number>(Math.min(4096, Math.max(0, count | 0))).fill(0),
    },
    showText(lines) {
      const cells = textCells(lines[0] ?? "", ALPHA_DIGITS, 14);
      cells.forEach((c, i) => {
        ram[2 * i] = c & 0xff;
        ram[2 * i + 1] = c >> 8;
      });
      oscillator = true;
      displayOn = true;
      dim = 15;
    },
    tick() {},
    visual: () => ({
      kind: "digits",
      cells: Array.from({ length: ALPHA_DIGITS }, (_, i) => ram[2 * i] | (ram[2 * i + 1] << 8)),
      segments: 14,
      level: oscillator && displayOn ? (dim + 1) / 16 : 0,
    }),
  };
};
