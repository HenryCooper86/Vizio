// A board's two-row pin header (the 40-pin header of the Raspberry Pi and the
// RDK boards): odd pins on the left, even pins on the right, pin 1 at the top,
// as on the makers' pinout tables.

import type { PinDef } from "./types";

/** A header pin's kind and figures. The label and group may be replaced too. */
export type HeaderPinFields = Omit<PinDef, "id" | "label" | "group" | "side"> &
  Partial<Pick<PinDef, "label" | "group">>;

export type HeaderSpec = {
  /** The name printed for each pin, pin 1 first: "GND", a supply name from `power`, or a signal name. */
  names: readonly string[];
  /** Supply pin name (e.g. "5V", "3V3") → its kind and figures. */
  power: Record<string, HeaderPinFields>;
  /** Signal pin n (from 1) → its kind, capabilities and figures. */
  io: (n: number, name: string) => HeaderPinFields;
  /** Pin ids are `${idPrefix}${n}`. Default "pin". */
  idPrefix?: string;
  /** Labels are `${name} (${labelPrefix} ${n})`. Default "pin". */
  labelPrefix?: string;
  /** Every pin's group. By default grounds and supply pins are "power" and signals "gpio". */
  group?: string;
};

/** The header's pins, pin 1 first. */
export function headerPins(spec: HeaderSpec): PinDef[] {
  const { names, power, io, idPrefix = "pin", labelPrefix = "pin" } = spec;
  return names.map((name, i): PinDef => {
    const n = i + 1;
    const isPower = name === "GND" || Object.hasOwn(power, name);
    const fields: HeaderPinFields =
      name === "GND" ? { kind: "ground" } : isPower ? power[name] : io(n, name);
    return {
      id: `${idPrefix}${n}`,
      label: `${name} (${labelPrefix} ${n})`,
      group: spec.group ?? (isPower ? "power" : "gpio"),
      side: n % 2 === 1 ? "left" : "right",
      ...fields,
    };
  });
}
