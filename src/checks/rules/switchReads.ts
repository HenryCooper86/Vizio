// What a board io pin reads through a push button or relay contact when
// nothing else sets its level: every far side the switch can join to it that
// is ground or a live supply. Rule 8 (pin-capability) asks it for floating
// inputs; rule 2 (voltage-mismatch) for a supply the switch would put on a pin
// that can't take it. Neither rule imports the other.

import { getPart } from "../../parts/catalog";
import type { Figure } from "../../parts/types";
import type { Net, NetPin, NetVolts } from "../nets";
import { pinKey } from "../nets";
import { farContacts, switchPairs } from "../switches";
import type { RuleContext } from "../types";
import { type Limit, sourceVolts, switchLimit } from "./shared";
import { shortsSupply, supplyOf } from "./switchShort";

/** One far side a switch can join to the io pin's net. */
export type FarNet = {
  net: Net;
  kind: "ground" | "supply";
  /** The far net's live volts, when it has a live source. */
  live?: NetVolts;
  /** The supply that sets a live far net (kind "supply"). */
  supply?: NetPin;
  /** The contact on the io pin's net. */
  contact: NetPin;
  /** The far contact (a pin id on the same part) the switch joins it to. */
  farPin: string;
  /** True when the switch is a button's (not a relay contact's). */
  buttons: boolean;
};

/**
 * An io pin read through switches, with nothing else on the net setting its
 * level: every qualifying far net, in contact order. Undefined when something
 * else sets the level (a driver, a pulled-up line, a rail or ground, another
 * io pin, a live source). A switch rule 12 (switch-short) fires for is left
 * out. May be empty.
 */
export function switchReads(
  ctx: RuleContext,
  net: Net,
  io: NetPin,
): FarNet[] | undefined {
  if (
    net.pins.some(
      (p) =>
        p.def.kind === "output" ||
        p.def.kind === "shifted" ||
        (p.def.kind === "input" && p.def.pullUp) ||
        p.def.kind === "ground" ||
        (p !== io && p.def.kind === "io"),
    ) ||
    ctx.power.netVolts.get(net.id)?.sources.length
  )
    return undefined;
  const out: FarNet[] = [];
  for (const c of net.pins.filter((p) => p.def.kind === "contact")) {
    const placed = ctx.design.parts.find((p) => p.id === c.ref.part);
    const def = placed && getPart(placed.type);
    if (!def || shortsSupply(ctx, c.ref.part)) continue;
    const buttons = !switchPairs(def).some((p) => p.when !== "pressed");
    for (const id of farContacts(def, c.ref.pin)) {
      const key = pinKey({ part: c.ref.part, pin: id });
      const far = ctx.nets.find((n) => n.pins.some((p) => pinKey(p.ref) === key));
      if (!far || far === net) continue;
      const live = ctx.power.netVolts.get(far.id);
      const kind = far.pins.some((p) => p.def.kind === "ground")
        ? "ground"
        : live?.sources.length
          ? "supply"
          : undefined;
      if (!kind) continue;
      out.push({
        net: far,
        kind,
        live,
        supply: kind === "supply" && live ? supplyOf(live) : undefined,
        contact: c,
        farPin: id,
        buttons,
      });
    }
  }
  return out;
}

/** A supply a switch puts on an io pin above what the pin can take. */
export type SwitchedOver = {
  supply: NetPin;
  /** The supply's top volts (`top`, else nominal): a Figure, so its estimate flag is there. */
  volts: Figure;
  limit: Limit;
  /** The far net the supply is on. */
  far: FarNet;
};

/**
 * The highest-volt supply a switch can put on this io pin that is above the
 * pin's limit, when the far net has no ground (ground plus supply is rule 12's
 * short, or ground wins). Undefined when nothing qualifies, when something
 * else sets the pin's level, or when the pin's limit isn't known.
 */
export function switchedOver(
  ctx: RuleContext,
  net: Net,
  io: NetPin,
): SwitchedOver | undefined {
  const reads = switchReads(ctx, net, io);
  if (!reads?.length) return undefined;
  const limit = switchLimit(ctx, io);
  if (!limit) return undefined;
  let best: SwitchedOver | undefined;
  for (const far of reads) {
    if (far.kind !== "supply" || !far.supply) continue;
    const volts = sourceVolts(far.supply.def).top;
    if (!volts || volts.value <= limit.volts) continue;
    if (!best || volts.value > best.volts.value)
      best = { supply: far.supply, volts, limit, far };
  }
  return best;
}
