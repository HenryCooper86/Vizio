// The display helpers' simulated side, one copy for every scripted Python
// shell (R177): what `oled_text`, `lcd_text` and `matrix_rows` do to the
// device, whatever library the shell's printed source uses to do it; and the
// colour screens' `screen_start`, `screen_fill`, `screen_rect` and
// `screen_text` (R198), which send the steps of screenMath.ts that the
// printed source (screenCode.ts) sends as bytes.

import type { SimBoard, SimDevice } from "../types";
import { EPAPER_PATTERNS } from "../devices/epaper";
import { segmentText } from "../sketchText";
import { SCREEN_SPECS, fillSteps, isScreenType, rectSteps, startSteps, textSteps, type ScreenStep, type ScreenType } from "../devices/screenMath";
import { NONE, PyError, asInt, asStr, fn, parseArgs, str, toText, type PyValue } from "./eval";
import { setupPinOf } from "./common";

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

/** `tm1637_text(text)`, `digits_text(text)` and `alpha_text(text)`: the text as the code's own font lays it out, onto the segment display (R199). */
export const segmentTextNative = (name: string, display: SimDevice): PyValue =>
  fn(name, (a, k) => {
    const [text] = parseArgs(name, a, k, ["text"], 1);
    display.device?.showText?.([segmentText(asStr(text, name))]);
    return NONE;
  });

/** `epaper_show(pattern='stripes')`: reset, the whole picture into the RAM and a refresh, as the shown code clocks it out; BUSY stays high for the refresh. */
export const epaperShowNative = (epaper: SimDevice): PyValue =>
  fn("epaper_show", (a, k) => {
    const [pattern] = parseArgs("epaper_show", a, k, ["pattern"]);
    const name = pattern ? asStr(pattern, "epaper_show") : "stripes";
    if (!Object.hasOwn(EPAPER_PATTERNS, name)) throw new PyError("ValueError", "pattern is white, black, stripes or box");
    epaper.device?.drawPattern?.(name);
    return NONE;
  });
/** The first wired colour screen whose SPI and control lines (SCK, MOSI, CS, DC) are all wired, with its type. */
export function wiredScreen(board: SimBoard): { sd: SimDevice; type: ScreenType } | null {
  for (const sd of board.devices) {
    if (!isScreenType(sd.part.type)) continue;
    if ((sd.part.type === "sharp-memory-lcd-144x168" ? (["sck", "mosi", "cs"] as const) : (["sck", "mosi", "cs", "dc"] as const)).every((p) => setupPinOf(sd, p))) return { sd, type: sd.part.type };
  }
  return null;
}


/** `screen_start()`, `screen_fill(colour)`, `screen_rect(x, y, w, h, colour)` and `screen_text(text, x=0, y=0, colour=0xFFFF, background=0x0000)` onto a colour screen. */
export function screenNatives(board: SimBoard, sd: SimDevice, type: ScreenType): Record<string, PyValue> {
  const send = (steps: ScreenStep[]) => {
    for (const st of steps) if ("cmd" in st) sd.device?.screenCommand?.(st.cmd, st.data);
  };
  const rst = setupPinOf(sd, "rst");
  const backlight = SCREEN_SPECS[type].backlight;
  const bl = backlight ? setupPinOf(sd, backlight.pin) : null;
  return {
    screen_start: fn("screen_start", (a, k) => {
      parseArgs("screen_start", a, k, [], 0);
      // The printed source drives a wired backlight high when it makes the pin (the screen is dark until started either way).
      if (bl) board.write(bl.boardPin, { kind: "level", level: 1 });
      // The printed source pulses RST when it is wired, else sends the chip's soft reset.
      if (rst) {
        board.write(rst.boardPin, { kind: "level", level: 0 });
        board.write(rst.boardPin, { kind: "level", level: 1 });
      }
      send(startSteps(type, !rst, sd.device ?? undefined));
      return NONE;
    }),
    screen_fill: fn("screen_fill", (a, k) => {
      const [c] = parseArgs("screen_fill", a, k, ["colour"], 1);
      send(fillSteps(type, asInt(c, "colour") & 0xffff, sd.device ?? undefined));
      return NONE;
    }),
    screen_rect: fn("screen_rect", (a, k) => {
      const [x, y, w, h, c] = parseArgs("screen_rect", a, k, ["x", "y", "w", "h", "colour"], 5);
      send(rectSteps(type, asInt(x, "x"), asInt(y, "y"), asInt(w, "w"), asInt(h, "h"), asInt(c, "colour") & 0xffff, sd.device ?? undefined));
      return NONE;
    }),
    screen_text: fn("screen_text", (a, k) => {
      const [t, x, y, c, bg] = parseArgs("screen_text", a, k, ["text", "x", "y", "colour", "background"], 1);
      const ink = c ? asInt(c, "colour") & 0xffff : 0xffff;
      const paper = bg ? asInt(bg, "background") & 0xffff : 0;
      send(textSteps(type, toText(t ?? str("")), x ? asInt(x, "x") : 0, y ? asInt(y, "y") : 0, ink, paper, undefined, sd.device ?? undefined));
      return NONE;
    }),
  };
}
