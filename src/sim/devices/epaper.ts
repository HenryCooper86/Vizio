// The Waveshare 2.13inch e-Paper (V4): an SSD1680 behind four-wire SPI plus
// DC, RST and BUSY. Waveshare's wiki: "CS: Slave chip select signal, active at
// low level", "DC: write command (Command) when the level is low; write data
// (Data/parameter) when the level is high", "SPI mode 0" (data on the rising
// edge of CLK, most significant bit first). The SSD1680 data sheet (Rev 0.14):
// RES# "Active Low"; "BUSY: When Busy is High, the operation of the chip
// should not be interrupted, and command should not be sent", high "when
// Outputting display waveform" and during SW RESET ("During operation, BUSY
// pad will output high").
//
// The commands read here: 0x01 driver output control (3 bytes), 0x10 deep
// sleep (BUSY stays high; only a hardware reset wakes the chip), 0x11 data
// entry mode, 0x12 SW reset, 0x20 master activation, 0x22 display update
// control 2, 0x24 write RAM (BW: "Content of Write RAM(BW) = 1" is white, 0 is
// black), 0x26 write RAM (RED), 0x44/0x45 the RAM window and 0x4E/0x4F its
// counters. Every other command is taken, with its data bytes, and ignored.
// "RAM are unaffected" by a reset, and the panel keeps its picture without
// power: the picture shown changes only when a master activation's refresh
// ends. Waveshare's parameter table gives "Refresh time: 2s" ("the
// experimental results"), the time BUSY stays high for a refresh here; a SW
// reset holds BUSY for 10 ms, an estimate (no document gives it). The panel is
// 122 x 250 pixels, 16 bytes of 8 pixels a row (the last 6 bits unused).

import type { DeviceFactory, SceneKnob } from "../types";
import { valueOf } from "./drive";

export const EPAPER_WIDTH = 122;
export const EPAPER_HEIGHT = 250;
const ROW_BYTES = 16;
/** The RAM the chip has behind the panel: 176 sources (22 bytes) by 296 gates. */
const RAM_COLS = 22;
const RAM_ROWS = 296;
/** Waveshare: "Refresh time: 2s". */
export const EPAPER_REFRESH_MS = 2000;
/** Estimate: a SW reset's BUSY, which no document times. */
export const EPAPER_RESET_BUSY_MS = 10;
/** The visual's grid: the panel turned on its side, 5 x 5 pixels a cell. */
export const EPAPER_GRID = { cols: 50, rows: 25 } as const;

/** The pictures the shells can send by name; each gives the pixel (x 0..121, y 0..249) black or white. */
export const EPAPER_PATTERNS: Readonly<Record<string, (x: number, y: number) => boolean>> = {
  white: () => false,
  black: () => true,
  stripes: (x, y) => Math.floor(y / 10) % 2 === 0,
  box: (x, y) => x < 4 || y < 4 || x >= EPAPER_WIDTH - 4 || y >= EPAPER_HEIGHT - 4,
};

export const epaper: DeviceFactory = (ctx) => {
  const bw = new Uint8Array(RAM_COLS * RAM_ROWS).fill(0xff); // 1 = white
  let shown: Uint8Array = new Uint8Array(ROW_BYTES * EPAPER_HEIGHT).fill(0xff);
  let ink = new Array<number>(EPAPER_GRID.cols * EPAPER_GRID.rows).fill(0);
  let refreshes = 0;
  let busyUntil = -1; // model time (ms) BUSY goes low again
  let asleep = false;
  let pendingRefresh = false;
  let now = 0;

  let clk = false;
  let cs = true;
  let din = false;
  let dc = false;
  let rst = true;
  let shiftBits = 0;
  let shiftByte = 0;
  let command = -1;
  let dataIndex = 0;

  let xStart = 0;
  let xEnd = RAM_COLS - 1;
  let yStart = 0;
  let yEnd = RAM_ROWS - 1;
  let xAt = 0;
  let yAt = 0;
  const pending = { yLow: 0, window: [0, 0, 0, 0] as number[] };

  const busy = (t: number) => asleep || t < busyUntil;
  const settle = (t: number) => {
    now = t;
    if (busyUntil >= 0 && t >= busyUntil && pendingRefresh) {
      pendingRefresh = false;
      shown = snapshot();
      ink = grid(shown);
      refreshes++;
    }
  };
  const snapshot = () => {
    const out = new Uint8Array(ROW_BYTES * EPAPER_HEIGHT);
    for (let y = 0; y < EPAPER_HEIGHT; y++) for (let x = 0; x < ROW_BYTES; x++) out[y * ROW_BYTES + x] = bw[y * RAM_COLS + x];
    return out;
  };
  /** The picture as the visual's cells: the share of black in each 5 x 5 block, the panel's 250 rows across and its 122 columns down. */
  const grid = (frame: Uint8Array) => {
    const cells = new Array<number>(EPAPER_GRID.cols * EPAPER_GRID.rows).fill(0);
    for (let cy = 0; cy < EPAPER_GRID.rows; cy++)
      for (let cx = 0; cx < EPAPER_GRID.cols; cx++) {
        let black = 0;
        let total = 0;
        for (let dy = 0; dy < 5; dy++)
          for (let dx = 0; dx < 5; dx++) {
            const px = cy * 5 + dx; // panel column
            const py = cx * 5 + dy; // panel row
            if (px >= EPAPER_WIDTH || py >= EPAPER_HEIGHT) continue;
            total++;
            if (((frame[py * ROW_BYTES + (px >> 3)] >> (7 - (px & 7))) & 1) === 0) black++;
          }
        cells[cy * EPAPER_GRID.cols + cx] = total ? Math.round((black / total) * 100) / 100 : 0;
      }
    return cells;
  };

  const startRefresh = () => {
    busyUntil = now + EPAPER_REFRESH_MS;
    pendingRefresh = true;
  };
  const hardReset = () => {
    asleep = false;
    command = -1;
    xStart = 0;
    xEnd = RAM_COLS - 1;
    yStart = 0;
    yEnd = RAM_ROWS - 1;
  };

  const onCommand = (c: number) => {
    command = c;
    dataIndex = 0;
    if (c === 0x12) busyUntil = now + EPAPER_RESET_BUSY_MS; // SW reset
    else if (c === 0x20) startRefresh();
  };
  const onData = (b: number) => {
    const i = dataIndex++;
    switch (command) {
      case 0x10:
        asleep = (b & 3) !== 0;
        break;
      case 0x44:
        if (i === 0) xStart = Math.min(b, RAM_COLS - 1);
        else if (i === 1) xEnd = Math.min(b, RAM_COLS - 1);
        break;
      case 0x45:
        if (i === 0) pending.yLow = b;
        else if (i === 1) yStart = Math.min(pending.yLow | ((b & 1) << 8), RAM_ROWS - 1);
        else if (i === 2) pending.yLow = b;
        else if (i === 3) yEnd = Math.min(pending.yLow | ((b & 1) << 8), RAM_ROWS - 1);
        break;
      case 0x4e:
        if (i === 0) xAt = Math.min(b, RAM_COLS - 1);
        break;
      case 0x4f:
        if (i === 0) pending.yLow = b;
        else if (i === 1) yAt = Math.min(pending.yLow | ((b & 1) << 8), RAM_ROWS - 1);
        break;
      case 0x24:
        bw[yAt * RAM_COLS + xAt] = b;
        xAt++;
        if (xAt > xEnd) {
          xAt = xStart;
          yAt++;
          if (yAt > yEnd) yAt = yStart;
        }
        break;
      default:
        break;
    }
  };

  const clockIn = (t: number) => {
    // SPI mode 0, most significant bit first, while CS is low.
    shiftByte = ((shiftByte << 1) | (din ? 1 : 0)) & 0xff;
    shiftBits++;
    if (shiftBits === 8) {
      shiftBits = 0;
      settle(t);
      if (busy(t)) return; // "command should not be sent" while BUSY is high: dropped
      if (dc) onData(shiftByte);
      else onCommand(shiftByte);
    }
  };

  return {
    type: "epaper-2in13-v4",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive, t) {
      const level = (valueOf(drive) ?? 0) >= 0.5;
      settle(t);
      if (pin === "din") din = level;
      else if (pin === "dc") dc = level;
      else if (pin === "cs") {
        if (level && !cs) shiftBits = 0;
        cs = level;
      } else if (pin === "rst") {
        if (!level && rst) hardReset(); // RES# is active low
        rst = level;
      } else if (pin === "clk") {
        if (level && !clk && !cs && rst) clockIn(t);
        clk = level;
      }
    },
    read: (pin, t) => {
      if (pin !== "busy") return null;
      settle(t);
      return busy(t) ? 1 : 0;
    },
    /** A whole picture by name, as the code that clocks one out would send it: reset, clear, write the frame, refresh. */
    drawPattern(name) {
      const on = EPAPER_PATTERNS[name] ?? EPAPER_PATTERNS.white;
      hardReset();
      xAt = 0;
      yAt = 0;
      for (let y = 0; y < EPAPER_HEIGHT; y++)
        for (let xb = 0; xb < ROW_BYTES; xb++) {
          let v = 0xff;
          for (let bit = 0; bit < 8; bit++) {
            const x = xb * 8 + bit;
            if (x < EPAPER_WIDTH && on(x, y)) v &= ~(0x80 >> bit);
          }
          bw[y * RAM_COLS + xb] = v;
        }
      startRefresh();
    },
    tick(_dt, t) {
      settle(t);
    },
    visual: (t) => {
      settle(t);
      return { kind: "epaper", busy: busy(t), cols: EPAPER_GRID.cols, ink, refreshes };
    },
  };
};
