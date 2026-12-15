// The colour screens' code (R198), written once for every place that prints
// it: the console sketch and the C++ starter program (`screenCpp`), and the
// scripted Python helpers, real MicroPython and the Python starter program
// (`screenPython`). Each sends exactly the steps screenMath.ts builds for the
// scripted shells: the same start-up table, address window, pixel bytes (high
// byte first) and font, so what the code would draw is what the console
// draws. The words of the comments are the caller's (i18n); the code is ASCII.

import { DCS, FONT_HEX, RESET_WAIT_MS, SCREEN_SPECS, SHARP, SSD1331, SSD1351, TEXT_SIZE, WAKE_WAIT_MS, type ScreenType } from "./screenMath";

/** The SPI clock the code asks for: under every one of the five controllers' write limits, and an Uno's 8 MHz top. */
export const SCREEN_SPI_HZ = 4_000_000;
/** The Sharp Memory LCD's clock: "Clock frequency 1 MHz typical, 1.1 MHz at most" (LS013B7DH05 datasheet). */
export const SHARP_SPI_HZ = 1_000_000;
/** The SPI clock the code asks for on a screen of this type. */
export const screenSpiHz = (type: ScreenType): number => (SCREEN_SPECS[type].protocol === "sharp" ? SHARP_SPI_HZ : SCREEN_SPI_HZ);
/** How long the code holds RST low. */
export const RESET_PULSE_MS = 10;

const hex2 = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;
/** A byte table in lines of at most 16. */
const rows = (bytes: readonly number[], indent: string): string[] => {
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 16) out.push(indent + bytes.slice(i, i + 16).map(hex2).join(", ") + ",");
  return out;
};
const fontLines = (indent: string): string[] => {
  const out: string[] = [];
  for (let i = 0; i < FONT_HEX.length; i += 64) out.push(`${indent}"${FONT_HEX.slice(i, i + 64)}"`);
  return out;
};

/** Comments the code carries, in the maker's language. */
export type ScreenNotes = { command: string; start: string; window: string; rect: string; text: string; font: string; table: string; frame: string };

// ---- Python ------------------------------------------------------------------

/** How a Python program reaches the screen: writing bytes to its SPI, and setting its CS, DC and RST pins. */
export type ScreenPyIo = {
  /** A statement that writes the bytes expression `data` to the SPI. */
  write(data: string): string;
  /** A statement that sets one of the screen's pins to `level` ("0" or "1"); null for a pin the SPI driver sets itself (a CS on CE0 or CE1). */
  set(pin: "cs" | "dc" | "rst", level: string): string | null;
  /** Whether RST is wired. */
  rst: boolean;
};

/**
 * The helpers `<p>_start()`, `<p>_fill(colour)`, `<p>_rect(x, y, w, h, colour)`
 * and `<p>_text(text, x=0, y=0, colour=0xFFFF, background=0x0000)` (colours
 * RGB565), and what they share. Needs `binascii` and `time` imported.
 */
export function screenPython(type: ScreenType, p: string, io: ScreenPyIo, notes: ScreenNotes): string[] {
  return screenPythonLines(type, p, io, notes).filter((l): l is string => l !== null);
}

function screenPythonLines(type: ScreenType, p: string, io: ScreenPyIo, notes: ScreenNotes): (string | null)[] {
  const s = SCREEN_SPECS[type];
  if (s.protocol === "sharp") return sharpPython(p, io, notes);
  const s1331 = s.protocol === "ssd1331";
  const set = (pin: "cs" | "dc" | "rst", level: string, pad: string): string | null => {
    const line = io.set(pin, level);
    return line === null ? null : pad + line;
  };
  const P = p.toUpperCase();
  const dcs = s.protocol === "dcs";
  const reset = io.rst
    ? [set("rst", "0", "    "), `    time.sleep(${RESET_PULSE_MS / 1000})`, set("rst", "1", "    "), `    time.sleep(${RESET_WAIT_MS / 1000})`]
    : s.softReset !== null
      ? [`    ${p}_command(${hex2(s.softReset)})`, `    time.sleep(${RESET_WAIT_MS / 1000})`]
      : [];
  const wake = dcs
    ? [`    ${p}_command(${hex2(DCS.SLPOUT)})`, `    time.sleep(${WAKE_WAIT_MS / 1000})`, `    ${p}_command(${hex2(DCS.DISPON)})`]
    : [`    ${p}_command(${hex2(s1331 ? SSD1331.SLEEP_OFF : SSD1351.SLEEP_OFF)})`];
  const [COLUMN, ROW] = s1331 ? [SSD1331.COLUMN, SSD1331.ROW] : [SSD1351.COLUMN, SSD1351.ROW];
  const window = dcs
    ? [
        `    c0, c1 = x + ${s.colStart}, x + w - 1 + ${s.colStart}`,
        `    r0, r1 = y + ${s.rowStart}, y + h - 1 + ${s.rowStart}`,
        `    ${p}_command(${hex2(DCS.CASET)}, bytes((c0 >> 8, c0 & 0xFF, c1 >> 8, c1 & 0xFF)))`,
        `    ${p}_command(${hex2(DCS.RASET)}, bytes((r0 >> 8, r0 & 0xFF, r1 >> 8, r1 & 0xFF)))`,
      ]
    : [
        `    ${p}_command(${hex2(COLUMN)}, bytes((x + ${s.colStart}, x + w - 1 + ${s.colStart})))`,
        `    ${p}_command(${hex2(ROW)}, bytes((y + ${s.rowStart}, y + h - 1 + ${s.rowStart})))`,
      ];
  const write = dcs ? DCS.RAMWR : SSD1351.WRITE;
  return [
    `${P}_WIDTH = ${s.width}`,
    `${P}_HEIGHT = ${s.height}`,
    `${P}_SIZE = ${TEXT_SIZE}`,
    `# ${notes.font}`,
    `${P}_FONT = binascii.unhexlify(`,
    ...fontLines("    "),
    ")",
    `${P}_START = bytes((  # ${notes.table}`,
    ...rows(s.table, "    "),
    "))",
    "",
    "",
    `def ${p}_command(c, data=b""):`,
    `    # ${notes.command}`,
    set("cs", "0", "    "),
    set("dc", "0", "    "),
    ...(s1331
      ? [`    ${io.write("bytes((c,)) + data")}`] // the SSD1331 takes a command's parameters with DC low too
      : [`    ${io.write("bytes((c,))")}`, "    if data:", set("dc", "1", "        "), `        ${io.write("data")}`]),
    set("cs", "1", "    "),
    "",
    "",
    `def ${p}_start():`,
    `    # ${notes.start}`,
    ...reset,
    "    i = 0",
    `    while i < len(${P}_START):`,
    `        n = ${P}_START[i + 1]`,
    `        ${p}_command(${P}_START[i], ${P}_START[i + 2:i + 2 + n])`,
    "        i += 2 + n",
    ...wake,
    "",
    "",
    `def ${p}_pixels(x, y, w, h, row):`,
    `    # ${notes.window}`,
    ...window,
    set("cs", "0", "    "),
    // the SSD1331 has no write command: pixels sent with DC high land at the address pointer
    ...(s1331 ? [] : [set("dc", "0", "    "), `    ${io.write(`bytes((${hex2(write)},))`)}`]),
    set("dc", "1", "    "),
    "    for n in range(h):",
    `        ${io.write("row(n)")}`,
    set("cs", "1", "    "),
    "",
    "",
    `def ${p}_rect(x, y, w, h, colour):`,
    `    # ${notes.rect}`,
    "    x0, y0 = max(0, x), max(0, y)",
    `    x1, y1 = min(${P}_WIDTH, x + w), min(${P}_HEIGHT, y + h)`,
    "    if x1 <= x0 or y1 <= y0:",
    "        return",
    "    line = bytes((colour >> 8, colour & 0xFF)) * (x1 - x0)",
    `    ${p}_pixels(x0, y0, x1 - x0, y1 - y0, lambda n: line)`,
    "",
    "",
    `def ${p}_fill(colour):`,
    `    ${p}_rect(0, 0, ${P}_WIDTH, ${P}_HEIGHT, colour)`,
    "",
    "",
    `def ${p}_text(text, x=0, y=0, colour=0xFFFF, background=0x0000):`,
    `    # ${notes.text}`,
    "    codes = [c if 32 <= c <= 127 else 127 for c in str(text).encode()]",
    `    cell = 8 * ${P}_SIZE`,
    `    n = min(len(codes), (${P}_WIDTH - x) // cell)`,
    `    if n <= 0 or x < 0 or y < 0 or y + cell > ${P}_HEIGHT:`,
    "        return",
    `    ink = bytes((colour >> 8, colour & 0xFF)) * ${P}_SIZE`,
    `    paper = bytes((background >> 8, background & 0xFF)) * ${P}_SIZE`,
    `    lines = [b"".join(ink if ${P}_FONT[(c - 32) * 8 + k] >> r & 1 else paper for c in codes[:n] for k in range(8)) for r in range(8)]`,
    `    ${p}_pixels(x, y, cell * n, cell, lambda m: lines[m // ${P}_SIZE])`,
  ];
}

// ---- C++ ---------------------------------------------------------------------

/** The screen's pins as the sketch's constants. */
/** `dc` and `rst` are unused by the Sharp Memory LCD, which has neither. */
export type ScreenCppPins = { cs: string; dc: string; rst: string | null };

/**
 * The helpers `<n>_start()`, `<n>_rect(x, y, w, h, colour)`,
 * `<n>_fill(colour)` and `<n>_text(text, x, y, ink, paper)` over the board's
 * SPI port (`SPI.h`, which every Arduino core ships; `SPI.begin` is the
 * caller's), with the font and the start-up table in program memory.
 */
export function screenCpp(type: ScreenType, n: string, pins: ScreenCppPins, notes: ScreenNotes): string[] {
  const s = SCREEN_SPECS[type];
  if (s.protocol === "sharp") return sharpCpp(n, pins, notes);
  const s1331 = s.protocol === "ssd1331";
  const N = n.toUpperCase();
  const dcs = s.protocol === "dcs";
  const font: number[] = [];
  for (let i = 0; i < FONT_HEX.length; i += 2) font.push(parseInt(FONT_HEX.slice(i, i + 2), 16));
  const reset = pins.rst
    ? [`  digitalWrite(${pins.rst}, LOW);`, `  delay(${RESET_PULSE_MS});`, `  digitalWrite(${pins.rst}, HIGH);`, `  delay(${RESET_WAIT_MS});`]
    : s.softReset !== null
      ? [`  ${n}_command(${hex2(s.softReset)}, NULL, 0);`, `  delay(${RESET_WAIT_MS});`]
      : [];
  const wake = dcs
    ? [`  ${n}_command(${hex2(DCS.SLPOUT)}, NULL, 0);`, `  delay(${WAKE_WAIT_MS});`, `  ${n}_command(${hex2(DCS.DISPON)}, NULL, 0);`]
    : [`  ${n}_command(${hex2(s1331 ? SSD1331.SLEEP_OFF : SSD1351.SLEEP_OFF)}, NULL, 0);`];
  const [COLUMN, ROW] = s1331 ? [SSD1331.COLUMN, SSD1331.ROW] : [SSD1351.COLUMN, SSD1351.ROW];
  const window = dcs
    ? [
        `  int c0 = x + ${s.colStart}, c1 = x + w - 1 + ${s.colStart}, r0 = y + ${s.rowStart}, r1 = y + h - 1 + ${s.rowStart};`,
        `  uint8_t cols[4] = { (uint8_t)(c0 >> 8), (uint8_t)c0, (uint8_t)(c1 >> 8), (uint8_t)c1 };`,
        `  uint8_t rows[4] = { (uint8_t)(r0 >> 8), (uint8_t)r0, (uint8_t)(r1 >> 8), (uint8_t)r1 };`,
        `  ${n}_send(${hex2(DCS.CASET)}, cols, 4);`,
        `  ${n}_send(${hex2(DCS.RASET)}, rows, 4);`,
      ]
    : [
        `  uint8_t cols[2] = { (uint8_t)(x + ${s.colStart}), (uint8_t)(x + w - 1 + ${s.colStart}) };`,
        `  uint8_t rows[2] = { (uint8_t)(y + ${s.rowStart}), (uint8_t)(y + h - 1 + ${s.rowStart}) };`,
        `  ${n}_send(${hex2(COLUMN)}, cols, 2);`,
        `  ${n}_send(${hex2(ROW)}, rows, 2);`,
      ];
  return [
    `const int ${N}_WIDTH = ${s.width};`,
    `const int ${N}_HEIGHT = ${s.height};`,
    `const int ${N}_SIZE = ${TEXT_SIZE};`,
    `// ${notes.font}`,
    `const uint8_t ${N}_FONT[] PROGMEM = {`,
    ...rows(font, "  "),
    "};",
    `// ${notes.table}`,
    `const uint8_t ${N}_START[] PROGMEM = {`,
    ...rows(s.table, "  "),
    "};",
    "",
    `// ${notes.command}`,
    `void ${n}_send(uint8_t c, const uint8_t* data, uint16_t count) {`,
    `  digitalWrite(${pins.cs}, LOW);`,
    `  digitalWrite(${pins.dc}, LOW);`,
    "  SPI.transfer(c);",
    ...(s1331 ? [] : [`  digitalWrite(${pins.dc}, HIGH);`]), // the SSD1331 takes a command's parameters with DC low too
    "  for (uint16_t i = 0; i < count; i++) SPI.transfer(data[i]);",
    `  digitalWrite(${pins.cs}, HIGH);`,
    "}",
    "",
    `void ${n}_command(uint8_t c, const uint8_t* data, uint16_t count) {`,
    `  SPI.beginTransaction(SPISettings(${SCREEN_SPI_HZ}, MSBFIRST, SPI_MODE0));`,
    `  ${n}_send(c, data, count);`,
    "  SPI.endTransaction();",
    "}",
    "",
    `// ${notes.start}`,
    `void ${n}_start() {`,
    ...reset,
    "  uint8_t data[16];",
    `  for (unsigned int i = 0; i < sizeof(${N}_START); ) {`,
    `    uint8_t c = pgm_read_byte(&${N}_START[i]);`,
    `    uint8_t count = pgm_read_byte(&${N}_START[i + 1]);`,
    `    for (uint8_t k = 0; k < count; k++) data[k] = pgm_read_byte(&${N}_START[i + 2 + k]);`,
    `    ${n}_command(c, data, count);`,
    "    i += 2 + count;",
    "  }",
    ...wake,
    "}",
    "",
    `// ${notes.window}`,
    `void ${n}_window(int x, int y, int w, int h) {`,
    ...window,
    `  digitalWrite(${pins.cs}, LOW);`,
    ...(s1331 ? [] : [`  digitalWrite(${pins.dc}, LOW);`, `  SPI.transfer(${hex2(dcs ? DCS.RAMWR : SSD1351.WRITE)});`]), // the SSD1331 has no write command
    `  digitalWrite(${pins.dc}, HIGH);`,
    "}",
    "",
    `// ${notes.rect}`,
    `void ${n}_rect(int x, int y, int w, int h, uint16_t colour) {`,
    "  int x0 = max(x, 0), y0 = max(y, 0);",
    `  int x1 = min(x + w, ${N}_WIDTH), y1 = min(y + h, ${N}_HEIGHT);`,
    "  if (x1 <= x0 || y1 <= y0) return;",
    `  SPI.beginTransaction(SPISettings(${SCREEN_SPI_HZ}, MSBFIRST, SPI_MODE0));`,
    `  ${n}_window(x0, y0, x1 - x0, y1 - y0);`,
    "  for (long i = 0; i < (long)(x1 - x0) * (y1 - y0); i++) {",
    "    SPI.transfer(colour >> 8);",
    "    SPI.transfer(colour & 0xFF);",
    "  }",
    `  digitalWrite(${pins.cs}, HIGH);`,
    "  SPI.endTransaction();",
    "}",
    "",
    `void ${n}_fill(uint16_t colour) {`,
    `  ${n}_rect(0, 0, ${N}_WIDTH, ${N}_HEIGHT, colour);`,
    "}",
    "",
    `// ${notes.text}`,
    `void ${n}_text(const char* text, int x, int y, uint16_t ink, uint16_t paper) {`,
    `  int cell = 8 * ${N}_SIZE;`,
    "  int n = strlen(text);",
    `  if (x < 0 || y < 0 || y + cell > ${N}_HEIGHT) return;`,
    `  if (n > (${N}_WIDTH - x) / cell) n = (${N}_WIDTH - x) / cell;`,
    "  if (n <= 0) return;",
    `  SPI.beginTransaction(SPISettings(${SCREEN_SPI_HZ}, MSBFIRST, SPI_MODE0));`,
    `  ${n}_window(x, y, cell * n, cell);`,
    "  for (int r = 0; r < 8; r++) {",
    `    for (int sy = 0; sy < ${N}_SIZE; sy++) {`,
    "      for (int i = 0; i < n; i++) {",
    "        uint8_t ch = (uint8_t)text[i];",
    "        if (ch < 32 || ch > 127) ch = 127;",
    "        for (int k = 0; k < 8; k++) {",
    `          uint16_t c = (pgm_read_byte(&${N}_FONT[(ch - 32) * 8 + k]) >> r) & 1 ? ink : paper;`,
    `          for (int sx = 0; sx < ${N}_SIZE; sx++) {`,
    "            SPI.transfer(c >> 8);",
    "            SPI.transfer(c & 0xFF);",
    "          }",
    "        }",
    "      }",
    "    }",
    "  }",
    `  digitalWrite(${pins.cs}, HIGH);`,
    "  SPI.endTransaction();",
    "}",
  ];
}

// The chip selects the Linux SPI driver holds once SPI is on, by BCM number:
// SPI0's CE0 on GPIO8 and CE1 on GPIO7 (the Pi 5's and Pi 4's defs, from the
// SPI page: https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/spi-bus-on-raspberry-pi.adoc).
// A screen whose CS is on one is opened on it, and the driver sets it for each
// transfer; gpiozero could not claim the pin while the driver has it.
const PI_CE: Readonly<Record<string, number>> = { "8": 0, "7": 1 };
export function linuxChipSelect(boardType: string, bcm: string): number | null {
  return boardType === "raspberry-pi-5" || boardType === "raspberry-pi-4" ? (PI_CE[bcm] ?? null) : null;
}

/** The line that starts the board's SPI port: the fixed pins on an AVR, the wired ones through the ESP32's GPIO matrix. */
export function spiBeginCpp(boardType: string, sck: string, mosi: string): string {
  return boardType.startsWith("esp32") ? `SPI.begin(${sck}, -1, ${mosi});` : "SPI.begin();";
}


// ---- the Sharp Memory LCD (R204): its helpers keep the picture in memory (a bit a pixel, 1 white, the left pixel in a
// byte's top bit) and send the whole of it, as Adafruit's library's refresh() does, with each line's address turned end
// for end because every byte here goes out MSB first. CS is active HIGH.

const SHARP_FRAME_BYTES = (SCREEN_SPECS["sharp-memory-lcd-144x168"].width / 8) * SCREEN_SPECS["sharp-memory-lcd-144x168"].height;

function sharpPython(p: string, io: ScreenPyIo, notes: ScreenNotes): (string | null)[] {
  const s = SCREEN_SPECS["sharp-memory-lcd-144x168"];
  const P = p.toUpperCase();
  const bytesPerLine = s.width / 8;
  const set = (level: string, pad: string): string | null => {
    const line = io.set("cs", level);
    return line === null ? null : pad + line;
  };
  return [
    `${P}_WIDTH = ${s.width}`,
    `${P}_HEIGHT = ${s.height}`,
    `${P}_SIZE = ${TEXT_SIZE}`,
    `# ${notes.font}`,
    `${P}_FONT = binascii.unhexlify(`,
    ...fontLines("    "),
    ")",
    `# ${notes.frame}`,
    `${p}_frame = bytearray(b"\xff" * ${SHARP_FRAME_BYTES})`,
    `${p}_vcom = ${hex2(SHARP.VCOM)}`,
    `${P}_REVERSE = bytes(sum(((i >> k) & 1) << (7 - k) for k in range(8)) for i in range(256))`,
    "",
    "",
    `def ${p}_lit(c):`,
    "    r, g, b = ((c >> 11) & 31) << 3, ((c >> 5) & 63) << 2, (c & 31) << 3",
    "    return 77 * r + 150 * g + 29 * b >= 128 * 256",
    "",
    "",
    `def ${p}_send(mode, data):`,
    `    global ${p}_vcom`,
    set("1", "    "),
    `    ${io.write(`bytes((${p}_vcom | mode,)) + data`)}`,
    set("0", "    "),
    `    ${p}_vcom ^= ${hex2(SHARP.VCOM)}`,
    "",
    "",
    `def ${p}_show():`,
    `    out = bytearray()`,
    `    for line in range(${P}_HEIGHT):`,
    `        out.append(${P}_REVERSE[line + 1])`,
    `        out += ${p}_frame[line * ${bytesPerLine}:(line + 1) * ${bytesPerLine}]`,
    "        out.append(0)",
    "    out.append(0)",
    `    ${p}_send(${hex2(SHARP.WRITE)}, out)`,
    "",
    "",
    `def ${p}_start():`,
    `    # ${notes.start}`,
    `    global ${p}_vcom`,
    `    ${p}_vcom = ${hex2(SHARP.VCOM)}`,
    `    for i in range(len(${p}_frame)):`,
    `        ${p}_frame[i] = 0xFF`,
    `    ${p}_send(${hex2(SHARP.CLEAR)}, b"\x00")`,
    "",
    "",
    `def ${p}_dots(x, y, w, h, bit):`,
    "    for row in range(y, y + h):",
    "        for col in range(x, x + w):",
    `            at = row * ${bytesPerLine} + (col >> 3)`,
    "            mask = 0x80 >> (col & 7)",
    `            ${p}_frame[at] = (${p}_frame[at] | mask) if bit else (${p}_frame[at] & ~mask)`,
    "",
    "",
    `def ${p}_rect(x, y, w, h, colour):`,
    `    # ${notes.rect}`,
    "    x0, y0 = max(0, x), max(0, y)",
    `    x1, y1 = min(${P}_WIDTH, x + w), min(${P}_HEIGHT, y + h)`,
    "    if x1 <= x0 or y1 <= y0:",
    "        return",
    `    ${p}_dots(x0, y0, x1 - x0, y1 - y0, ${p}_lit(colour))`,
    `    ${p}_show()`,
    "",
    "",
    `def ${p}_fill(colour):`,
    `    ${p}_rect(0, 0, ${P}_WIDTH, ${P}_HEIGHT, colour)`,
    "",
    "",
    `def ${p}_text(text, x=0, y=0, colour=0xFFFF, background=0x0000):`,
    `    # ${notes.text}`,
    "    codes = [c if 32 <= c <= 127 else 127 for c in str(text).encode()]",
    `    cell = 8 * ${P}_SIZE`,
    `    n = min(len(codes), (${P}_WIDTH - x) // cell)`,
    `    if n <= 0 or x < 0 or y < 0 or y + cell > ${P}_HEIGHT:`,
    "        return",
    `    ink, paper = ${p}_lit(colour), ${p}_lit(background)`,
    "    for i, c in enumerate(codes[:n]):",
    "        for k in range(8):",
    `            column = ${P}_FONT[(c - 32) * 8 + k]`,
    "            for r in range(8):",
    `                ${p}_dots(x + (i * 8 + k) * ${P}_SIZE, y + r * ${P}_SIZE, ${P}_SIZE, ${P}_SIZE, ink if (column >> r) & 1 else paper)`,
    `    ${p}_show()`,
  ];
}

function sharpCpp(n: string, pins: ScreenCppPins, notes: ScreenNotes): string[] {
  const s = SCREEN_SPECS["sharp-memory-lcd-144x168"];
  const N = n.toUpperCase();
  const bytesPerLine = s.width / 8;
  const font: number[] = [];
  for (let i = 0; i < FONT_HEX.length; i += 2) font.push(parseInt(FONT_HEX.slice(i, i + 2), 16));
  const transaction = (body: string[]) => [
    `  SPI.beginTransaction(SPISettings(${SHARP_SPI_HZ}, MSBFIRST, SPI_MODE0));`,
    `  digitalWrite(${pins.cs}, HIGH);`,
    ...body,
    `  digitalWrite(${pins.cs}, LOW);`,
    "  SPI.endTransaction();",
    `  ${n}_vcom ^= ${hex2(SHARP.VCOM)};`,
  ];
  return [
    `const int ${N}_WIDTH = ${s.width};`,
    `const int ${N}_HEIGHT = ${s.height};`,
    `const int ${N}_SIZE = ${TEXT_SIZE};`,
    `// ${notes.font}`,
    `const uint8_t ${N}_FONT[] PROGMEM = {`,
    ...rows(font, "  "),
    "};",
    `// ${notes.frame}`,
    `uint8_t ${n}_frame[${SHARP_FRAME_BYTES}];`,
    `uint8_t ${n}_vcom = ${hex2(SHARP.VCOM)};`,
    "",
    `uint8_t ${n}_reverse(uint8_t b) {`,
    "  uint8_t r = 0;",
    "  for (uint8_t i = 0; i < 8; i++) r |= ((b >> i) & 1) << (7 - i);",
    "  return r;",
    "}",
    "",
    `bool ${n}_lit(uint16_t c) {`,
    "  long r = ((c >> 11) & 31) << 3, g = ((c >> 5) & 63) << 2, b = (c & 31) << 3;",
    "  return 77 * r + 150 * g + 29 * b >= 128L * 256;",
    "}",
    "",
    `void ${n}_show() {`,
    ...transaction([
      `  SPI.transfer(${n}_vcom | ${hex2(SHARP.WRITE)});`,
      `  for (int line = 0; line < ${N}_HEIGHT; line++) {`,
      `    SPI.transfer(${n}_reverse(line + 1));`,
      `    for (int i = 0; i < ${bytesPerLine}; i++) SPI.transfer(${n}_frame[line * ${bytesPerLine} + i]);`,
      "    SPI.transfer(0);",
      "  }",
      "  SPI.transfer(0);",
    ]),
    "}",
    "",
    `// ${notes.start}`,
    `void ${n}_start() {`,
    `  digitalWrite(${pins.cs}, LOW);`,
    `  ${n}_vcom = ${hex2(SHARP.VCOM)};`,
    `  memset(${n}_frame, 0xFF, sizeof(${n}_frame));`,
    ...transaction([`  SPI.transfer(${n}_vcom | ${hex2(SHARP.CLEAR)});`, "  SPI.transfer(0);"]),
    "}",
    "",
    `void ${n}_dots(int x, int y, int w, int h, bool bit) {`,
    "  for (int row = y; row < y + h; row++) {",
    "    for (int col = x; col < x + w; col++) {",
    `      int at = row * ${bytesPerLine} + (col >> 3);`,
    "      uint8_t mask = 0x80 >> (col & 7);",
    `      if (bit) ${n}_frame[at] |= mask; else ${n}_frame[at] &= ~mask;`,
    "    }",
    "  }",
    "}",
    "",
    `// ${notes.rect}`,
    `void ${n}_rect(int x, int y, int w, int h, uint16_t colour) {`,
    "  int x0 = max(x, 0), y0 = max(y, 0);",
    `  int x1 = min(x + w, ${N}_WIDTH), y1 = min(y + h, ${N}_HEIGHT);`,
    "  if (x1 <= x0 || y1 <= y0) return;",
    `  ${n}_dots(x0, y0, x1 - x0, y1 - y0, ${n}_lit(colour));`,
    `  ${n}_show();`,
    "}",
    "",
    `void ${n}_fill(uint16_t colour) {`,
    `  ${n}_rect(0, 0, ${N}_WIDTH, ${N}_HEIGHT, colour);`,
    "}",
    "",
    `// ${notes.text}`,
    `void ${n}_text(const char* text, int x, int y, uint16_t ink, uint16_t paper) {`,
    `  int cell = 8 * ${N}_SIZE;`,
    "  int count = strlen(text);",
    `  if (x < 0 || y < 0 || y + cell > ${N}_HEIGHT) return;`,
    `  if (count > (${N}_WIDTH - x) / cell) count = (${N}_WIDTH - x) / cell;`,
    "  if (count <= 0) return;",
    `  bool on = ${n}_lit(ink), off = ${n}_lit(paper);`,
    "  for (int i = 0; i < count; i++) {",
    "    uint8_t ch = (uint8_t)text[i];",
    "    if (ch < 32 || ch > 127) ch = 127;",
    "    for (int k = 0; k < 8; k++) {",
    `      uint8_t column = pgm_read_byte(&${N}_FONT[(ch - 32) * 8 + k]);`,
    "      for (int r = 0; r < 8; r++)",
    `        ${n}_dots(x + (i * 8 + k) * ${N}_SIZE, y + r * ${N}_SIZE, ${N}_SIZE, ${N}_SIZE, (column >> r) & 1 ? on : off);`,
    "    }",
    "  }",
    `  ${n}_show();`,
    "}",
  ];
}
