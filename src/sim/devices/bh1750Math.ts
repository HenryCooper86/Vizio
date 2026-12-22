// The BH1750's measurement, the one copy: the opcodes the device model
// answers and the steps a host takes (write the continuous H-resolution
// opcode, wait, read two bytes, divide by 1.2). The Serial Monitor shell and
// the scripted helpers run `luxReading`; the sketch and the Python helper
// source carry the same steps as code (`luxPython`). Opcodes, the address rule
// and the 1.2 are from ROHM's BH1750FVI technical note (No.11046EDT01,
// Rev.D): "Instruction Set Architecture", "Slave Address" and the worked
// example "( 2^15 + 2^9 + 2^8 + 2^7 + 2^4 ) / 1.2 ≒ 28067 [ lx ]".

/** "ADDR = 'L' → 0100011": 0x23; "ADDR = 'H' ( ADDR ≧ 0.7VCC ) → 1011100": 0x5C. */
export const BH1750_ADDRESS = 0x23;
export const BH1750_ADDRESS_HIGH = 0x5c;
/** The addresses a host tries, in order. */
export const LUX_ADDRESSES = [BH1750_ADDRESS, BH1750_ADDRESS_HIGH] as const;

export const BH1750_OP = {
  powerDown: 0x00,
  powerOn: 0x01,
  reset: 0x07,
  contHigh: 0x10,
  contHigh2: 0x11,
  contLow: 0x13,
  onceHigh: 0x20,
  onceHigh2: 0x21,
  onceLow: 0x23,
} as const;

/** "Illuminance = count / 1.2" ("Measurement accuracy 1.2", ROHM). */
export const BH1750_COUNTS_PER_LUX = 1.2;
/** MTreg's default, "0100_0101" = 69, and its changeable range 31..254 (ROHM). */
export const BH1750_MTREG = { default: 69, min: 31, max: 254 } as const;

/** The simulation's own knob span, not a figure about the part. */
export const BH1750_SIM_LUX = { min: 0, max: 10000, step: 5, start: 300 } as const;

/** The I²C a host talks through, at one address. */
export type LuxBus = { write(bytes: number[]): void; read(count: number, register: number | undefined): number[] };

/**
 * One reading, step for step as the helpers and the sketch do it: the
 * continuous H-resolution opcode, then two bytes, high first. Lux, or null
 * when the sensor did not answer.
 */
export function luxReading(bus: LuxBus): number | null {
  bus.write([BH1750_OP.contHigh]);
  const word = bus.read(2, undefined);
  if (word.length !== 2) return null;
  return ((word[0] << 8) | word[1]) / BH1750_COUNTS_PER_LUX;
}

/**
 * The Python lines of `lux()`'s body, the source twin of `luxReading`: `api`
 * "machine" talks with MicroPython's `i2c.writeto` / `readfrom` (an `i2c` in
 * scope), "smbus" with smbus2 on `bus` (inside the caller's `with SMBus(...) as
 * bus:`). `pad` indents them. The result is lux to one decimal. `only` is the one
 * address to read, for a design with two of them.
 */
export function luxPython(api: "machine" | "smbus", pad: string, only?: number): string[] {
  const a0 = "0x" + BH1750_ADDRESS.toString(16).toUpperCase();
  const a1 = "0x" + BH1750_ADDRESS_HIGH.toString(16).toUpperCase();
  const op = "0x" + BH1750_OP.contHigh.toString(16).toUpperCase();
  const lines =
    api === "machine"
      ? [
          only ? `addr = 0x${only.toString(16).toUpperCase()}` : `addr = ${a0} if ${a0} in i2c.scan() else ${a1}  # ADDR low (or open): ${a0}; ADDR at 0.7 x VCC or more: ${a1}`,
          `i2c.writeto(addr, b'\\x10')  # continuous H-resolution mode (powers the chip on too)`,
          "time.sleep_ms(180)  # the first result takes up to 180 ms",
          "data = i2c.readfrom(addr, 2)  # high byte, then low byte",
        ]
      : [
          ...(only
            ? [`addr = 0x${only.toString(16).toUpperCase()}`, `bus.write_byte(addr, ${op})  # continuous H-resolution mode (powers the chip on too)`]
            : [
                `addr = ${a0}`,
                "try:",
                `    bus.write_byte(addr, ${op})  # continuous H-resolution mode (powers the chip on too)`,
                "except OSError:",
                `    addr = ${a1}  # ADDR at 0.7 x VCC or more`,
                `    bus.write_byte(addr, ${op})`,
              ]),
          "time.sleep(0.18)  # the first result takes up to 180 ms",
          `data = bus.read_i2c_block_data(addr, ${op}, 2)  # the opcode again as the register byte, then high and low byte`,
        ];
  return [...lines, "return round(((data[0] << 8) | data[1]) / 1.2, 1)  # lux = count / 1.2"].map((l) => pad + l);
}
