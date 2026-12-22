// The way back: current leaves a supply's + and has to return to its −.
// Shared by rule 7 (a pack whose − has no wire at all) and rule 5 (a − that is
// wired, but not to what the pack powers). Ruling R217.

import { getPart } from "../../parts/catalog";
import type { PinDef } from "../../parts/types";
import type { NetPin } from "../nets";
import { pinKey } from "../nets";
import { switchPairs } from "../switches";
import type { RuleContext } from "../types";
import { pinsOfPart } from "./shared";

const TP4056 = "tp4056-module";

const netAt = (ctx: RuleContext, part: string, pin: string) => {
  const key = pinKey({ part, pin });
  return ctx.nets.find((n) => n.pins.some((p) => pinKey(p.ref) === key));
};

/** What stands on a supply's wired + lines, on other parts: what it feeds, a switch, a motor. */
function onPlus(ctx: RuleContext, partId: string): NetPin[] {
  return pinsOfPart(ctx, partId)
    .filter((p) => p.kind === "power-out" && !p.port)
    .flatMap((p) => netAt(ctx, partId, p.id)?.pins.filter((q) => q.ref.part !== partId) ?? []);
}

/**
 * A supply with something on its + and nothing on any ground. A part whose
 * ground is `required` (a converter's IN−) already has its own todo, and a
 * board's ground is asked for by what it feeds.
 */
export function looseMinus(ctx: RuleContext, partId: string): { minus: PinDef; fed: NetPin[] } | null {
  const type = ctx.design.parts.find((p) => p.id === partId)?.type ?? "";
  if (getPart(type)?.category === "Boards") return null;
  const grounds = pinsOfPart(ctx, partId).filter((p) => p.kind === "ground");
  if (!grounds.length || grounds.some((g) => g.required || g.port || netAt(ctx, partId, g.id))) return null;
  const fed = onPlus(ctx, partId);
  return fed.length ? { minus: grounds[0], fed } : null;
}

/**
 * The ground on a part that a supply's − belongs with: the one beside the pin
 * it feeds (a converter's IN− for its IN+, a TP4056's B− for its B+).
 */
export function groundFor(ctx: RuleContext, fed: NetPin): PinDef | undefined {
  const grounds = pinsOfPart(ctx, fed.ref.part).filter((p) => p.kind === "ground" && !p.port);
  return grounds.find((g) => g.group === fed.def.group) ?? grounds[0];
}

/** The fed pin to name first: a cell's charger before anything else on the cell, so − goes behind its protection (R202). */
export const chargerFirst = (fed: NetPin[]): NetPin[] => [...fed].sort((a, b) => Number(b.partType === TP4056) - Number(a.partType === TP4056));

/**
 * Which nets current can return through as one: a net by itself, and nets
 * joined by a switch or relay when it closes, by a battery (packs in series:
 * the lower pack stands between the upper one's − and ground), and by a
 * TP4056's protection, which stands between B− and OUT−. Gives a net's group.
 */
export function returnGroups(ctx: RuleContext): (netId: string) => string {
  const parent = new Map(ctx.nets.map((n) => [n.id, n.id]));
  const find = (id: string): string => {
    let at = id;
    while (parent.get(at) !== at) at = parent.get(at)!;
    return at;
  };
  for (const part of ctx.design.parts) {
    const def = getPart(part.type);
    if (!def) continue;
    const join = (a: string, b: string) => {
      const na = netAt(ctx, part.id, a);
      const nb = netAt(ctx, part.id, b);
      if (na && nb) parent.set(find(na.id), find(nb.id));
    };
    for (const { a, b } of switchPairs(def)) join(a, b);
    if (part.type === TP4056) join("b_minus", "out_minus");
    if (def.alwaysPowered && !def.mains) {
      const pins = pinsOfPart(ctx, part.id);
      const plus = pins.find((p) => p.kind === "power-out");
      const minus = pins.find((p) => p.kind === "ground");
      if (plus && minus) join(plus.id, minus.id);
    }
  }
  return find;
}
