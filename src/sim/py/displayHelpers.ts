// The display helpers' simulated side, one copy for every scripted Python
// shell (R177): what `oled_text`, `lcd_text` and `matrix_rows` do to the
// device, whatever library the shell's printed source uses to do it.

import type { SimDevice } from "../types";
import { NONE, asInt, asStr, fn, parseArgs, str, type PyValue } from "./eval";

/** `oled_text(line1, line2='', line3='', line4='')` onto the SSD1306. */
export const oledTextNative = (oled: SimDevice): PyValue =>
  fn("oled_text", (a, k) => {
    const [l1, l2, l3, l4] = parseArgs("oled_text", a, k, ["line1", "line2", "line3", "line4"], 1);
    oled.device?.showText?.([l1, l2 ?? str(""), l3 ?? str(""), l4 ?? str("")].map((v) => asStr(v, "oled_text")));
    return NONE;
  });

/** `lcd_text(line1, line2='')` onto the 16x2 LCD. */
export const lcdTextNative = (lcd: SimDevice): PyValue =>
  fn("lcd_text", (a, k) => {
    const [l1, l2] = parseArgs("lcd_text", a, k, ["line1", "line2"], 1);
    lcd.device?.showText?.([l1, l2 ?? str("")].map((v) => asStr(v, "lcd_text")));
    return NONE;
  });

/** `matrix_rows(rows)` onto the MAX7219: the registers `matrixPython` shifts out, a packet at a time. */
export const matrixRowsNative = (matrix: SimDevice): PyValue =>
  fn("matrix_rows", (a, k) => {
    const [rows] = parseArgs("matrix_rows", a, k, ["rows"], 1);
    const bytes = rows && rows.k === "list" ? rows.v.map((v: PyValue) => asInt(v, "matrix_rows") & 0xff) : [];
    for (const [reg, value] of [[0x0f, 0], [0x09, 0], [0x0b, 7], [0x0a, 1], [0x0c, 1]]) matrix.device?.setRegister?.(reg, value);
    for (let row = 0; row < 8; row++) matrix.device?.setRegister?.(row + 1, bytes[row] ?? 0);
    return NONE;
  });
