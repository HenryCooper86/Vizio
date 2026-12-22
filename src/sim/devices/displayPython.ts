// The Python that drives the two displays, written once for every Python
// shell: the scripted helpers show it as their source, and real MicroPython
// runs it. `lcdPython` is the body of a function that has `lines` (a list of
// text), `time`, and either a MicroPython `i2c` or an open smbus2 `bus`;
// `matrixPython` is the body of one that has `rows` and the matrix's three
// pins as the shell's own output objects (MicroPython `Pin`s named `din`,
// `cs` and `clk` unless told how else to write one: gpiozero's devices and
// Hobot.GPIO's channels, R177).

import { EPAPER_HEIGHT, EPAPER_WIDTH } from "./epaper";
import { HT16K33_ADDRESS } from "./ht16k33";
import { LCD1602_ADDRESS } from "./lcd1602";
import { FOURTEEN_SEG, SEVEN_SEG } from "./segmentFonts";

const ADDR = `0x${LCD1602_ADDRESS.toString(16)}`;

/** Text onto the 16x2 LCD through its PCF8574 backpack: the HD44780's start-up, then each line at its address. */
export function lcdPython(io: "machine" | "smbus", indent: string, addr = ADDR): string[] {
  const port =
    io === "machine"
      ? [`    i2c.writeto(${addr}, bytes(bits))`]
      : ["    for b in bits:", `        bus.write_byte(${addr}, b)`];
  return [
    "def port(*bits):",
    "    # the backpack's PCF8574: bit 0 is RS, bit 2 is E, bit 3 the backlight, bits 4-7 the display's D4-D7",
    ...port,
    "def send(value, rs=0):",
    "    # a byte goes as two halves; the display takes each on the falling edge of E",
    "    hi = (value & 0xF0) | 0x08 | rs",
    "    lo = ((value << 4) & 0xF0) | 0x08 | rs",
    "    port(hi | 0x04, hi, lo | 0x04, lo)",
    "for half in (0x30, 0x30, 0x30, 0x20):  # start-up: 8-bit mode three times, then 4-bit mode",
    "    port(half | 0x0C, half | 0x08)",
    "    time.sleep(0.005)",
    "for command in (0x28, 0x0C, 0x06, 0x01):  # 2 lines, display on, count up, clear",
    "    send(command)",
    "    time.sleep(0.002)",
    "for row, text in enumerate(lines):",
    "    send(0x80 | (0x40 * row))  # line 1 starts at address 0x00, line 2 at 0x40",
    "    for ch in text[:16]:",
    "        send(ord(ch), 1)",
  ].map((l) => indent + l);
}

/** How a shell's Python puts a level (an expression, or "0"/"1") on one of the matrix's three pins. */
export type MatrixWrite = (pin: "din" | "cs" | "clk", level: string) => string;
/** MicroPython's `Pin`s named `din`, `cs` and `clk`, already outputs. */
const machineWrite: MatrixWrite = (pin, level) => `${pin}.value(${level})`;

/**
 * Eight row bytes onto the MAX7219 matrix: 16 bits a packet, the register
 * first, taken when CS goes high. `write` says how the shell's own pin
 * objects take a level (MicroPython's `Pin.value` when left out).
 */
export function matrixPython(indent: string, write: MatrixWrite = machineWrite): string[] {
  return [
    "def send(register, value):",
    `    ${write("cs", "0")}`,
    "    for bit in range(15, -1, -1):",
    `        ${write("din", "((register << 8 | value) >> bit) & 1")}`,
    `        ${write("clk", "1")}`,
    `        ${write("clk", "0")}`,
    `    ${write("cs", "1")}`,
    "# display test off, no decoding, all 8 rows, low brightness, leave shutdown",
    "for register, value in ((0x0F, 0), (0x09, 0), (0x0B, 7), (0x0A, 1), (0x0C, 1)):",
    "    send(register, value)",
    "for row in range(8):",
    "    send(row + 1, rows[row] if row < len(rows) else 0)",
  ].map((l) => indent + l);
}

// ---- The segment displays and the e-paper (R199) ---------------------------

/** How a shell's Python puts a level on one of a display's pins, named by role (`clk`, `dio`, `din`, `cs`, `dc`, `rst`). */
export type PinWrite = (pin: string, level: string) => string;
const pinValue: PinWrite = (pin, level) => `${pin}.value(${level})`;

const tuple = (values: readonly number[], width: number, per: number, indent: string): string[] => {
  const rows: string[] = [];
  for (let i = 0; i < values.length; i += per) rows.push(`${indent}` + values.slice(i, i + per).map((v) => "0x" + v.toString(16).padStart(width, "0").toUpperCase()).join(", ") + ",");
  return rows;
};

/**
 * The body of a function with `text` that shows it on a TM1637 4-digit display:
 * the data command, the address command with the four digits' segments and the
 * display control command, each frame started with DIO falling while CLK is
 * high and ended with DIO rising while CLK is high. The pins are `clk` and `dio`.
 */
export function tm1637Python(indent: string, write: PinWrite = pinValue): string[] {
  return [
    "# segments of ASCII 32 to 95: bit 0 is segment a, bit 6 g, bit 7 the point (Adafruit's LED Backpack seven-segment font)",
    "font = (",
    ...tuple(SEVEN_SEG.slice(0, 64), 2, 12, "    "),
    ")",
    "cells = [0, 0, 0, 0]",
    "count = 0",
    "for ch in text.upper():",
    "    if ch == '.' and count > 0 and not cells[count - 1] & 0x80:",
    "        cells[count - 1] |= 0x80",
    "        continue",
    "    if count >= 4:",
    "        break",
    "    code = ord(ch)",
    "    cells[count] = font[code - 32] if 32 <= code <= 95 else 0",
    "    count += 1",
    "def start():",
    `    ${write("dio", "1")}`,
    `    ${write("clk", "1")}`,
    `    ${write("dio", "0")}`,
    `    ${write("clk", "0")}`,
    "def stop():",
    `    ${write("clk", "0")}`,
    `    ${write("dio", "0")}`,
    `    ${write("clk", "1")}`,
    `    ${write("dio", "1")}`,
    "def send(value):",
    "    # low bit first, then a ninth clock for the chip's ACK",
    "    for bit in range(8):",
    `        ${write("clk", "0")}`,
    `        ${write("dio", "(value >> bit) & 1")}`,
    `        ${write("clk", "1")}`,
    `    ${write("clk", "0")}`,
    `    ${write("dio", "1")}`,
    `    ${write("clk", "1")}`,
    `    ${write("clk", "0")}`,
    "start()",
    "send(0x40)",
    "stop()",
    "start()",
    "send(0xC0)",
    "for cell in cells:",
    "    send(cell)",
    "stop()",
    "start()",
    "send(0x8F)  # display on, full brightness",
    "stop()",
  ].map((l) => indent + l);
}

/**
 * The body of a function with `text` that shows it on a MAX7219 8-digit
 * module: Code B decoding for all digits (0-9, -, E, H, L, P, blank; a `.`
 * after a character lights its point), digit 1 the rightmost. The pins are
 * `din`, `cs` and `clk`.
 */
export function digits8Python(indent: string, write: PinWrite = pinValue): string[] {
  return [
    "def send(register, value):",
    `    ${write("cs", "0")}`,
    "    for bit in range(15, -1, -1):",
    `        ${write("din", "((register << 8 | value) >> bit) & 1")}`,
    `        ${write("clk", "1")}`,
    `        ${write("clk", "0")}`,
    `    ${write("cs", "1")}`,
    "# display test off, Code B decoding for all 8 digits, all 8 scanned, low brightness",
    "for register, value in ((0x0F, 0), (0x09, 0xFF), (0x0B, 7), (0x0A, 1)):",
    "    send(register, value)",
    "codes = []",
    "for ch in text.upper():",
    "    if ch == '.' and codes and not codes[-1] & 0x80:",
    "        codes[-1] |= 0x80",
    "        continue",
    "    if len(codes) >= 8:",
    "        break",
    "    codes.append('0123456789-EHLP '.find(ch) if ch in '0123456789-EHLP ' else 15)",
    "for digit in range(8):",
    "    send(digit + 1, codes[len(codes) - 1 - digit] if digit < len(codes) else 15)",
    "send(0x0C, 1)  # leave shutdown",
  ].map((l) => indent + l);
}

/**
 * The body of a function with `text` that shows it on the HT16K33 quad
 * alphanumeric backpack (0x70): oscillator on, display on, full brightness,
 * then four 16-bit segment words from RAM address 0, low byte first. `machine`
 * has a MicroPython `i2c`, `smbus` an open smbus2 `bus`.
 */
export function alphaPython(io: "machine" | "smbus", indent: string, addr = `0x${HT16K33_ADDRESS.toString(16)}`): string[] {
  const command = io === "machine" ? `i2c.writeto(${addr}, bytes([value]))` : `bus.write_byte(${addr}, value)`;
  const ram = io === "machine" ? `i2c.writeto(${addr}, bytes([0] + data))` : `bus.write_i2c_block_data(${addr}, 0, data)`;
  return [
    "# segments of ASCII 32 to 95 as 14-segment words, bit 14 the point (Adafruit's LED Backpack alphanumeric font)",
    "font = (",
    ...tuple(FOURTEEN_SEG.slice(32, 96), 4, 8, "    "),
    ")",
    "cells = [0, 0, 0, 0]",
    "count = 0",
    "for ch in text.upper():",
    "    if ch == '.' and count > 0 and not cells[count - 1] & 0x4000:",
    "        cells[count - 1] |= 0x4000",
    "        continue",
    "    if count >= 4:",
    "        break",
    "    code = ord(ch)",
    "    cells[count] = font[code - 32] if 32 <= code <= 95 else 0",
    "    count += 1",
    "for value in (0x21, 0x81, 0xEF):  # oscillator on, display on, full brightness",
    `    ${command}`,
    "data = []",
    "for cell in cells:",
    "    data += [cell & 0xFF, cell >> 8]",
    ram,
  ].map((l) => indent + l);
}

/**
 * The body of a function with `pattern` ("white", "black", "stripes" or "box")
 * that draws it on the 2.13 inch e-paper: reset, 250 gate lines, the RAM
 * window, the picture into the BW RAM (0 is black), then display update 0xF7
 * and master activation, waiting on BUSY. The pins are `din`, `clk`, `cs`, `dc`
 * and `rst`; `busy` is read as the expression `busy`.
 */
export function epaperPython(indent: string, write: PinWrite = pinValue, busy = "busy.value()"): string[] {
  const rows = EPAPER_HEIGHT;
  return [
    "def send(value, data):",
    "    # software SPI, mode 0: DC low is a command, DC high is data",
    `    ${write("dc", "data")}`,
    `    ${write("cs", "0")}`,
    "    for bit in range(7, -1, -1):",
    `        ${write("din", "(value >> bit) & 1")}`,
    `        ${write("clk", "1")}`,
    `        ${write("clk", "0")}`,
    `    ${write("cs", "1")}`,
    "def wait():",
    "    # BUSY is high while the chip works",
    `    while ${busy}:`,
    "        time.sleep(0.01)",
    "def black(x, y):",
    `    if x >= ${EPAPER_WIDTH}:`,
    "        return False",
    "    if pattern == 'black':",
    "        return True",
    "    if pattern == 'stripes':",
    "        return (y // 10) % 2 == 0",
    "    if pattern == 'box':",
    `        return x < 4 or y < 4 or x >= ${EPAPER_WIDTH - 4} or y >= ${rows - 4}`,
    "    return False",
    `${write("rst", "0")}`,
    "time.sleep(0.01)",
    `${write("rst", "1")}`,
    "time.sleep(0.01)",
    "wait()",
    "send(0x12, 0)  # software reset",
    "wait()",
    `for command, values in ((0x01, (${rows - 1}, 0, 0)), (0x11, (3,)), (0x44, (0, 15)), (0x45, (0, 0, ${rows - 1}, 0)), (0x4E, (0,)), (0x4F, (0, 0))):`,
    "    send(command, 0)",
    "    for value in values:",
    "        send(value, 1)",
    "send(0x24, 0)",
    `for y in range(${rows}):`,
    "    for xb in range(16):",
    "        value = 0xFF",
    "        for bit in range(8):",
    "            if black(xb * 8 + bit, y):",
    "                value &= ~(0x80 >> bit)",
    "        send(value, 1)",
    "send(0x22, 0)",
    "send(0xF7, 1)",
    "send(0x20, 0)  # master activation: the refresh starts, BUSY goes high",
    "wait()",
  ].map((l) => (l === "" ? l : indent + l));
}
