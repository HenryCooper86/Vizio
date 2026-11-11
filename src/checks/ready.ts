// Which parts are ready: wired, clean and live. A ready part glows on the
// diagram and is what the console simulates. Pure, from the design, the nets
// and power state, and the warnings already computed. Rulings R99–R101.

import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { resolvePins, type PinDef } from "../parts/types";
import { analyzePower, buildNets, pinKey } from "./nets";
import { farContacts } from "./switches";
import type { Warning } from "./types";

/**
 * A warning that says the part's wiring is not finished or not right: every
 * problem, and every todo but the runtime note (R100): an unfinished part, a
 * pin that floats, a channel that drives nothing.
 */
export const blocks = (w: Warning) => w.rule !== "short-runtime"; // always a todo

const hasPower = (pins: PinDef[]) =>
  pins.some((p) => p.kind === "power-in" || p.kind === "power-rail" || p.powersPart);

/**
 * The ids of the parts that are ready (R99):
 * 1. connected: a wire or cable ends on the part;
 * 2. clean: no problem and no unfinished todo names it;
 * 3. live: a part with power pins is powered; a motor's wired terminals all
 *    reach a powered driver's outputs (whatever supply pin it may also have); a contact-only part (a push button)
 *    shares a net with a powered part; anything else with no power pins is
 *    live once connected and clean.
 */
export function readyParts(d: Design, warnings: Warning[]): Set<string> {
  const connected = new Set<string>();
  for (const w of d.wires) connected.add(w.a.part).add(w.b.part);
  for (const c of d.cables) connected.add(c.a.part).add(c.b.part);

  const blocked = new Set<string>();
  for (const w of warnings) if (blocks(w)) for (const p of w.parts) blocked.add(p);

  const nets = buildNets(d);
  const power = analyzePower(d, nets);
  const netOfPin = new Map<string, (typeof nets)[number]>();
  for (const n of nets) for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);

  const out = new Set<string>();
  for (const part of d.parts) {
    if (!connected.has(part.id) || blocked.has(part.id)) continue;
    const def = getPart(part.type);
    if (!def) continue;
    const pins = resolvePins(def, part.settings);
    const live = (() => {
      // A motor is judged by its terminals, even one with a supply pin for an
      // optional extra (the N20's encoder): it runs without that pin wired.
      const terminals = pins.filter((p) => p.kind === "motor-in");
      if (!terminals.length && (hasPower(pins) || def.alwaysPowered || def.poweredBySetting)) return power.poweredParts.has(part.id);
      if (terminals.length) {
        const wired = terminals
          .map((p) => netOfPin.get(pinKey({ part: part.id, pin: p.id })))
          .filter((n) => n && n.pins.some((x) => x.ref.part !== part.id));
        return (
          wired.length > 0 &&
          wired.every((n) =>
            n!.pins.some((x) => x.def.kind === "motor-out" && power.poweredParts.has(x.ref.part)),
          )
        );
      }
      // A switch is complete when something is wired on both sides of what it
      // joins, and one side reaches a powered part (a button to a board pin
      // and GND; not a button with one leg wired, which can change nothing).
      const contacts = pins.filter((p) => p.kind === "contact");
      if (contacts.length) {
        const netOf = (pin: string) => netOfPin.get(pinKey({ part: part.id, pin }));
        const wiredOutside = (pin: string) => !!netOf(pin)?.pins.some((x) => x.ref.part !== part.id);
        const touchesPower = (pin: string) => !!netOf(pin)?.pins.some((x) => x.ref.part !== part.id && power.poweredParts.has(x.ref.part));
        const complete = contacts.some(
          (c) => wiredOutside(c.id) && farContacts(def, c.id).some((f) => wiredOutside(f)),
        );
        return complete && contacts.some((c) => touchesPower(c.id));
      }
      return true;
    })();
    if (live) out.add(part.id);
  }
  return out;
}
