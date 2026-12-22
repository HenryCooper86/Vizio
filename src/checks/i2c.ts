// Which address each I²C part of a design answers at, and which parts share a
// bus (ruling R218). The facts are the catalog's (`PartDef.i2c`); this reads
// the wiring round them. The checks, the Serial Monitor's sketch and the
// starter program all ask here.

import type { Design, PinRef } from "../design/types";
import { getPart } from "../parts/catalog";
import { i2cAddress, type I2cFacts } from "../parts/i2c";
import { defaultSettings, resolvePins, type Capability, type PartDef } from "../parts/types";
import { pinKey, type Net, type PowerState } from "./nets";

/** What a pin is held at: a supply or ground, code on a board pin (or another part) that decides, or nothing at all. */
export type Held = "low" | "high" | "code" | null;

export type I2cPart = {
  id: string;
  def: PartDef;
  facts: I2cFacts;
  address: number;
  /** The address pin is on a board pin, so the code picks the address and no clash is claimed for it. */
  byCode: boolean;
  /** The net its SDA is on, shifter channels seen through; null when unwired. */
  sda: number | null;
  scl: number | null;
};

export type I2cLook = {
  parts: I2cPart[];
  held(part: string, pin: string): Held;
  /** The bus a net belongs to: its own group with the nets a level shifter's channels join to it. */
  busOf(net: Net): number;
  netAt(ref: PinRef): Net | undefined;
};

/** A shifter channel's other side: `hv1` for `lv1`. */
const farSide = (id: string) => (id.startsWith("lv") ? `hv${id.slice(2)}` : `lv${id.slice(2)}`);

/** Which wire a net is electrically part of: a number per group, the nets a level shifter's channels join counted as one. */
export function wireGroups(nets: Net[]): { busOf(net: Net): number; netAt(ref: PinRef): Net | undefined } {
  const netOf = new Map<string, Net>();
  for (const n of nets) for (const p of n.pins) netOf.set(pinKey(p.ref), n);
  const index = new Map(nets.map((n, i) => [n, i]));
  const up = nets.map((_, i) => i);
  const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
  for (const n of nets)
    for (const p of n.pins) {
      const far = p.def.kind === "shifted" ? netOf.get(pinKey({ part: p.ref.part, pin: farSide(p.ref.pin) })) : undefined;
      if (far) up[root(index.get(n)!)] = root(index.get(far)!);
    }
  return { busOf: (n) => root(index.get(n)!), netAt: (ref) => netOf.get(pinKey(ref)) };
}

export function i2cLook(design: Design, nets: Net[], power: PowerState): I2cLook {
  const { busOf, netAt } = wireGroups(nets);
  const held = (part: string, pin: string): Held => {
    const n = netAt({ part, pin });
    if (!n) return null;
    if (n.pins.some((p) => p.def.kind === "ground")) return "low";
    if (power.netVolts.has(n.id) || n.pins.some((p) => p.def.kind === "power-out" || p.def.kind === "power-rail")) return "high";
    // A board pin, a switch or another part's line: what it reads is not in the drawing.
    return n.pins.some((p) => p.ref.part !== part) ? "code" : null;
  };
  const parts: I2cPart[] = [];
  for (const placed of design.parts) {
    const def = getPart(placed.type);
    if (!def?.i2c) continue;
    const settings = { ...defaultSettings(def), ...placed.settings };
    const level = (pin: string) => {
      const h = held(placed.id, pin);
      return h === "code" ? null : h;
    };
    const line = (cap: Capability) => {
      const pin = resolvePins(def, settings).find((p) => p.needs?.includes(cap));
      const n = pin && netAt({ part: placed.id, pin: pin.id });
      return n ? busOf(n) : null;
    };
    parts.push({
      id: placed.id,
      def,
      facts: def.i2c,
      address: i2cAddress(def, settings, level)!,
      byCode: !!def.i2c.pin && held(placed.id, def.i2c.pin.id) === "code",
      sda: line("i2c-sda"),
      scl: line("i2c-scl"),
    });
  }
  return { parts, held, busOf, netAt };
}
