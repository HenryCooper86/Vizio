// The Sharp Memory LCD breakout's screen (R204): a 144 x 168 one-bit memory
// LCD, LS013B7DH05, written a line at a time over a clocked-in bit stream.
//
//   SCS is ACTIVE HIGH ("this display is weird in that _cs is active HIGH not
//   LOW like every other SPI device", Adafruit's library). While it is high
//   the chip reads SI on SCLK's rising edges, SPI mode 0, bit by bit in the
//   order the datasheet draws them:
//     mode byte   M0 M1 M2 + five dummy bits (M0 = 1 updates data, M2 = 1
//                 clears the memory to white, M1 is the VCOM flag)
//     per line    eight address bits AG0..AG7 (the line number, 1 to 168,
//                 lowest bit first), 144 data bits D1..D144 (D1 the left
//                 pixel, 1 white), then sixteen clocks: eight dummy bits and,
//                 when another line follows, its address
//     a line reaches the memory when its sixteen "data transfer" clocks have
//     run ("Data transfer period (8ck(Dummy)+8ck(Address)=16ck)"); when SCS
//     falls first it is lost, and "When SCS becomes L, M0 and M2 are cleared".
//   M0 and M2 low is the display mode: the memory is kept as it is.
//   DISP low shows white and keeps the memory ("the display ON/OFF signal is
//   only for display"); on the breakout it is pulled up to 3.3 V.
//
// Bytes reach it as the bits they carry, MSB first: bit by bit from SCK and
// MOSI, a whole buffer through `spiWrite` (the board's SPI port, MSB first,
// while CS is high), or a transaction at a time from a scripted shell
// (`screenCommand`: the mode byte, then the rest). The program sends each
// line's address with its bits turned end for end for that reason.
//
// VCOM: the glass must be driven with an alternating polarity; the library
// toggles the M1 flag with every write. Not modelled, and said so: the
// picture does not fade if it is not toggled, and EXTCOMIN (EIN) is not read.

import type { DeviceFactory, Drive, SimVisual } from "../types";
import { valueOf } from "./drive";
import { SCREEN_SPECS, SHARP } from "./screenMath";

/** The colours the glass shows for a 1 bit (reflective, matt silver) and a 0 bit (dark), RGB565. */
export const SHARP_WHITE = 0xd6ba;
export const SHARP_BLACK = 0x2104;

export const sharpScreen: DeviceFactory = (ctx) => {
  const spec = SCREEN_SPECS["sharp-memory-lcd-144x168"];
  const { width, height } = spec;
  const memory = new Uint8Array(width * height).fill(1); // one bit a pixel, the datasheet's order
  const pixels = new Uint16Array(width * height).fill(SHARP_WHITE);
  let version = 0;
  let dirty = false;

  let cs = 0;
  let disp = true; // pulled up on the board
  let sck = 0;
  let mosi = 0;
  // The bit stream: where it is in the mode byte or a line.
  let phase: "mode" | "address" | "data" | "transfer" | "ignore" = "mode";
  let count = 0;
  let mode = 0; // M0 M1 M2 as they came: bits 0..2
  let address = 0;
  let next = 0; // the address bits that arrive during a transfer
  let line: number[] = [];

  const stop = () => {
    // "When SCS becomes L, M0 and M2 are cleared": whatever was half sent is gone.
    phase = "mode";
    count = 0;
    mode = 0;
    line = [];
    address = 0;
    next = 0;
  };
  const show = () => {
    const white = !disp;
    for (let i = 0; i < memory.length; i++) {
      const c = white || memory[i] ? SHARP_WHITE : SHARP_BLACK;
      if (pixels[i] !== c) {
        pixels[i] = c;
        dirty = true;
      }
    }
  };
  const bit = (b: number) => {
    switch (phase) {
      case "mode":
        if (count < 3) mode |= b << count;
        if (++count === 8) {
          count = 0;
          if (mode & 4) {
            memory.fill(1); // M2: all clear writes white
            show();
            phase = "ignore";
          } else phase = mode & 1 ? "address" : "ignore";
        }
        break;
      case "address":
        address |= b << count;
        if (++count === 8) {
          count = 0;
          line = [];
          phase = "data";
        }
        break;
      case "data":
        line.push(b);
        if (line.length === width) {
          count = 0;
          phase = "transfer";
        }
        break;
      case "transfer":
        // Eight dummy bits, then (for a next line) its address: the line is written once all sixteen have run.
        count++;
        if (count > 8) next |= b << (count - 9);
        if (count === 16) {
          if (address >= 1 && address <= height) memory.set(line, (address - 1) * width);
          show();
          address = next;
          next = 0;
          count = 0;
          phase = "data";
          line = [];
        }
        break;
      case "ignore":
        break;
    }
  };
  const clock = bit;
  const feedByte = (v: number) => {
    for (let i = 7; i >= 0; i--) clock((v >> i) & 1);
  };
  const touched = () => {
    if (!dirty) return;
    dirty = false;
    version++;
  };
  const level = (d: Drive) => (valueOf(d) ?? 0) >= 0.5;

  return {
    type: "sharp-memory-lcd-144x168",
    partId: ctx.partId,
    get scene() {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      // A released CS is not selected; a released DISP is high (the board's pull-up).
      const high = drive.kind === "float" ? pin === "disp" : level(drive);
      if (pin === "cs") {
        const was = cs;
        cs = high ? 1 : 0;
        if (was && !cs) stop();
      } else if (pin === "mosi") mosi = high ? 1 : 0;
      else if (pin === "disp") {
        if (disp !== high) {
          disp = high;
          show();
          touched();
        }
      } else if (pin === "sck") {
        const rising = high && !sck;
        sck = high ? 1 : 0;
        if (rising && cs) {
          clock(mosi);
          touched();
        }
      }
    },
    read: () => null,
    spiWrite(bytes) {
      if (!cs) return;
      for (let i = 0; i < bytes.length; i++) feedByte(bytes[i] & 0xff);
      touched();
    },
    screenCommand(c, bytes) {
      // One CS-high transaction: the mode byte, then the rest.
      stop();
      feedByte(c & 0xff);
      for (let i = 0; i < bytes.length; i++) feedByte(bytes[i] & 0xff);
      stop();
      touched();
    },
    tick() {},
    visual: (): SimVisual => ({ kind: "screen", width, height, round: false, light: 1, pixels, version }),
  };
};

export { SHARP };
