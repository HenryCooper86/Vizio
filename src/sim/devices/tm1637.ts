// The TM1637 behind a 4-digit display module (Seeed's Grove 4-Digit Display).
// Its two-wire interface "is not equal to I2C bus protocol totally because there
// is no slave address" (Titan Micro datasheet): "When CLK is a high level and DIO
// changes from high to low level, data input starts. When CLK is a high level and
// DIO changes from low level to high level, data input ends." Bytes go in low bit
// first on the rising edge of CLK, and "an answering signal ACK is generated
// inside the chip to lower the DIO pin at the failing edge of the 8th clock. DIO
// interface wire is released at the end of the 9th clock", which `read("dio")`
// answers (0 while the chip holds it low).
//
// A frame's first byte is a command, told by its top two bits: 01 data command
// (bit 2 set: fixed address, else the address adds up), 10 display control (bit 3
// on, bits 2..0 the pulse width 1/16, 2/16, 4/16, 10/16, 11/16, 12/16, 13/16,
// 14/16), 11 address command (C0H to C5H); the bytes after an address command are
// display data, two nibbles of segments per grid ("SEG1 to SEG8 are bits 0 to 7").
// Grids 1 to 4 are the module's four digits, left to right (estimate: the Seeed
// page gives no order for them; its library numbers the leftmost digit 0). The
// datasheet does not say what the display shows at power on; it is taken dark
// until the code sends a display control command with the on bit.

import type { DeviceFactory, SceneKnob } from "../types";
import { valueOf } from "./drive";
import { textCells } from "./digitsMath";

export const TM1637_DIGITS = 4;
/** The datasheet's pulse width of each setting, 1/16 up to 14/16. */
const PULSE = [1, 2, 4, 10, 11, 12, 13, 14];

export const tm1637: DeviceFactory = (ctx) => {
  const grids = new Array<number>(6).fill(0);
  let on = false;
  let pulse = 0;
  let fixed = false;
  let address = 0;
  let clk = true;
  let dio = true;
  let inFrame = false;
  let bits = 0; // clocked in so far in this byte
  let byte = 0;
  let index = 0; // the byte's place in its frame
  let addressed = false; // an address command came: the bytes after it are data
  let ackLow = false;

  const take = (value: number) => {
    if (index === 0) {
      const top = value & 0xc0;
      if (top === 0x40) fixed = (value & 0x04) !== 0;
      else if (top === 0x80) {
        on = (value & 0x08) !== 0;
        pulse = value & 0x07;
      } else if (top === 0xc0) {
        address = value & 0x0f;
        addressed = true;
      }
    } else if (addressed) {
      if (address < grids.length) grids[address] = value & 0xff;
      if (!fixed) address = (address + 1) & 0x0f;
    }
    index++;
  };
  const start = () => {
    inFrame = true;
    bits = 0;
    byte = 0;
    index = 0;
    addressed = false;
    ackLow = false;
  };

  return {
    type: "tm1637-display",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      const level = (valueOf(drive) ?? 1) >= 0.5;
      if (pin === "dio") {
        if (clk && level !== dio) {
          if (!level) start();
          else inFrame = false;
        }
        dio = level;
      } else if (pin === "clk") {
        if (level && !clk && inFrame && !ackLow) {
          if (bits < 8) {
            byte |= (dio ? 1 : 0) << bits;
            bits++;
          }
        } else if (!level && clk && inFrame) {
          if (bits === 8 && !ackLow) {
            take(byte);
            ackLow = true; // the 8th clock's falling edge: the chip pulls DIO low
          } else if (ackLow) {
            ackLow = false; // the 9th clock's falling edge: released
            bits = 0;
            byte = 0;
          }
        }
        clk = level;
      }
    },
    read: (pin) => (pin === "dio" && ackLow ? 0 : null),
    showText(lines) {
      const cells = textCells(lines[0] ?? "", TM1637_DIGITS, 7);
      cells.forEach((c, i) => (grids[i] = c));
      on = true;
      pulse = 7;
    },
    tick() {},
    visual: () => ({ kind: "digits", cells: grids.slice(0, TM1637_DIGITS), segments: 7, level: on ? PULSE[pulse] / 16 : 0 }),
  };
};
