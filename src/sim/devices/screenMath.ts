// The SPI colour screens (R198), the one copy of what a host sends them and
// what each controller makes of it. The device model (spiScreen.ts) decodes
// these bytes; the Serial Monitor shell and the scripted Python helpers send
// them through `Device.screenCommand`; the console sketch, the starter
// program and the Python helper source carry the same tables and steps as
// code (screenCode.ts). Nothing here is a figure about a part: the catalog
// holds those.
//
// Two command sets. The ST7735R, ST7789, GC9A01 and ILI9341 take MIPI DCS
// style commands: "D/CX='0': command data", "D/CX='1': display data or
// parameter" (ST7735R datasheet V0.2,
// https://cdn-shop.adafruit.com/datasheets/ST7735R_V0.2.pdf; the ILI9341's
// "When DCX = '0', command is selected", https://cdn-shop.adafruit.com/datasheets/ILI9341.pdf),
// CASET 2Ah and RASET 2Bh take a start and an end, two bytes each, and RAMWR
// 2Ch the pixels; nothing shows until SLPOUT 11h and DISPON 29h. The SSD1351
// has its own: Set Column 15h and Set Row 75h (a start and an end, a byte
// each), Write RAM 5Ch ("data entries will be written into the display RAM
// until another command is written"), Sleep mode off AFh, and Command Lock
// FDh ("FDh 16h … will not respond to any newly-entered command (except FDh
// 12h)"), from the SSD1351 datasheet Rev 1.3,
// https://cdn-shop.adafruit.com/datasheets/SSD1351-Revision+1.3.pdf.

/** The five screens' part types. */
export const SCREEN_TYPES = ["st7735r-tft-128x160", "st7789-tft-240x240", "gc9a01-tft-round", "ili9341-tft-touch", "ssd1351-oled-128x128", "ssd1331-oled-96x64", "sharp-memory-lcd-144x168"] as const;
export type ScreenType = (typeof SCREEN_TYPES)[number];
export const isScreenType = (type: string): type is ScreenType => (SCREEN_TYPES as readonly string[]).includes(type);

export type ScreenSpec = {
  /** "dcs": MIPI DCS commands; "ssd1351" and "ssd1331": the Solomon chips' own (the SSD1331 takes its parameters with DC low and has no write command, R204); "sharp": the Sharp Memory LCD's line protocol (CS active high, no DC). */
  protocol: "dcs" | "ssd1351" | "ssd1331" | "sharp";
  /** The controller's name, for the code's comments. */
  chip: string;
  /** The glass: pixels across and down. */
  width: number;
  height: number;
  /** The controller RAM address of the glass's first column and row. */
  colStart: number;
  rowStart: number;
  round: boolean;
  /** The backlight pin and how it rests when nothing drives it, or null (an OLED lights itself). */
  backlight: { pin: string; open: "on" | "off" } | null;
  /** Bytes a pixel takes before the code sets the pixel format: 3 (18 bits) on the DCS chips, 2 (65k colours) on the SSD1351. */
  resetBytes: 1 | 2 | 3;
  /**
   * What the code sends after the reset, before the screen is woken: a flat
   * list of command, count, then that many data bytes. The minimum the
   * controller needs for 16-bit pixels, or the maker's own sequence where the
   * maker gives one (the GC9A01's and the SSD1351's).
   */
  table: readonly number[];
  /** The reset the code sends when no RST pin is wired: the DCS chips' SWRESET, nothing on the SSD1351 (its RESET is required). */
  softReset: number | null;
};

export const DCS = { SWRESET: 0x01, SLPIN: 0x10, SLPOUT: 0x11, DISPOFF: 0x28, DISPON: 0x29, CASET: 0x2a, RASET: 0x2b, RAMWR: 0x2c, COLMOD: 0x3a } as const;
export const SSD1351 = { COLUMN: 0x15, ROW: 0x75, WRITE: 0x5c, REMAP: 0xa0, SLEEP_ON: 0xae, SLEEP_OFF: 0xaf, LOCK: 0xfd, UNLOCK: 0x12, LOCK_ALL: 0x16 } as const;

/**
 * The SSD1331's own commands (datasheet Rev 1.2, https://cdn-shop.adafruit.com/datasheets/SSD1331_1.2.pdf):
 * Set Column 15h and Set Row 75h (a start and an end, "also sets the column address pointer to column start
 * address"), Set Remap A0h (A[0] address increment, A[7:6] colour depth), Display OFF AEh and ON AFh, Command Lock
 * FDh, and the drawing commands Draw Line 21h, Draw Rectangle 22h, Copy 23h, Clear Window 25h and Fill 26h. It has no
 * write command: data sent with D/C high goes to the RAM at the address pointer; every command byte and parameter is
 * sent with D/C low.
 */
export const SSD1331 = { COLUMN: 0x15, ROW: 0x75, LINE: 0x21, RECT: 0x22, COPY: 0x23, CLEAR: 0x25, FILL: 0x26, REMAP: 0xa0, SLEEP_ON: 0xae, SLEEP_OFF: 0xaf, LOCK: 0xfd, UNLOCK: 0x12, LOCK_ALL: 0x16 } as const;
/** How many parameter bytes each SSD1331 command takes (Table 10 of the datasheet); unknown bytes take none. */
export const SSD1331_PARAMS: Readonly<Record<number, number>> = {
  0x15: 2, 0x75: 2, 0x81: 1, 0x82: 1, 0x83: 1, 0x87: 1, 0x8a: 1, 0x8b: 1, 0x8c: 1, 0xa0: 1, 0xa1: 1, 0xa2: 1, 0xa8: 1, 0xab: 5, 0xad: 1, 0xb0: 1, 0xb1: 1, 0xb3: 1, 0xb8: 32,
  0xbb: 1, 0xbe: 1, 0xfd: 1, 0x21: 7, 0x22: 10, 0x23: 6, 0x24: 4, 0x25: 4, 0x26: 1, 0x27: 5,
};
/** A `ScreenStep.cmd` that sends no command byte: its data goes out with D/C high (the SSD1331's pixels). */
export const RAW_DATA = -1;

/**
 * The Sharp Memory LCD's mode byte as it goes out MSB first (the first bit sent is M0): LS013B7DH05 datasheet,
 * https://cdn-learn.adafruit.com/assets/assets/000/068/725/original/LS013B7DH05.pdf: "M0: Mode flag. Set for H. Data
 * update mode", "M1: Frame inversion flag" (VCOM), "M2: All clear flag". Adafruit's library sends the same bits LSB
 * first as 0x01, 0x02 and 0x04.
 */
export const SHARP = { WRITE: 0x80, VCOM: 0x40, CLEAR: 0x20 } as const;

/** How long the code waits after a reset, and after SLPOUT: "It will be necessary to wait 120msec after sending Sleep Out command" (ST7735R datasheet); 150 ms after a reset, as Adafruit's libraries wait. */
export const RESET_WAIT_MS = 150;
export const WAKE_WAIT_MS = 120;

// The GC9A01's start-up as Waveshare's own demo sends it (LCD_1inch28.py's
// Init() in https://files.waveshare.com/upload/8/8d/LCD_Module_RPI_code.zip,
// MIT): its inter-register enables FEh and EFh, the panel's registers, MADCTL
// 08h, COLMOD 05h, TEON and INVON. Its closing SLPOUT and DISPON are the shared
// wake-up below. Copied from the demo by a script, never by hand.
const GC9A01_TABLE = [
  0xef, 0x00, 0xeb, 0x01, 0x14, 0xfe, 0x00, 0xef, 0x00, 0xeb, 0x01, 0x14, 0x84, 0x01, 0x40, 0x85, 0x01, 0xff, 0x86, 0x01, 0xff, 0x87, 0x01, 0xff,
  0x88, 0x01, 0x0a, 0x89, 0x01, 0x21, 0x8a, 0x01, 0x00, 0x8b, 0x01, 0x80, 0x8c, 0x01, 0x01, 0x8d, 0x01, 0x01, 0x8e, 0x01, 0xff, 0x8f, 0x01, 0xff,
  0xb6, 0x02, 0x00, 0x20, 0x36, 0x01, 0x08, 0x3a, 0x01, 0x05, 0x90, 0x04, 0x08, 0x08, 0x08, 0x08, 0xbd, 0x01, 0x06, 0xbc, 0x01, 0x00, 0xff, 0x03,
  0x60, 0x01, 0x04, 0xc3, 0x01, 0x13, 0xc4, 0x01, 0x13, 0xc9, 0x01, 0x22, 0xbe, 0x01, 0x11, 0xe1, 0x02, 0x10, 0x0e, 0xdf, 0x03, 0x21, 0x0c, 0x02,
  0xf0, 0x06, 0x45, 0x09, 0x08, 0x08, 0x26, 0x2a, 0xf1, 0x06, 0x43, 0x70, 0x72, 0x36, 0x37, 0x6f, 0xf2, 0x06, 0x45, 0x09, 0x08, 0x08, 0x26, 0x2a,
  0xf3, 0x06, 0x43, 0x70, 0x72, 0x36, 0x37, 0x6f, 0xed, 0x02, 0x1b, 0x0b, 0xae, 0x01, 0x77, 0xcd, 0x01, 0x63, 0x70, 0x09, 0x07, 0x07, 0x04, 0x0e,
  0x0f, 0x09, 0x07, 0x08, 0x03, 0xe8, 0x01, 0x34, 0x62, 0x0c, 0x18, 0x0d, 0x71, 0xed, 0x70, 0x70, 0x18, 0x0f, 0x71, 0xef, 0x70, 0x70, 0x63, 0x0c,
  0x18, 0x11, 0x71, 0xf1, 0x70, 0x70, 0x18, 0x13, 0x71, 0xf3, 0x70, 0x70, 0x64, 0x07, 0x28, 0x29, 0xf1, 0x01, 0xf1, 0x00, 0x07, 0x66, 0x0a, 0x3c,
  0x00, 0xcd, 0x67, 0x45, 0x45, 0x10, 0x00, 0x00, 0x00, 0x67, 0x0a, 0x00, 0x3c, 0x00, 0x00, 0x00, 0x01, 0x54, 0x10, 0x32, 0x98, 0x74, 0x07, 0x10,
  0x85, 0x80, 0x00, 0x00, 0x4e, 0x00, 0x98, 0x02, 0x3e, 0x07, 0x35, 0x00, 0x21, 0x00,
] as const;

// The SSD1351's start-up as Adafruit's library sends it (initList and
// setRotation(0) in Adafruit_SSD1351.cpp,
// https://github.com/adafruit/Adafruit-SSD1351-library): unlock (FDh 12h, then
// B1h for the locked commands), sleep on, the clock, mux, offset, GPIO,
// regulator, precharge, VCOMH, normal display, contrasts, VSL, second
// precharge, then the remap 74h ("64K, enable split, CBA", "Scan bottom-up")
// and start line 128. Its closing AFh is the shared wake-up below.
const SSD1351_TABLE = [
  0xfd, 0x01, 0x12, 0xfd, 0x01, 0xb1, 0xae, 0x00, 0xb3, 0x01, 0xf1, 0xca, 0x01, 0x7f, 0xa2, 0x01, 0x00, 0xb5, 0x01, 0x00, 0xab, 0x01, 0x01, 0xb1,
  0x01, 0x32, 0xbe, 0x01, 0x05, 0xa6, 0x00, 0xc1, 0x03, 0xc8, 0x80, 0xc8, 0xc7, 0x01, 0x0f, 0xb4, 0x03, 0xa0, 0xb5, 0x55, 0xb6, 0x01, 0x01, 0xa0,
  0x01, 0x74, 0xa1, 0x01, 0x80,
] as const;

// The SSD1331's start-up as Adafruit's library sends it (begin() and setRotation(0) in Adafruit_SSD1331.cpp,
// https://github.com/adafruit/Adafruit-SSD1331-OLED-Driver-Library-for-Arduino, BSD): a command and its parameters
// all with D/C low. Its stray bytes after the first A0 are left out (the library sends A0 without its parameter and
// sets the remap at the end with setRotation(0): 0x76, "64K, enable split, CBA", bottom-up, column remap). Its closing AFh is the shared wake-up.
const SSD1331_TABLE = [
  0xae, 0x00, 0xa0, 0x01, 0x76, 0xa1, 0x01, 0x00, 0xa2, 0x01, 0x00, 0xa4, 0x00, 0xa8, 0x01, 0x3f, 0xad, 0x01, 0x8e, 0xb0, 0x01, 0x0b, 0xb1, 0x01, 0x31, 0xb3, 0x01, 0xf0, 0x8a, 0x01, 0x64,
  0x8b, 0x01, 0x78, 0x8c, 0x01, 0x64, 0xbb, 0x01, 0x3a, 0xbe, 0x01, 0x3e, 0x87, 0x01, 0x06, 0x81, 0x01, 0x91, 0x82, 0x01, 0x50, 0x83, 0x01, 0x7d,
] as const;

export const SCREEN_SPECS: Readonly<Record<ScreenType, ScreenSpec>> = {
  // "RAM of 132 x 162 x 18 bits" for a 128x160 glass. Which of Adafruit's
  // tabs (green 2/1, red and black 0/0) product 358 is, its pages don't say:
  // the glass is taken at RAM 0,0, an estimate. COLMOD 05h: "16-bit/pixel
  // (RGB 5-6-5-bit input), 65K-Colors, 3AH= '05h'" (datasheet).
  "st7735r-tft-128x160": { protocol: "dcs", chip: "ST7735R", width: 128, height: 160, colStart: 0, rowStart: 0, round: false, backlight: { pin: "lite", open: "off" }, resetBytes: 3, table: [0x3a, 0x01, 0x05], softReset: DCS.SWRESET },
  // "on-chip display data RAM of 240x320x18 bits" (ST7789VW datasheet); for
  // a 240x240 glass Adafruit's library sets `_rowstart = 320 - height`, 80, in
  // rotation 0 (Adafruit_ST7789.cpp). Its generic_st7789 start-up: COLMOD 55h
  // and INVON (the IPS glass shows the colours the code means with it on).
  "st7789-tft-240x240": { protocol: "dcs", chip: "ST7789", width: 240, height: 240, colStart: 0, rowStart: 80, round: false, backlight: { pin: "lite", open: "on" }, resetBytes: 3, table: [0x3a, 0x01, 0x55, 0x21, 0x00], softReset: DCS.SWRESET },
  // "129,600 bytes GRAM for graphic display data of 240RGBx240 dots" (GC9A01A
  // datasheet): no offset. The backlight transistor's base is pulled up to
  // 3V3 through 10k (Waveshare's schematic), so BL left open is on.
  "gc9a01-tft-round": { protocol: "dcs", chip: "GC9A01", width: 240, height: 240, colStart: 0, rowStart: 0, round: true, backlight: { pin: "bl", open: "on" }, resetBytes: 3, table: GC9A01_TABLE, softReset: DCS.SWRESET },
  // "240RGBx320 Resolution" (ILI9341 datasheet); PIXFMT 55h as Adafruit's
  // library sends it ("2 byte transfers when DBI [2:0] bits of 3Ah register are set to '101'").
  "ili9341-tft-touch": { protocol: "dcs", chip: "ILI9341", width: 240, height: 320, colStart: 0, rowStart: 0, round: false, backlight: { pin: "lite", open: "on" }, resetBytes: 3, table: [0x3a, 0x01, 0x55], softReset: DCS.SWRESET },
  // "128x128x18 bit SRAM display buffer"; "A[7:6] … 00b / 01b: 65k color [reset]" (datasheet).
  "ssd1351-oled-128x128": { protocol: "ssd1351", chip: "SSD1351", width: 128, height: 128, colStart: 0, rowStart: 0, round: false, backlight: null, resetBytes: 2, table: SSD1351_TABLE, softReset: null },
  // "96 (RGB) x 64" pixels (UG-9664HDDAG01 datasheet); RAM columns 0 to 95 and rows 0 to 63, "A[7:6]=01 [reset]": 65k colour, two bytes a pixel.
  "ssd1331-oled-96x64": { protocol: "ssd1331", chip: "SSD1331", width: 96, height: 64, colStart: 0, rowStart: 0, round: false, backlight: null, resetBytes: 2, table: SSD1331_TABLE, softReset: null },
  // 144 pixels a line, 168 lines ("144 (Horizontal) x 168 (Vertical)", LS013B7DH05 datasheet; Adafruit's library is built with 144, 168).
  "sharp-memory-lcd-144x168": { protocol: "sharp", chip: "LS013B7DH05", width: 144, height: 168, colStart: 0, rowStart: 0, round: false, backlight: null, resetBytes: 2, table: [], softReset: null },
};

/** A colour as RGB565: red in the top five bits, then six of green, then five of blue. */
export const rgb565 = (r: number, g: number, b: number): number => ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
/** RGB565 back to 0..255 a channel, each widened by repeating its top bits. */
export function rgbOf(c: number): [number, number, number] {
  const r = (c >> 11) & 0x1f;
  const g = (c >> 5) & 0x3f;
  const b = c & 0x1f;
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)];
}

/** The colours the Serial Monitor's `screen` command and the helpers' examples know by name, as RGB565. */
export const SCREEN_COLOURS: Readonly<Record<string, number>> = {
  black: 0x0000,
  white: 0xffff,
  red: 0xf800,
  green: 0x07e0,
  blue: 0x001f,
  yellow: 0xffe0,
  cyan: 0x07ff,
  magenta: 0xf81f,
};
/** A colour word: a name above, or four hex digits of RGB565. Null for anything else. */
export function colourOf(word: string): number | null {
  const w = word.toLowerCase();
  if (w in SCREEN_COLOURS) return SCREEN_COLOURS[w];
  return /^[0-9a-f]{4}$/.test(w) ? parseInt(w, 16) : null;
}

/** The starter program's and the console's picture: the screen filled dark blue, then a word in white. */
export const SCREEN_BACKGROUND = 0x0010;
export const SCREEN_INK = 0xffff;
/** How much the text is scaled: each font dot drawn as this many pixels a side, so a word reads on a 240-pixel glass. */
export const TEXT_SIZE = 2;

// MicroPython's 8x8 font, font_petme128_8x8 (extmod/font_petme128_8x8.h,
// https://github.com/micropython/micropython, MIT): the one `framebuf.text`
// draws with, so the helpers' text on a real Pico looks as it does here. 96
// characters from 32 to 127, eight bytes each, one a column from the left,
// bit 0 at the top. Copied from the file by a script, never by hand.
export const FONT_HEX = [
  "00000000000000000000004f4f0000000007070000070700147f7f14147f7f14",
  "00242e6b6b3a1200006333180c66630000327f4d4d7772500000000406030100",
  "00001c3e63410000000041633e1c0000082a3e1c1c3e2a080008083e3e080800",
  "000080e0600000000008080808080800000000606000000000406030180c0602",
  "003e7f49457f3e000040447f7f40400000627351494f460000226349497f3600",
  "00181814167f7f1000276745457d3900003e7f49497b3200000303797d070300",
  "00367f49497f360000266f49497f3e000000002424000000000080e464000000",
  "00081c3663414100001414141414140000414163361c080000020351590f0600",
  "003e7f414d4f2e00007c7e0b0b7e7c00007f7f49497f3600003e7f4141632200",
  "007f7f41633e1c00007f7f4949414100007f7f0909010100003e7f41497b3a00",
  "007f7f08087f7f000000417f7f410000002060417f3f0100007f7f1c36634100",
  "007f7f4040404000007f7f060c067f7f007f7f0e1c7f7f00003e7f41417f3e00",
  "007f7f09090f0600001e3f21617f5e00007f7f19396f460000266f49497b3200",
  "0001017f7f010100003f7f40407f3f00001f3f60603f1f00007f7f3018307f7f",
  "0063771c1c77630000070f78780f0700006171594d47430000007f7f41410000",
  "0002060c18306040000041417f7f000000080c06060c0800c0c0c0c0c0c0c0c0",
  "000001030604000000207454547c7800007f7f44447c380000387c44446c2800",
  "00387c44447f7f0000387c54545c580000087e7f090302000098bca4a4fc7c00",
  "007f7f04047c78000000007d7d0000000040c08080fd7d00007f7f30386c4400",
  "0000417f7f400000007c7c1830187c7c007c7c04047c780000387c44447c3800",
  "00fcfc24243c180000183c2424fcfc00007c7c04040c080000485c5454742000",
  "04043f7f44642000003c7c40407c3c00001c3c60603c1c00001c7c3018307c1c",
  "00446c38386c4400009cbca0a0fc7c00004464745c4c44000008083e77414100",
  "000000ffff000000004141773e0808000002030103020301aa55aa55aa55aa55",
].join("");
/** The font's bytes. */
export const FONT_8X8: Uint8Array = Uint8Array.from({ length: FONT_HEX.length / 2 }, (_, i) => parseInt(FONT_HEX.slice(i * 2, i * 2 + 2), 16));

/** One thing a host does to a screen: a command with its data bytes (DC low for the first, high for the rest; all low on the SSD1331, whose RAW_DATA step has no command byte; one CS-high transaction on the Sharp), or a wait. */
export type ScreenStep = { cmd: number; data: Uint8Array } | { waitMs: number };
const cmd = (c: number, ...data: number[]): ScreenStep => ({ cmd: c, data: Uint8Array.from(data) });

/** A flat command table (command, count, data …) as steps. */
export function tableSteps(table: readonly number[]): ScreenStep[] {
  const out: ScreenStep[] = [];
  for (let i = 0; i < table.length; ) {
    const n = table[i + 1];
    out.push(cmd(table[i], ...table.slice(i + 2, i + 2 + n)));
    i += 2 + n;
  }
  return out;
}

/**
 * The start-up after a reset (the code's RST pulse, or the soft reset sent
 * here when `softReset`): the controller's table, then the wake-up, SLPOUT
 * and DISPON on the DCS chips, Sleep mode off on the SSD1351.
 */
export function startSteps(type: ScreenType, softReset: boolean, key?: object | null): ScreenStep[] {
  const s = SCREEN_SPECS[type];
  if (s.protocol === "sharp") {
    // The library's begin() sets the VCOM bit, then clearDisplay() fills its buffer white and sends the clear command.
    const f = sharpFrame(key);
    f.bits.fill(0xff);
    f.vcom = SHARP.VCOM;
    return [sharpClear(f)];
  }
  const reset: ScreenStep[] = softReset && s.softReset !== null ? [cmd(s.softReset), { waitMs: RESET_WAIT_MS }] : [];
  const wake: ScreenStep[] =
    s.protocol === "dcs" ? [cmd(DCS.SLPOUT), { waitMs: WAKE_WAIT_MS }, cmd(DCS.DISPON)] : s.protocol === "ssd1331" ? [cmd(SSD1331.SLEEP_OFF)] : [cmd(SSD1351.SLEEP_OFF)];
  return [...reset, ...tableSteps(s.table), ...wake];
}

/** A rectangle on the glass, clipped to it; null when nothing of it is on the glass. */
export function clip(type: ScreenType, x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const s = SCREEN_SPECS[type];
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(s.width, Math.floor(x + w));
  const y1 = Math.min(s.height, Math.floor(y + h));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** The address window for a rectangle already on the glass, then the write command carrying `pixels`. */
export function windowSteps(type: ScreenType, x: number, y: number, w: number, h: number, pixels: Uint8Array): ScreenStep[] {
  const s = SCREEN_SPECS[type];
  const c0 = x + s.colStart;
  const c1 = x + w - 1 + s.colStart;
  const r0 = y + s.rowStart;
  const r1 = y + h - 1 + s.rowStart;
  if (s.protocol === "ssd1331") return [cmd(SSD1331.COLUMN, c0, c1), cmd(SSD1331.ROW, r0, r1), { cmd: RAW_DATA, data: pixels }];
  if (s.protocol === "ssd1351") return [cmd(SSD1351.COLUMN, c0, c1), cmd(SSD1351.ROW, r0, r1), { cmd: SSD1351.WRITE, data: pixels }];
  return [cmd(DCS.CASET, c0 >> 8, c0 & 0xff, c1 >> 8, c1 & 0xff), cmd(DCS.RASET, r0 >> 8, r0 & 0xff, r1 >> 8, r1 & 0xff), { cmd: DCS.RAMWR, data: pixels }];
}

/** `n` pixels of one colour, two bytes each, the high byte first. */
function solid(n: number, colour: number): Uint8Array {
  const out = new Uint8Array(n * 2);
  for (let i = 0; i < out.length; i += 2) {
    out[i] = (colour >> 8) & 0xff;
    out[i + 1] = colour & 0xff;
  }
  return out;
}

/** A rectangle of one colour, clipped to the glass. */
export function rectSteps(type: ScreenType, x: number, y: number, w: number, h: number, colour: number, key?: object | null): ScreenStep[] {
  const r = clip(type, x, y, w, h);
  if (SCREEN_SPECS[type].protocol === "sharp") return r ? sharpPaint(key, (f) => paintRect(f, r.x, r.y, r.w, r.h, lit(colour) ? 1 : 0)) : [];
  return r ? windowSteps(type, r.x, r.y, r.w, r.h, solid(r.w * r.h, colour)) : [];
}

/** The whole glass in one colour. */
export const fillSteps = (type: ScreenType, colour: number, key?: object | null): ScreenStep[] => rectSteps(type, 0, 0, SCREEN_SPECS[type].width, SCREEN_SPECS[type].height, colour, key);

/** A text's bytes as the font knows them: UTF-8, anything outside 32..127 drawn as 127, as `framebuf.text` does. */
export function fontCodes(text: string): number[] {
  return [...new TextEncoder().encode(text)].map((c) => (c < 32 || c > 127 ? 127 : c));
}

/**
 * A line of text at `x`, `y`: each character a cell of 8 x 8 font dots, each
 * dot `size` pixels a side, in `ink` on `paper`. Only the characters whose
 * whole cell is on the glass are drawn; a line whose cells would pass the
 * bottom edge draws nothing. The helpers in every language do the same.
 */
export function textSteps(type: ScreenType, text: string, x: number, y: number, ink: number, paper: number, size = TEXT_SIZE, key?: object | null): ScreenStep[] {
  const s = SCREEN_SPECS[type];
  const cell = 8 * size;
  const codes = fontCodes(text);
  const n = Math.min(codes.length, Math.floor((s.width - x) / cell));
  if (n <= 0 || x < 0 || y < 0 || y + cell > s.height) return [];
  if (s.protocol === "sharp") {
    return sharpPaint(key, (f) => {
      const on = lit(ink) ? 1 : 0;
      const off = lit(paper) ? 1 : 0;
      codes.slice(0, n).forEach((ch, i) => {
        for (let col = 0; col < 8; col++)
          for (let row = 0; row < 8; row++) {
            const bit = (FONT_8X8[(ch - 32) * 8 + col] >> row) & 1 ? on : off;
            paintRect(f, x + (i * 8 + col) * size, y + row * size, size, size, bit);
          }
      });
    });
  }
  const w = n * cell;
  const out = new Uint8Array(w * cell * 2);
  let k = 0;
  for (let row = 0; row < 8; row++) {
    const line = new Uint8Array(w * 2);
    let j = 0;
    for (const ch of codes.slice(0, n)) {
      for (let col = 0; col < 8; col++) {
        const c = (FONT_8X8[(ch - 32) * 8 + col] >> row) & 1 ? ink : paper;
        for (let sx = 0; sx < size; sx++) {
          line[j++] = (c >> 8) & 0xff;
          line[j++] = c & 0xff;
        }
      }
    }
    for (let sy = 0; sy < size; sy++) {
      out.set(line, k);
      k += line.length;
    }
  }
  return windowSteps(type, x, y, w, cell, out);
}


// ---- the Sharp Memory LCD (R204)

/**
 * Whether an RGB565 colour is drawn white on the one-bit screen: its luminance (77, 150 and 29 out of 256, each channel
 * widened to eight bits) is at least half. The printed code does the same sum, so a colour word means the same on
 * every shell.
 */
export function lit(c: number): boolean {
  const r = ((c >> 11) & 0x1f) << 3;
  const g = ((c >> 5) & 0x3f) << 2;
  const b = (c & 0x1f) << 3;
  return 77 * r + 150 * g + 29 * b >= 128 * 256;
}

/** What the program keeps of the picture: a bit a pixel, row by row, the left pixel in the top bit of a byte, 1 white; and the VCOM bit its next write carries. */
export type SharpFrame = { bits: Uint8Array; vcom: number };
const SHARP_FRAMES = new WeakMap<object, SharpFrame>();
const SHARP_BYTES = (SCREEN_SPECS["sharp-memory-lcd-144x168"].width / 8) | 0;

/** The frame a shell keeps for a device (any object, usually the device), made white at first; a bare one without a key. */
export function sharpFrame(key?: object | null): SharpFrame {
  const s = SCREEN_SPECS["sharp-memory-lcd-144x168"];
  const make = (): SharpFrame => ({ bits: new Uint8Array(SHARP_BYTES * s.height).fill(0xff), vcom: SHARP.VCOM });
  if (!key) return make();
  let f = SHARP_FRAMES.get(key);
  if (!f) SHARP_FRAMES.set(key, (f = make()));
  return f;
}

function paintRect(f: SharpFrame, x: number, y: number, w: number, h: number, bit: number): void {
  for (let row = y; row < y + h; row++)
    for (let col = x; col < x + w; col++) {
      const at = row * SHARP_BYTES + (col >> 3);
      const mask = 0x80 >> (col & 7);
      f.bits[at] = bit ? f.bits[at] | mask : f.bits[at] & ~mask;
    }
}

/** A byte's bits turned end for end: the line address goes out with its lowest bit first ("AG0 ... AG7"), and this code sends every byte MSB first. */
export const reverse8 = (b: number): number => {
  let r = 0;
  for (let i = 0; i < 8; i++) r |= ((b >> i) & 1) << (7 - i);
  return r;
};

/** The all-clear transaction: the mode byte with M2, then eight more clocks; the VCOM bit toggles after it. */
function sharpClear(f: SharpFrame): ScreenStep {
  const step = { cmd: f.vcom | SHARP.CLEAR, data: Uint8Array.of(0) };
  f.vcom ^= SHARP.VCOM;
  return step;
}

/** The whole picture as one write transaction: the write mode byte, then each line as its address, its bytes and a dummy byte, and a last dummy byte (Adafruit's refresh()). */
function sharpUpdate(f: SharpFrame): ScreenStep {
  const s = SCREEN_SPECS["sharp-memory-lcd-144x168"];
  const data = new Uint8Array(s.height * (SHARP_BYTES + 2) + 1);
  let k = 0;
  for (let line = 0; line < s.height; line++) {
    data[k++] = reverse8(line + 1);
    data.set(f.bits.subarray(line * SHARP_BYTES, (line + 1) * SHARP_BYTES), k);
    k += SHARP_BYTES + 1;
  }
  const step = { cmd: f.vcom | SHARP.WRITE, data };
  f.vcom ^= SHARP.VCOM;
  return step;
}

function sharpPaint(key: object | null | undefined, draw: (f: SharpFrame) => void): ScreenStep[] {
  const f = sharpFrame(key);
  draw(f);
  return [sharpUpdate(f)];
}
