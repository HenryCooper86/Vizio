// What the two Arduino programs Vizio writes have in common: the Serial
// Monitor's command sketch (arduinoSketch.ts) and the starter program
// (src/program/). The figures both use, and the C++ that talks to a chip over
// I²C, each written once here. The register values come from the devices'
// own *Math.ts files, which cite their data sheets.

import { serialPortOf, serialPortPin } from "../parts/serialPorts";
import { HT16K33_ADDRESS } from "./devices/ht16k33";
import { FOURTEEN_SEG, SEVEN_SEG } from "./devices/segmentFonts";
import { EPAPER_HEIGHT, EPAPER_WIDTH } from "./devices/epaper";
import { PCA9685_ADDRESS, REG, MODE1_RUN, MODE1_SETUP, SERVO_PRESCALE, SERVO_US } from "./devices/pca9685Math";

export const SERVO_MIN_US = 1000;
export const SERVO_MAX_US = 2000;
export const IMU_ADDRESS = 0x68;
export const OLED_ADDRESS = 0x3c;
/** The character LCD's backpack (a PCF8574T). */
export const LCD_ADDRESS = 0x27;
export const ECHO_TIMEOUT_US = 30000;
/** The HC-05's data speed. */
export const BT_BAUD = 9600;
/** What the sketches set the matrix's brightness register to: 1 of 0..15, to keep its current low. */
export const MATRIX_INTENSITY = 1;

/**
 * The Mega's hardware serial port for a part whose wires sit on that port's
 * own RX (and TX, when it has one): `Serial1`, `Serial2` or `Serial3`
 * (src/parts/serialPorts.ts). Null on any other board or pins, and for
 * `Serial` itself, which is the Serial Monitor's.
 */
export function megaSerial(boardType: string, rx: string, tx?: string | null): string | null {
  if (boardType !== "arduino-mega-2560-r3") return null;
  const at = serialPortOf(boardType, rx);
  if (!at || at.line !== "rx" || at.port === 0) return null;
  return !tx || tx === serialPortPin(boardType, at.port, "tx") ? at.name : null;
}

const hex = (v: number) => `0x${v.toString(16).toUpperCase().padStart(2, "0")}`;

/** Read `count` bytes from a chip's register into `buf`; false when it did not answer. */
export const readRegistersCpp = (name: string): string[] => [
  `bool ${name}(uint8_t addr, uint8_t reg, uint8_t* buf, uint8_t count) {`,
  "  Wire.beginTransmission(addr);",
  "  Wire.write(reg);",
  "  Wire.endTransmission(false);",
  "  if (Wire.requestFrom(addr, count, (uint8_t)true) != count) return false;",
  "  for (uint8_t i = 0; i < count; i++) buf[i] = Wire.read();",
  "  return true;",
  "}",
];

/** The BME280's two little-endian 16-bit readers. */
export const CLIMATE_WORDS_CPP: readonly string[] = [
  "uint16_t bmeU16(const uint8_t* b) { return (uint16_t)b[0] | ((uint16_t)b[1] << 8); }",
  "int16_t bmeS16(const uint8_t* b) { return (int16_t)bmeU16(b); }",
];

/**
 * The BME280's bytes (`lo`, 26 from 0x88; `hi`, 7 from 0xE1; `raw`, 8 from
 * 0xF7) into `celsius`, `h` (% RH) and `pa`: the data sheet's double
 * precision formulas (section 8.1). `note` is the comment over them.
 */
export const climateMathsCpp = (note: string): string[] => [
  `int32_t adcP = ((int32_t)raw[0] << 12) | ((int32_t)raw[1] << 4) | (raw[2] >> 4);`,
  `int32_t adcT = ((int32_t)raw[3] << 12) | ((int32_t)raw[4] << 4) | (raw[5] >> 4);`,
  `int32_t adcH = ((int32_t)raw[6] << 8) | raw[7];`,
  `double T1 = bmeU16(lo), T2 = bmeS16(lo + 2), T3 = bmeS16(lo + 4);`,
  `double P1 = bmeU16(lo + 6), P2 = bmeS16(lo + 8), P3 = bmeS16(lo + 10), P4 = bmeS16(lo + 12), P5 = bmeS16(lo + 14);`,
  `double P6 = bmeS16(lo + 16), P7 = bmeS16(lo + 18), P8 = bmeS16(lo + 20), P9 = bmeS16(lo + 22);`,
  `double H1 = lo[25], H2 = bmeS16(hi), H3 = hi[2];`,
  `double H4 = ((int8_t)hi[3] * 16) | (hi[4] & 0x0F);`,
  `double H5 = ((int8_t)hi[5] * 16) | (hi[4] >> 4);`,
  `double H6 = (int8_t)hi[6];`,
  `// ${note}`,
  `double v1 = (adcT / 16384.0 - T1 / 1024.0) * T2;`,
  `double v2 = (adcT / 131072.0 - T1 / 8192.0) * (adcT / 131072.0 - T1 / 8192.0) * T3;`,
  `int32_t tFine = (int32_t)(v1 + v2);`,
  `double celsius = (v1 + v2) / 5120.0;`,
  `v1 = tFine / 2.0 - 64000.0;`,
  `v2 = v1 * v1 * P6 / 32768.0;`,
  `v2 = v2 + v1 * P5 * 2.0;`,
  `v2 = v2 / 4.0 + P4 * 65536.0;`,
  `v1 = (P3 * v1 * v1 / 524288.0 + P2 * v1) / 524288.0;`,
  `v1 = (1.0 + v1 / 32768.0) * P1;`,
  `double pa = 0;`,
  `if (v1 != 0.0) {`,
  `  pa = 1048576.0 - adcP;`,
  `  pa = (pa - v2 / 4096.0) * 6250.0 / v1;`,
  `  v1 = P9 * pa * pa / 2147483648.0;`,
  `  v2 = pa * P8 / 32768.0;`,
  `  pa = pa + (v1 + v2 + P7) / 16.0;`,
  `}`,
  `double h = tFine - 76800.0;`,
  `h = (adcH - (H4 * 64.0 + H5 / 16384.0 * h)) * (H2 / 65536.0 * (1.0 + H6 / 67108864.0 * h * (1.0 + H3 / 67108864.0 * h)));`,
  `h = h * (1.0 - H1 * h / 524288.0);`,
  `if (h > 100.0) h = 100.0;`,
  `if (h < 0.0) h = 0.0;`,
];

/** The PCA9685 set to 50 Hz servo frames: its setup lines. */
export const servoDriverSetupCpp = (address = PCA9685_ADDRESS): string[] => [
  `${pcaName(address)}Write(${hex(REG.MODE1)}, ${hex(MODE1_SETUP)});`,
  `${pcaName(address)}Write(${hex(REG.PRE_SCALE)}, ${SERVO_PRESCALE});`,
  `${pcaName(address)}Write(${hex(REG.MODE1)}, ${hex(MODE1_RUN)});`,
  `delay(1);`,
];
/** What a servo driver's functions are called: `pca`, or `pca41` for a board whose jumpers say 0x41 (R218). */
export const pcaName = (address: number): string => (address === PCA9685_ADDRESS ? "pca" : `pca${address.toString(16)}`);

/** `pcaWrite(reg, value)` and `pcaServo(channel, deg)`; `note` says what the pulse maths is. */
export const servoDriverCpp = (note: string, address = PCA9685_ADDRESS): string[] => {
  const addr = hex(address);
  return [
    `void ${pcaName(address)}Write(uint8_t reg, uint8_t value) {`,
    `  Wire.beginTransmission(${addr});`,
    `  Wire.write(reg);`,
    `  Wire.write(value);`,
    `  Wire.endTransmission();`,
    `}`,
    "",
    `// ${note}`,
    `void ${pcaName(address)}Servo(uint8_t channel, int deg) {`,
    `  unsigned long us = ${SERVO_US.min}UL + (unsigned long)deg * ${SERVO_US.max - SERVO_US.min}UL / 180;`,
    `  uint16_t off = (uint16_t)((us * 25UL + ${(SERVO_PRESCALE + 1) / 2}) / ${SERVO_PRESCALE + 1});`,
    `  Wire.beginTransmission(${addr});`,
    `  Wire.write(${hex(REG.LED0)} + 4 * channel);`,
    `  Wire.write(0);`,
    `  Wire.write(0);`,
    `  Wire.write(off & 0xFF);`,
    `  Wire.write(off >> 8);`,
    `  Wire.endTransmission();`,
    `}`,
  ];
};

/** The character LCD through its backpack's port expander: `<n>_port`, `<n>_nibble` and `<n>_byte`. */
export const lcdCpp = (n: string, portNote: string, nibbleNote: string, address = LCD_ADDRESS): string[] => [
  `// ${portNote}`,
  `void ${n}_port(uint8_t bits) {`,
  `  Wire.beginTransmission(0x${address.toString(16)});`,
  `  Wire.write(bits | 0x08);`,
  `  Wire.endTransmission();`,
  `}`,
  "",
  `// ${nibbleNote}`,
  `void ${n}_nibble(uint8_t nibble, uint8_t rs) {`,
  `  uint8_t bits = (nibble << 4) | rs;`,
  `  ${n}_port(bits | 0x04);`,
  `  delayMicroseconds(1);`,
  `  ${n}_port(bits);`,
  `  delayMicroseconds(50);`,
  `}`,
  "",
  `void ${n}_byte(uint8_t value, uint8_t rs) {`,
  `  ${n}_nibble(value >> 4, rs);`,
  `  ${n}_nibble(value & 0x0F, rs);`,
  `}`,
];
/** The HD44780's start-up, with the display's own waits. */
export const lcdSetupCpp = (n: string): string[] => [
  `delay(50);`,
  `${n}_nibble(0x3, 0); delay(5);`,
  `${n}_nibble(0x3, 0); delay(5);`,
  `${n}_nibble(0x3, 0);`,
  `${n}_nibble(0x2, 0);`,
  `${n}_byte(0x28, 0);`,
  `${n}_byte(0x0C, 0);`,
  `${n}_byte(0x06, 0);`,
  `${n}_byte(0x01, 0); delay(2);`,
];

/** The MAX7219's packet: `<n>_send(reg, value)` over three pin constants. */
export const matrixCpp = (n: string, pins: { din: string; cs: string; clk: string }, note: string): string[] => [
  `// ${note}`,
  `void ${n}_send(uint8_t reg, uint8_t value) {`,
  `  digitalWrite(${pins.cs}, LOW);`,
  `  shiftOut(${pins.din}, ${pins.clk}, MSBFIRST, reg);`,
  `  shiftOut(${pins.din}, ${pins.clk}, MSBFIRST, value);`,
  `  digitalWrite(${pins.cs}, HIGH);`,
  `}`,
];
/** Its start-up: display test off, no decoding, 8 rows, low brightness, clear, leave shutdown. */
export const matrixSetupCpp = (n: string): string[] => [
  `${n}_send(0x0F, 0);`,
  `${n}_send(0x09, 0);`,
  `${n}_send(0x0B, 7);`,
  `${n}_send(0x0A, ${MATRIX_INTENSITY});`,
  `for (uint8_t row = 0; row < 8; row++) ${n}_send(row + 1, 0);`,
  `${n}_send(0x0C, 1);`,
];

// ---- The segment displays and the e-paper (R199) ---------------------------

const hexes = (values: readonly number[], width: number, per: number): string[] => {
  const rows: string[] = [];
  for (let i = 0; i < values.length; i += per) rows.push("  " + values.slice(i, i + per).map((v) => "0x" + v.toString(16).padStart(width, "0").toUpperCase()).join(", ") + ",");
  return rows;
};
/** What the shells and the sketches take for a segment display's text: upper case, and a space for what the fonts' first 64 characters (ASCII 32 to 95) lack. */
export const segmentText = (text: string): string =>
  [...text].map((ch) => (ch >= "a" && ch <= "z" ? ch.toUpperCase() : ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 95 ? ch : " ")).join("");

/**
 * The TM1637 over two pins, with no library: `<n>_show(text)` sends the data
 * command, the address command with four digits' segments and the display
 * control command, each in its own frame (start, bytes with an ACK clock, stop).
 */
export const tm1637Cpp = (n: string, pins: { clk: string; dio: string }, notes: { bits: string; font: string }): string[] => [
  `// ${notes.font}`,
  `static const uint8_t ${n}_font[] PROGMEM = {`,
  ...hexes(SEVEN_SEG.slice(0, 64), 2, 12),
  `};`,
  `// ${notes.bits}`,
  `void ${n}_start() {`,
  `  digitalWrite(${pins.dio}, HIGH); digitalWrite(${pins.clk}, HIGH); delayMicroseconds(5);`,
  `  digitalWrite(${pins.dio}, LOW); delayMicroseconds(5); digitalWrite(${pins.clk}, LOW);`,
  `}`,
  `void ${n}_stop() {`,
  `  digitalWrite(${pins.clk}, LOW); digitalWrite(${pins.dio}, LOW); delayMicroseconds(5);`,
  `  digitalWrite(${pins.clk}, HIGH); delayMicroseconds(5); digitalWrite(${pins.dio}, HIGH);`,
  `}`,
  `void ${n}_write(uint8_t value) {`,
  `  for (uint8_t bit = 0; bit < 8; bit++) {`,
  `    digitalWrite(${pins.clk}, LOW);`,
  `    digitalWrite(${pins.dio}, (value >> bit) & 1);`,
  `    delayMicroseconds(5);`,
  `    digitalWrite(${pins.clk}, HIGH);`,
  `    delayMicroseconds(5);`,
  `  }`,
  `  digitalWrite(${pins.clk}, LOW); digitalWrite(${pins.dio}, HIGH); delayMicroseconds(5);`,
  `  digitalWrite(${pins.clk}, HIGH); delayMicroseconds(5); digitalWrite(${pins.clk}, LOW);`,
  `}`,
  `void ${n}_show(const String& text) {`,
  `  uint8_t cells[4] = {0, 0, 0, 0};`,
  `  int count = 0;`,
  `  for (unsigned int i = 0; i < text.length(); i++) {`,
  `    char ch = toupper(text.charAt(i));`,
  `    if (ch == '.' && count > 0 && !(cells[count - 1] & 0x80)) { cells[count - 1] |= 0x80; continue; }`,
  `    if (count >= 4) break;`,
  `    if (ch < 32 || ch > 95) ch = ' ';`,
  `    cells[count++] = pgm_read_byte(&${n}_font[ch - 32]);`,
  `  }`,
  `  ${n}_start(); ${n}_write(0x40); ${n}_stop();`,
  `  ${n}_start(); ${n}_write(0xC0);`,
  `  for (uint8_t i = 0; i < 4; i++) ${n}_write(cells[i]);`,
  `  ${n}_stop();`,
  `  ${n}_start(); ${n}_write(0x8F); ${n}_stop();`,
  `}`,
];

/** The MAX7219 8-digit module: `<n>_send` as the matrix has it, and `<n>_show(text)` in Code B (digit 0 is the rightmost). */
export const digits8Cpp = (n: string, pins: { din: string; cs: string; clk: string }, notes: { send: string; codeB: string }): string[] => [
  ...matrixCpp(n, pins, notes.send),
  `// ${notes.codeB}`,
  `uint8_t ${n}_code(char ch) {`,
  `  if (ch >= '0' && ch <= '9') return ch - '0';`,
  `  if (ch == '-') return 10;`,
  `  if (ch == 'E') return 11;`,
  `  if (ch == 'H') return 12;`,
  `  if (ch == 'L') return 13;`,
  `  if (ch == 'P') return 14;`,
  `  return 15;`,
  `}`,
  `void ${n}_show(const String& text) {`,
  `  uint8_t codes[8];`,
  `  int count = 0;`,
  `  for (unsigned int i = 0; i < text.length(); i++) {`,
  `    char ch = toupper(text.charAt(i));`,
  `    if (ch == '.' && count > 0 && !(codes[count - 1] & 0x80)) { codes[count - 1] |= 0x80; continue; }`,
  `    if (count >= 8) break;`,
  `    codes[count++] = ${n}_code(ch);`,
  `  }`,
  `  for (uint8_t digit = 0; digit < 8; digit++) ${n}_send(digit + 1, digit < count ? codes[count - 1 - digit] : 0x0F);`,
  `}`,
];
/** Its start-up: display test off, Code B decoding for all 8 digits, all 8 scanned, low brightness, blank, leave shutdown. */
export const digits8SetupCpp = (n: string): string[] => [
  `${n}_send(0x0F, 0);`,
  `${n}_send(0x09, 0xFF);`,
  `${n}_send(0x0B, 7);`,
  `${n}_send(0x0A, ${MATRIX_INTENSITY});`,
  `${n}_show("");`,
  `${n}_send(0x0C, 1);`,
];

/** The HT16K33 quad alphanumeric backpack over Wire: `<n>_cmd(byte)` and `<n>_show(text)` (four 14-segment digits, 16 bits each, low byte first). */
export const alphaCpp = (n: string, notes: { font: string; ram: string }, address = HT16K33_ADDRESS): string[] => [
  `// ${notes.font}`,
  `static const uint16_t ${n}_font[] PROGMEM = {`,
  ...hexes(FOURTEEN_SEG.slice(32, 96), 4, 8),
  `};`,
  `// ${notes.ram}`,
  `void ${n}_cmd(uint8_t command) {`,
  `  Wire.beginTransmission(0x${address.toString(16)});`,
  `  Wire.write(command);`,
  `  Wire.endTransmission();`,
  `}`,
  `void ${n}_show(const String& text) {`,
  `  uint16_t cells[4] = {0, 0, 0, 0};`,
  `  int count = 0;`,
  `  for (unsigned int i = 0; i < text.length(); i++) {`,
  `    char ch = toupper(text.charAt(i));`,
  `    if (ch == '.' && count > 0 && !(cells[count - 1] & 0x4000)) { cells[count - 1] |= 0x4000; continue; }`,
  `    if (count >= 4) break;`,
  `    if (ch < 32 || ch > 95) ch = ' ';`,
  `    cells[count++] = pgm_read_word(&${n}_font[ch - 32]);`,
  `  }`,
  `  Wire.beginTransmission(0x${address.toString(16)});`,
  `  Wire.write((uint8_t)0x00);`,
  `  for (uint8_t i = 0; i < 4; i++) { Wire.write(cells[i] & 0xFF); Wire.write(cells[i] >> 8); }`,
  `  Wire.endTransmission();`,
  `}`,
];
/** Its start-up: oscillator on, display on without blinking, full brightness, blank. */
export const alphaSetupCpp = (n: string): string[] => [`${n}_cmd(0x21);`, `${n}_cmd(0x81);`, `${n}_cmd(0xEF);`, `${n}_show("");`];

/**
 * The e-paper over its five lines and a software SPI (shiftOut, mode 0, most
 * significant bit first): `<n>_show(mode)` resets the chip, sets the panel up
 * for 250 x 122 pixels, writes a whole picture into the BW RAM (mode 0 white,
 * 1 black, 2 stripes, 3 a box) and starts a refresh, waiting on BUSY.
 */
export const epaperCpp = (n: string, pins: { din: string; clk: string; cs: string; dc: string; rst: string; busy: string }, notes: { spi: string; init: string; wait: string }): string[] => [
  `// ${notes.spi}`,
  `void ${n}_byte(uint8_t value, bool isData) {`,
  `  digitalWrite(${pins.dc}, isData ? HIGH : LOW);`,
  `  digitalWrite(${pins.cs}, LOW);`,
  `  shiftOut(${pins.din}, ${pins.clk}, MSBFIRST, value);`,
  `  digitalWrite(${pins.cs}, HIGH);`,
  `}`,
  `// ${notes.wait}`,
  `void ${n}_wait() {`,
  `  while (digitalRead(${pins.busy}) == HIGH) delay(10);`,
  `}`,
  `bool ${n}_black(uint8_t mode, int x, int y) {`,
  `  if (x >= ${EPAPER_WIDTH}) return false;`,
  `  if (mode == 1) return true;`,
  `  if (mode == 2) return (y / 10) % 2 == 0;`,
  `  if (mode == 3) return x < 4 || y < 4 || x >= ${EPAPER_WIDTH - 4} || y >= ${EPAPER_HEIGHT - 4};`,
  `  return false;`,
  `}`,
  `// ${notes.init}`,
  `void ${n}_show(uint8_t mode) {`,
  `  digitalWrite(${pins.rst}, LOW); delay(10);`,
  `  digitalWrite(${pins.rst}, HIGH); delay(10);`,
  `  ${n}_wait();`,
  `  ${n}_byte(0x12, false); ${n}_wait();`,
  `  ${n}_byte(0x01, false); ${n}_byte(${EPAPER_HEIGHT - 1}, true); ${n}_byte(0x00, true); ${n}_byte(0x00, true);`,
  `  ${n}_byte(0x11, false); ${n}_byte(0x03, true);`,
  `  ${n}_byte(0x44, false); ${n}_byte(0x00, true); ${n}_byte(0x0F, true);`,
  `  ${n}_byte(0x45, false); ${n}_byte(0x00, true); ${n}_byte(0x00, true); ${n}_byte(${EPAPER_HEIGHT - 1}, true); ${n}_byte(0x00, true);`,
  `  ${n}_byte(0x4E, false); ${n}_byte(0x00, true);`,
  `  ${n}_byte(0x4F, false); ${n}_byte(0x00, true); ${n}_byte(0x00, true);`,
  `  ${n}_byte(0x24, false);`,
  `  for (int y = 0; y < ${EPAPER_HEIGHT}; y++) {`,
  `    for (int xb = 0; xb < 16; xb++) {`,
  `      uint8_t value = 0xFF;`,
  `      for (uint8_t bit = 0; bit < 8; bit++) if (${n}_black(mode, xb * 8 + bit, y)) value &= ~(0x80 >> bit);`,
  `      ${n}_byte(value, true);`,
  `    }`,
  `  }`,
  `  ${n}_byte(0x22, false); ${n}_byte(0xF7, true);`,
  `  ${n}_byte(0x20, false);`,
  `  ${n}_wait();`,
  `}`,
];
