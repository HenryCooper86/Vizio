// The 16x2 character LCD behind its I²C backpack: a PCF8574 at 0x27 ("most
// piggy-back modules are centered around PCF8574T … with a default slave
// address of 0x27", Handsontec) whose eight port bits are the display's lines
// as the backpack's reference circuit wires them: P0 RS, P1 R/W, P2 E, P3
// the backlight, P4–P7 the data lines D4–D7. Every byte written sets the
// port; a nibble is taken on the falling edge of E, as the HD44780 takes it,
// and two nibbles make a byte once the code has switched it to 4-bit mode.
// So a real driver's bytes (a sketch's, smbus's, MicroPython's) put text on
// it. The shells' own `showText` writes the two lines directly.
//
// Of the HD44780's instructions, the ones text needs are decoded: clear,
// home, display on/off, function set (4-bit) and set DDRAM address (line 1 at
// 0x00, line 2 at 0x40), then characters, the address counting up. Shifts,
// the cursor and custom characters are taken and not drawn.

import { busAddress } from "./busAddress";
import type { DeviceFactory, SceneKnob } from "../types";

export const LCD1602_ADDRESS = 0x27;
export const LCD_COLUMNS = 16;
export const LCD_ROWS = 2;

const RS = 0x01;
const E = 0x04;
const BACKLIGHT = 0x08;
/** The display's memory is 40 characters a line; the glass shows the first 16. */
const LINE_LENGTH = 40;
const LINE_2 = 0x40;

/** A character code as text: ASCII as it is, the two codes the A00 character set draws differently, a box for the rest. */
function glyph(code: number): string {
  if (code === 0x5c) return "¥";
  if (code === 0x7e) return "→";
  if (code === 0x7f) return "←";
  return code >= 0x20 && code <= 0x7d ? String.fromCharCode(code) : "▯";
}

export const lcd1602: DeviceFactory = (ctx) => {
  const at = busAddress(ctx);
  const blank = () => new Array<number>(LINE_LENGTH).fill(0x20);
  let ram = [blank(), blank()];
  let address = 0; // DDRAM address
  let toCgram = false; // data goes to a custom character, not the screen
  let fourBit = false;
  let high: number | null = null; // the first nibble of a byte, in 4-bit mode
  let displayOn = false;
  let port = 0;

  const command = (byte: number) => {
    if (byte & 0x80) {
      address = byte & 0x7f;
      toCgram = false;
    } else if (byte & 0x40) toCgram = true;
    else if (byte & 0x20) fourBit = (byte & 0x10) === 0;
    else if (byte & 0x10) return; // cursor or display shift: not drawn
    else if (byte & 0x08) displayOn = (byte & 0x04) !== 0;
    else if (byte & 0x04) return; // entry mode: the address counts up, as every library sets it
    else if (byte & 0x02) address = 0;
    else if (byte & 0x01) {
      ram = [blank(), blank()];
      address = 0;
    }
  };
  const data = (byte: number) => {
    if (toCgram) return;
    const row = address >= LINE_2 ? 1 : 0;
    const col = address - (row ? LINE_2 : 0);
    if (col < LINE_LENGTH) ram[row][col] = byte;
    address = (address + 1) & 0x7f;
  };
  const latch = (nibble: number, rs: boolean) => {
    if (!fourBit) {
      // Still in the 8-bit mode it powers up in: the four lines are the high half of an instruction.
      if (!rs) command(nibble << 4);
      return;
    }
    if (high === null) {
      high = nibble;
      return;
    }
    const byte = (high << 4) | nibble;
    high = null;
    if (rs) data(byte);
    else command(byte);
  };

  return {
    type: "lcd-1602-i2c",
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
        for (const b of bytes) {
          const next = b & 0xff;
          if (port & E && !(next & E)) latch(port >> 4, (port & RS) !== 0);
          port = next;
        }
      },
      // Reading the port gives back what was written: nothing on the display side drives it.
      read: (count) => new Array<number>(Math.min(4096, Math.max(0, count | 0))).fill(port),
    },
    showText(text) {
      const list: string[] = Array.isArray(text) ? text : String(text).split("\n");
      ram = [blank(), blank()];
      list.slice(0, LCD_ROWS).forEach((line, row) => {
        [...String(line)].slice(0, LCD_COLUMNS).forEach((ch, col) => {
          const code = ch.charCodeAt(0);
          ram[row][col] = code >= 0x20 && code <= 0x7d ? code : 0xff;
        });
      });
      address = 0;
      toCgram = false;
      fourBit = true;
      high = null;
      displayOn = true;
      port |= BACKLIGHT;
    },
    tick() {},
    // The screen shows text while the display is on; the backlight only lights it.
    visual: () => ({
      kind: "oled",
      lines: displayOn ? ram.map((row) => row.slice(0, LCD_COLUMNS).map(glyph).join("").replace(/\s+$/, "")) : [],
    }),
  };
};
