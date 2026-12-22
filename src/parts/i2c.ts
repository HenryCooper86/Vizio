// A part's place on the I²C bus (ruling R218): the 7-bit address it answers
// at as shipped, and the one way its maker gives to change it. The checks, the
// simulator, the Serial Monitor and the starter program all read an address
// through `i2cAddress`, so none of them can hold another figure.

import type { PartDef, SettingDef, SettingValues } from "./types";

export type I2cFacts = {
  /** The address as shipped, 7 bits. */
  address: number;
  /** The maker's page that gives it. */
  source: string;
  /** An address pin on the header: `address` is what it answers at with the pin held `when`. */
  pin?: { id: string; when: "high" | "low"; address: number };
  /**
   * The address is set on the board itself, so the maker says which it is in
   * the part's `I2C_SETTING`: solder jumpers they can bridge, or a unit that
   * was built with the other address.
   */
  chosen?: "jumpers" | "unit";
  /**
   * The address moves only in software, and only while every other part like
   * it is held off the bus by this pin (the VL53L0X's SHDN).
   */
  heldOffBy?: string;
};

/** The setting that holds a board-set address, its value the address as "0x41". */
export const I2C_SETTING = "address";

export const hexAddress = (a: number) => `0x${a.toString(16).toUpperCase().padStart(2, "0")}`;

/** The addresses a part's setting offers, in its own order: none for a part without one. */
export const settingAddresses = (def: PartDef): number[] => {
  const s = def.settings?.find((x) => x.id === I2C_SETTING);
  return s?.type === "choice" ? s.options.map((o) => Number(o.value)) : [];
};

/** The address a part answers at, `level` saying what its address pin is held at; null for a part that isn't on I²C. */
export function i2cAddress(def: PartDef, settings: SettingValues | undefined, level: (pin: string) => "low" | "high" | null): number | null {
  const f = def.i2c;
  if (!f) return null;
  if (f.pin) return level(f.pin.id) === f.pin.when ? f.pin.address : f.address;
  if (f.chosen) {
    const v = Number(settings?.[I2C_SETTING]);
    return settingAddresses(def).includes(v) ? v : f.address;
  }
  return f.address;
}

const PADS = ["A0", "A1", "A2"];
/** "A0 and A2 bridged" for 5: which of a board's three address jumpers carry solder. */
const bridged = (n: number) => {
  const on = PADS.filter((_, i) => n & (1 << i));
  return on.length ? `${on.length > 2 ? "A0, A1 and A2" : on.join(" and ")} bridged` : "no jumper bridged";
};

/** Eight addresses from `base`, one for each way to bridge A0 to A2; `step` is what a bridged A0 adds. */
export const jumperOptions = (base: number, step: 1 | -1, chip = ""): { value: string; label: string }[] =>
  Array.from({ length: 8 }, (_, n) => {
    const a = hexAddress(base + step * n);
    return { value: a, label: `${a} (${chip}${bridged(n)})` };
  });

export const addressSetting = (address: number, options: { value: string; label: string }[], help: string): SettingDef => ({
  id: I2C_SETTING,
  label: "I²C address",
  type: "choice",
  default: hexAddress(address),
  options,
  help,
});
