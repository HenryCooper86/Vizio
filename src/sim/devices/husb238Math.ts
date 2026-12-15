// The HUSB238's one copy of the numbers, from the registers Adafruit's library
// (Adafruit_HUSB238) names and the datasheet it links: PD_STATUS0 (0x00:
// source voltage in bits 7:4, current in bits 3:0), PD_STATUS1 (0x01), the six
// SRC_PDO_xV registers (0x02..0x07: bit 7 detected, bits 3:0 current),
// SRC_PDO (0x08, the choice in bits 7:4) and GO_COMMAND (0x09). The address is
// 0x08. The Serial Monitor sketch, the scripted shells and the starter
// program spell the same reads.

export const HUSB238_ADDRESS = 0x08;
export const HUSB238_REG = { status0: 0x00, status1: 0x01, pdo5: 0x02, pdo20: 0x07, srcPdo: 0x08, go: 0x09 } as const;
/** The six voltages a source may offer, by SRC_PDO register order (5, 9, 12, 15, 18, 20 V). */
export const HUSB238_VOLTS = [5, 9, 12, 15, 18, 20] as const;
/** PD_STATUS0's voltage code: 0 unattached, then 1..6 for the voltages above. */
export const voltCode = (volts: number): number => HUSB238_VOLTS.indexOf(volts as (typeof HUSB238_VOLTS)[number]) + 1;
/** SRC_PDO's selection codes (bits 7:4): 5 V is 1, 9 V 2, 12 V 3, 15 V 8, 18 V 9, 20 V 0xA. */
export const SELECT_CODE = [1, 2, 3, 8, 9, 0xa] as const;
/** The current codes, 0..15: 0.5, 0.7, 1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0, 3.25, 3.5, 4.0, 4.5, 5.0 A. */
export const CURRENT_AMPS = [0.5, 0.7, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 4, 4.5, 5] as const;
export const currentCode = (amps: number): number => Math.max(0, CURRENT_AMPS.findIndex((a) => a >= amps));
/** GO_COMMAND's values: request the selected PDO, ask for the source's capabilities, hard reset. */
export const HUSB238_GO = { request: 0b00001, capabilities: 0b00100, reset: 0b10000 } as const;

/** What a host makes of PD_STATUS0: the contract's volts and amps, or null when unattached. */
export function contractOf(status0: number): { volts: number; amps: number } | null {
  const code = (status0 >> 4) & 0xf;
  return code >= 1 && code <= 6 ? { volts: HUSB238_VOLTS[code - 1], amps: CURRENT_AMPS[status0 & 0xf] } : null;
}

/** The Python a program uses: read PD_STATUS0 and return (volts, amps), or None when unattached. */
export function pdPython(api: "machine" | "smbus", pad: string): string[] {
  const read = api === "machine" ? "i2c.readfrom_mem(0x08, 0x00, 1)[0]" : "bus.read_byte_data(0x08, 0x00)";
  return [
    `status = ${read}  # PD_STATUS0: voltage in the high four bits, current in the low four`,
    "volts = {1: 5, 2: 9, 3: 12, 4: 15, 5: 18, 6: 20}.get(status >> 4)  # 0 means no charger",
    "amps = (0.5, 0.7, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 4, 4.5, 5)[status & 0xF]",
    "return volts, amps",
  ].map((l) => pad + l);
}
