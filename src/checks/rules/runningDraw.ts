// Rule 4, everything a supply feeds: a battery (or a plug-in supply) that
// can't give what its design takes in normal running (R220).
// tooMuchCurrent.ts adds up the worst case of the parts on the supply's own
// net and stops there, so what goes on through a motor driver or a regulator
// was held to nothing. The figures are the Power tab's own (`powerBudget`),
// at typical draw: worst cases down a whole robot never all happen at once.
//
// Left alone: a stepper's current (`steadyMa` leaves it out: its figure is
// the coil's, and a chopper driver takes less than that from the supply), a
// supply shared with another, a loop, and any supply whose load another
// warning is about to change (one mistake, one warning).

import { runningDrawMessages } from "../../i18n/checks/runningDraw";
import { pick } from "../../i18n/lang";
import { CATALOG, getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins, type Figure } from "../../parts/types";
import { powerBudget, typicalOver, type SupplyBlock } from "../../tables/powerBudget";
import type { NetPin } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import { motorOnSupply } from "./motorOnPin";
import { netProblem } from "./powerWrongPlace";
import { fits, partName, sourceVolts, underFed, warningId } from "./shared";
import { overloads } from "./tooMuchCurrent";

const BUDGETS = new WeakMap<RuleContext, SupplyBlock[]>();
/** The Power tab's blocks for this run of the checks, worked out once. */
export function budgetOf(ctx: RuleContext): SupplyBlock[] {
  let held = BUDGETS.get(ctx);
  if (!held) BUDGETS.set(ctx, (held = powerBudget(ctx.design, ctx.lang)));
  return held;
}

/** The blocks this rule warns about. Rule 10 reads it too: a supply too weak for its load gets no runtime note. */
export function overworked(ctx: RuleContext, all: SupplyBlock[]): SupplyBlock[] {
  const over = all.filter((b) => !b.shared && !b.loopNote && typicalOver(b));
  if (!over.length) return [];
  const others = new Set(overloads(ctx).map((o) => o.supply));
  for (const net of ctx.nets) {
    if (motorOnSupply(net.pins)) for (const p of net.pins) if (p.def.kind === "motor-in") others.add(p.ref.part);
    for (const p of net.pins) if (underFed(ctx, net, p)) others.add(p.ref.part);
    if (netProblem(ctx, net)) for (const s of ctx.power.netVolts.get(net.id)?.sources ?? []) others.add(s.ref.part);
  }
  return over.filter((b) => !others.has(b.supplies[0]) && !b.loads.some((l) => others.has(l.part)));
}

export const runningDraw: Rule = (ctx) => overworked(ctx, budgetOf(ctx)).map((b) => warningFor(ctx, b));

function warningFor(ctx: RuleContext, b: SupplyBlock): Warning {
  const m = pick(runningDrawMessages, ctx.lang);
  const id = b.supplies[0];
  const inBlock = new Set([id, ...b.loads.map((l) => l.part)]);
  const total = { value: b.steadyMa, estimate: b.loads.some((l) => l.estimate) };
  // Heaviest first, a part once however many of its pins draw.
  const byPart = new Map<string, number>();
  for (const l of b.loads) if (!l.coil) byPart.set(l.part, (byPart.get(l.part) ?? 0) + l.typicalMa);
  const heaviest = [...byPart].sort((x, y) => y[1] - x[1]).slice(0, 2).map(([part]) => partName(ctx, part));
  const battery = b.capacityMah !== undefined;
  const pack = battery ? biggerPack(ctx, b) : null;
  return {
    id: warningId("too-much-current", [`${id}:running`]),
    rule: "too-much-current",
    severity: "problem",
    what: m.what(partName(ctx, id), total, { value: b.canGiveMa!, estimate: b.canGiveEstimate }),
    why: m.why(heaviest, battery),
    fix: pack ? m.packFix(partName(ctx, id), pack) : m.fix(total, battery),
    parts: [...inBlock],
    wires: [
      ...new Set(
        ctx.nets
          .filter((n) => ctx.power.netVolts.get(n.id)?.sources.some((s) => inBlock.has(s.ref.part)))
          .flatMap((n) => n.wireIds),
      ),
    ],
    estimate: b.estimate,
  };
}

/** The catalog battery nearest in volts that every part on the supply's own net takes and that gives enough. */
function biggerPack(ctx: RuleContext, b: SupplyBlock): string | null {
  const id = b.supplies[0];
  const type = ctx.design.parts.find((p) => p.id === id)?.type;
  const nets = ctx.nets.filter((n) => ctx.power.netVolts.get(n.id)?.sources.some((s) => s.ref.part === id));
  const now = nets.length === 1 ? ctx.power.netVolts.get(nets[0].id)!.volts : undefined;
  if (now === undefined) return null;
  const inputs: NetPin[] = nets[0].pins.filter((p) => p.ref.part !== id && (p.def.kind === "power-in" || p.def.kind === "power-rail"));
  // Every input must say what it takes: a name is only offered when it is known to fit.
  if (!inputs.length || inputs.some((p) => !p.def.minInVolts || !p.def.maxInVolts)) return null;
  const min = inputs.map((p) => p.def.minInVolts!).reduce((x: Figure, y) => (y.value > x.value ? y : x));
  const max = inputs.map((p) => p.def.maxInVolts!).reduce((x: Figure, y) => (y.value < x.value ? y : x));
  const worst = inputs.reduce((n, p) => n + (p.def.drawMa?.value ?? 0), 0);
  const found = CATALOG.flatMap((def) => {
    if (!def.alwaysPowered || def.mains || def.id === type || def.ports?.some((p) => p.required)) return [];
    const plus = resolvePins(def, defaultSettings(def)).find((p) => p.kind === "power-out" && !p.port);
    const volts = plus && sourceVolts(plus).nominal?.value;
    if (!plus || !volts || !fits(plus, min, max)) return [];
    // A regulator takes more current from fewer volts.
    const need = Math.max(b.steadyMa * Math.max(1, now / volts), worst);
    return (plus.maxCurrentMa?.value ?? 0) >= need ? [{ name: getPart(def.id)!.name, off: Math.abs(volts - now) }] : [];
  });
  return found.sort((x, y) => x.off - y.off)[0]?.name ?? null;
}
