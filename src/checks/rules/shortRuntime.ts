// Rule 10: a battery that lasts under half an hour at the design's typical
// draw. The figures are the Power tab's own (`powerBudget`), so the note and
// the tab never disagree: the minutes are the tab's rounded runtime. A shared
// block or one with no typical draw has no runtime, so gets no note. A battery
// is skipped when the supply rule 4 flags is the battery itself or a part in
// its block (an RDK X3 too big for the LM2596 on the pack): the overload is
// the bigger mistake and fixing it changes the load anyway (one mistake, one
// warning). An overload on another supply that only shares a load with the
// pack (a USB Uno's 5V on the TB6612FNG's VCC) leaves the pack's runtime as
// it is, so the note stays. A battery feeding a load that is under-fed
// (power-wrong-place's "too low") is skipped too.

import { pick } from "../../i18n/lang";
import { shortRuntimeMessages } from "../../i18n/checks/shortRuntime";
import { getPart } from "../../parts/catalog";
import type { SupplyBlock } from "../../tables/powerBudget";
import type { Rule, RuleContext, Warning } from "../types";
import { budgetOf, overworked } from "./runningDraw";
import { partName, underFed, warningId } from "./shared";
import { overloads } from "./tooMuchCurrent";

/** A battery lasting less than this many (rounded) minutes gets a note. */
export const SHORT_RUNTIME_MIN = 30;

/**
 * The blocks that get the note, from the Power tab's own blocks. The tab uses
 * this too, so its mark appears exactly when the note does.
 */
export function shortRuntimeBlocks(ctx: RuleContext, all: SupplyBlock[]): SupplyBlock[] {
  const short = all.filter(
    (b) =>
      !b.shared &&
      b.capacityMah !== undefined &&
      b.usablePct !== undefined &&
      b.runtimeMin !== undefined &&
      b.runtimeMin < SHORT_RUNTIME_MIN,
  );
  if (!short.length) return [];
  const flagged = new Set([...overloads(ctx).map((o) => o.supply), ...overworked(ctx, all).map((b) => b.supplies[0])]);
  // A load on too low a voltage is power-wrong-place's mistake; fixing it
  // changes the load, so the pack feeding it gets no runtime note either.
  const wrongRail = new Set(
    ctx.nets.flatMap((n) =>
      n.pins.filter((p) => underFed(ctx, n, p)).map((p) => p.ref.part),
    ),
  );
  return short.filter(
    (b) =>
      !flagged.has(b.supplies[0]) &&
      !b.loads.some((l) => flagged.has(l.part) || wrongRail.has(l.part)),
  );
}

export const shortRuntime: Rule = (ctx) => {
  const blocks = shortRuntimeBlocks(ctx, budgetOf(ctx));
  if (!blocks.length) return [];

  const m = pick(shortRuntimeMessages, ctx.lang);
  const out: Warning[] = [];
  for (const b of blocks) {
    const id = b.supplies[0];
    const inBlock = new Set([id, ...b.loads.map((l) => l.part)]);
    const placed = ctx.design.parts.find((p) => p.id === id);
    const hasCapacity = Boolean(
      placed && getPart(placed.type)?.settings?.some((s) => s.id === "capacityMah"),
    );
    out.push({
      id: warningId("short-runtime", [id]),
      rule: "short-runtime",
      severity: "todo",
      what: m.what(partName(ctx, id), b.runtimeMin!),
      why: m.why(b.capacityMah!, b.usablePct!, b.typicalMa, b.estimate),
      fix: m.fix(hasCapacity),
      parts: [...inBlock],
      // Like rule 4: the pack's + net and the rails parts in its block make
      // (a buck's OUT+), each a net with a live source in the block; never
      // the − or ground.
      wires: [
        ...new Set(
          ctx.nets
            .filter((n) =>
              ctx.power.netVolts.get(n.id)?.sources.some((s) => inBlock.has(s.ref.part)),
            )
            .flatMap((n) => n.wireIds),
        ),
      ],
      estimate: b.estimate,
    });
  }
  return out;
};
