// The VL53L0X's single-shot range, the one copy: the register numbers the
// device model answers, and the steps a host takes (write 0x01 to SYSRANGE_START,
// wait for RESULT_INTERRUPT_STATUS, read the two bytes at 0x1E, write
// SYSTEM_INTERRUPT_CLEAR). The Serial Monitor shell and the scripted helpers
// run `rangeMm`; the sketch and the Python helper source carry the same steps as
// code (`rangePython`). Register numbers are from ST's VL53L0X API, as the
// Pololu and Adafruit drivers use them (see vl53l0x.ts).

export const VL53L0X_ADDRESS = 0x29;
export const VL53L0X_MODEL_ID = 0xee;
export const VL53L0X_REVISION = 0x10;
export const VL53L0X_REG = {
  sysrangeStart: 0x00,
  interruptClear: 0x0b,
  interruptStatus: 0x13,
  rangeStatus: 0x14,
  rangeMm: 0x1e,
  modelId: 0xc0,
  revision: 0xc2,
} as const;
/** What the range registers read when no target comes back (ST's API: 8190, or 8191 for an invalid measurement). */
export const VL53L0X_NO_TARGET = 8190;
/** The simulation's own range: the knob's span, and the top past which nothing is seen. Not a catalog figure. */
export const VL53L0X_SIM_RANGE_MM = { min: 0, top: 2000, knobMax: 2200, step: 10, start: 300 } as const;

/** The I²C a host talks through. */
export type RangeBus = { write(bytes: number[]): void; read(count: number, register: number): number[] };

/**
 * One single-shot range, step for step as the helpers and the sketch do it:
 * the distance in mm (8190 or 8191 when no target came back), or null when
 * the sensor did not answer or never finished.
 */
export function rangeMm(bus: RangeBus): number | null {
  bus.write([VL53L0X_REG.sysrangeStart, 0x01]);
  const status = bus.read(1, VL53L0X_REG.interruptStatus)[0] ?? 0;
  const word = bus.read(2, VL53L0X_REG.rangeMm);
  if ((status & 0x07) === 0 || word.length !== 2) return null;
  bus.write([VL53L0X_REG.interruptClear, 0x01]);
  return (word[0] << 8) | word[1];
}

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/**
 * The Python lines of `range_mm`'s body, the source twin of `rangeMm`: `api`
 * "machine" talks with MicroPython's `i2c.readfrom_mem` / `writeto_mem` (an
 * `i2c` in scope), "smbus" with smbus2 on `bus` (inside the caller's `with
 * SMBus(...) as bus:`). `pad` indents them.
 */
export function rangePython(api: "machine" | "smbus", pad: string): string[] {
  const a = hex(VL53L0X_ADDRESS);
  const wr = (reg: number, v: number) => (api === "machine" ? `i2c.writeto_mem(${a}, ${hex(reg)}, b'\\x${v.toString(16).padStart(2, "0")}')` : `bus.write_byte_data(${a}, ${hex(reg)}, ${hex(v)})`);
  const rd = (reg: number, n: number) => (api === "machine" ? `i2c.readfrom_mem(${a}, ${hex(reg)}, ${n})` : `bytes(bus.read_i2c_block_data(${a}, ${hex(reg)}, ${n}))`);
  return [
    `${wr(VL53L0X_REG.sysrangeStart, 0x01)}  # SYSRANGE_START: one measurement`,
    "for _ in range(20):",
    `    if ${rd(VL53L0X_REG.interruptStatus, 1)}[0] & 0x07:  # RESULT_INTERRUPT_STATUS: a sample is ready`,
    "        break",
    `    ${api === "machine" ? "time.sleep_ms(5)" : "time.sleep(0.005)"}`,
    "else:",
    "    raise OSError('the VL53L0X did not finish a measurement')",
    `data = ${rd(VL53L0X_REG.rangeMm, 2)}  # RESULT_RANGE_STATUS + 10: the distance in mm, big-endian`,
    `${wr(VL53L0X_REG.interruptClear, 0x01)}  # SYSTEM_INTERRUPT_CLEAR`,
    "return (data[0] << 8) | data[1]  # 8190 or 8191 means no target",
  ].map((l) => pad + l);
}
