// Shared facts about switches and input thresholds, read from part data: which
// contact pins a part's switch can join, and the lowest level an input reads
// as high. Used by the checks and the pin setup export.

import type { PartDef, PinDef, SwitchPair } from "../parts/types";

/** The part's switches: which contact pins it joins, and when. None for a part without contacts. */
export function switchPairs(def: PartDef): SwitchPair[] {
  return def.switches ?? [];
}

/**
 * A change-over switch worked by hand (a limit switch): it has a pair joined
 * while released. A plain button has only pressed pairs, a relay on and off.
 */
export function handSwitch(def: PartDef): boolean {
  return switchPairs(def).some((p) => p.when === "released");
}

/** The pin and every pin tied to it inside the part. */
function tieGroup(def: PartDef, pinId: string): string[] {
  return (def.ties ?? []).find((g) => g.includes(pinId)) ?? [pinId];
}

/**
 * The contact pins this pin's switch can join it to, with the pins tied to
 * them: a button's leg 1 reaches legs 3 and 4, a relay's COM reaches NO and
 * NC, and NO or NC reaches only COM. Pins tied to this one are never listed.
 */
export function farContacts(def: PartDef, pinId: string): string[] {
  const own = tieGroup(def, pinId);
  const far: string[] = [];
  for (const { a, b } of switchPairs(def)) {
    const other = own.includes(a) ? b : own.includes(b) ? a : null;
    if (other === null) continue;
    for (const id of tieGroup(def, other))
      if (!own.includes(id) && !far.includes(id)) far.push(id);
  }
  return far;
}

/**
 * The lowest level this input reads as high, in volts: its own figure, or the
 * fraction of its own logic level. Null when it has none, or when it is a
 * fraction and the pin's own level isn't known.
 */
export function resolveMinHigh(
  pin: PinDef,
  ownLevel: number | undefined,
): { volts: number; estimate: boolean } | null {
  const mh = pin.minHigh;
  if (!mh) return null;
  if ("ofLevel" in mh) {
    if (ownLevel === undefined) return null;
    return {
      volts: mh.ofLevel.value * ownLevel,
      estimate: mh.ofLevel.estimate ?? false,
    };
  }
  return { volts: mh.value, estimate: mh.estimate ?? false };
}
