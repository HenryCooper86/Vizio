// What the segment displays share: reading a line of text as segment
// patterns and back, and the MAX7219's two ways of setting a digit. The
// patterns are Adafruit's LED Backpack library's (segmentFonts.ts): bit 0
// segment a to bit 6 segment g and bit 7 the decimal point for seven
// segments; bits 0 to 13 and bit 14 the point for fourteen.

import { FOURTEEN_SEG, SEVEN_SEG, fourteenSegOf, sevenSegOf } from "./segmentFonts";

export const SEVEN_POINT = 0x80;
export const FOURTEEN_POINT = 0x4000;

/**
 * A line of text as `count` cells, leftmost first: a `.` after a character
 * lights that character's point, and a line longer than the display keeps
 * its first characters.
 */
export function textCells(text: string, count: number, segments: 7 | 14): number[] {
  const cells: number[] = [];
  const point = segments === 7 ? SEVEN_POINT : FOURTEEN_POINT;
  for (const ch of String(text)) {
    if (ch === "." && cells.length > 0 && !(cells[cells.length - 1] & point)) {
      cells[cells.length - 1] |= point;
      continue;
    }
    if (cells.length >= count) break;
    cells.push(segments === 7 ? sevenSegOf(ch) : fourteenSegOf(ch));
  }
  while (cells.length < count) cells.push(0);
  return cells.slice(0, count);
}

const rank = (code: number) => (/[0-9A-Z]/.test(String.fromCharCode(code)) ? 0 : 1);

/** Cells read back as text (what a maker would call what is shown), a point as a `.` after its character; `?` where the font has no such pattern. */
export function cellsText(cells: readonly number[], segments: 7 | 14): string {
  const point = segments === 7 ? SEVEN_POINT : FOURTEEN_POINT;
  const font = segments === 7 ? SEVEN_SEG : FOURTEEN_SEG;
  const first = segments === 7 ? 32 : 0;
  let out = "";
  for (const cell of cells) {
    const bits = cell & ~point;
    // Several characters share a pattern (5 and S, 0 and O): the digits and capitals are the ones named.
    const match = (i: number) => font[i] === bits && (segments === 7 || i >= 32);
    const at = [...Array(font.length).keys()].filter(match).sort((a, b) => rank(a + first) - rank(b + first))[0] ?? -1;
    out += bits === 0 ? " " : at < 0 ? "?" : String.fromCharCode(at + first);
    if (cell & point) out += ".";
  }
  return out;
}

/** The MAX7219's no-decode byte (D7 point, D6 A, D5 B, D4 C, D3 D, D2 E, D1 F, D0 G; datasheet Table 6) as cell bits (bit 0 A .. bit 6 G, bit 7 the point). */
export function maxRawToCell(raw: number): number {
  const bit = (n: number, to: number) => ((raw >> n) & 1) << to;
  return bit(6, 0) | bit(5, 1) | bit(4, 2) | bit(3, 3) | bit(2, 4) | bit(1, 5) | bit(0, 6) | bit(7, 7);
}

/** The cell bits as a MAX7219 no-decode byte, for code that sets segments directly. */
export function cellToMaxRaw(cell: number): number {
  const bit = (n: number, to: number) => ((cell >> n) & 1) << to;
  return bit(0, 6) | bit(1, 5) | bit(2, 4) | bit(3, 3) | bit(4, 2) | bit(5, 1) | bit(6, 0) | bit(7, 7);
}

/** Code B (datasheet Table 5): 0-9, a dash, E, H, L, P and blank, as the lower nibble gives them; the point is D7. */
const CODE_B = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x40, 0x79, 0x76, 0x38, 0x73, 0x00];
export const codeBCell = (data: number): number => CODE_B[data & 0x0f] | (data & 0x80);

/** The Code B nibble for a character (digit, `-`, E, H, L, P, a space), or null when Code B cannot show it. */
export function codeBOf(ch: string): number | null {
  const at = "0123456789-EHLP ".indexOf(ch.toUpperCase());
  return at < 0 ? null : at;
}
