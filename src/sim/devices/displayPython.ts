// The Python that drives the two displays, written once for every Python
// shell: the scripted helpers show it as their source, and real MicroPython
// runs it. `lcdPython` is the body of a function that has `lines` (a list of
// text), `time`, and either a MicroPython `i2c` or an open smbus2 `bus`;
// `matrixPython` is the body of one that has `rows` and the matrix's three
// pins as the shell's own output objects (MicroPython `Pin`s named `din`,
// `cs` and `clk` unless told how else to write one: gpiozero's devices and
// Hobot.GPIO's channels, R177).

import { LCD1602_ADDRESS } from "./lcd1602";

const ADDR = `0x${LCD1602_ADDRESS.toString(16)}`;

/** Text onto the 16x2 LCD through its PCF8574 backpack: the HD44780's start-up, then each line at its address. */
export function lcdPython(io: "machine" | "smbus", indent: string): string[] {
  const port =
    io === "machine"
      ? [`    i2c.writeto(${ADDR}, bytes(bits))`]
      : ["    for b in bits:", `        bus.write_byte(${ADDR}, b)`];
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
