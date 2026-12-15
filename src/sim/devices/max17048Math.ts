// The MAX17048's one copy of the numbers, from Maxim's (now Analog Devices')
// datasheet 19-6171 Rev 7, "Register Summary" (Table 2): VCELL is 78.125 µV a
// bit, SOC is 1 %/256, the part answers at 0x36 (Adafruit's guide) and a host
// reads both at once from 0x02 (the register pointer moves on a byte at a
// time). The Serial Monitor sketch, the scripted shells and the starter
// program all spell these same steps.

export const MAX17048_ADDRESS = 0x36;
export const MAX17048_REG = { vcell: 0x02, soc: 0x04, mode: 0x06, version: 0x08, hibrt: 0x0a, config: 0x0c, valrt: 0x14, crate: 0x16, id: 0x18, status: 0x1a, cmd: 0xfe } as const;
/** "78.125µV/cell" per bit of VCELL. */
export const MAX17048_VCELL_LSB = 78.125e-6;
/** "1%/256": SOC's low byte is a 256th of a percent. */
export const MAX17048_SOC_LSB = 1 / 256;
/** Power-up values from the register summary: CONFIG 0x971C, VALRT 0x00FF, HIBRT 0x8030, STATUS 0x01__ (RI set at power-up), VERSION 0x001_. */
export const MAX17048_DEFAULTS = { config: 0x971c, valrt: 0x00ff, hibrt: 0x8030, status: 0x0100, version: 0x0010 } as const;

/** The cell curve the console uses when no battery part reports its charge: empty 3.0 V, 3.7 V at half, 4.2 V full (the 1S LiPo part's own). */
export const CELL_CURVE = { empty: 3.0, half: 3.7, full: 4.2 } as const;

/** Charge (%) of a 1S cell at `volts`, along the console's own curve. */
export function percentFromVolts(volts: number): number {
  const { empty, half, full } = CELL_CURVE;
  const p = volts <= half ? ((volts - empty) / (half - empty)) * 50 : 50 + ((volts - half) / (full - half)) * 50;
  return Math.min(100, Math.max(0, p));
}

/** VCELL's 16-bit register for a cell at `volts`. */
export const vcellRegister = (volts: number): number => Math.min(0xffff, Math.max(0, Math.round(volts / MAX17048_VCELL_LSB)));
/** SOC's 16-bit register for `percent`. */
export const socRegister = (percent: number): number => Math.min(0xffff, Math.max(0, Math.round(percent / MAX17048_SOC_LSB)));

/** What a host makes of the four bytes read from 0x02: volts, then percent. */
export function gaugeReading(bytes: readonly number[]): { volts: number; percent: number } {
  const vcell = (bytes[0] << 8) | bytes[1];
  return { volts: vcell * MAX17048_VCELL_LSB, percent: bytes[2] + bytes[3] / 256 };
}

/** The Python a program uses: read VCELL and SOC in one go and return (volts, percent). */
export function gaugePython(api: "machine" | "smbus", pad: string): string[] {
  const read = api === "machine" ? "i2c.readfrom_mem(0x36, 0x02, 4)  # VCELL then SOC, two bytes each" : "bytes(bus.read_i2c_block_data(0x36, 0x02, 4))  # VCELL then SOC, two bytes each";
  return [
    `data = ${read}`,
    "volts = ((data[0] << 8) | data[1]) * 78.125e-6  # 78.125 uV a step",
    "percent = data[2] + data[3] / 256  # the low byte is a 256th of a percent",
    "return round(volts, 2), round(percent, 1)",
  ].map((l) => pad + l);
}
