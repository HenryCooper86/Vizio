// Rule 10: a battery that lasts under half an hour at the design's typical
// draw. The figures are the Power tab's own (`powerBudget`), so the note and
// the tab never disagree: the minutes are the tab's rounded runtime. A shared
// block or one with no typical draw has no runtime, so gets no note. A supply
// that rule 4 already flags is skipped: the overload is the bigger mistake and
// its fix (a bigger supply) covers this one (one mistake, one warning). That
// includes a battery whose load is flagged on a rail made from it (an RDK X3
// too big for the LM2596 on the pack): fixing that changes the load anyway.

import { pick } from "../../i18n/lang";
import { shortRuntimeMessages } from "../../i18n/checks/shortRuntime";
import { getPart } from "../../parts/catalog";
import { powerBudget, type SupplyBlock } from "../../tables/powerBudget";
import type { Rule, RuleContext, Warning } from "../types";
import { partName, warningId } from "./shared";
import { tooMuchCurrent } from "./tooMuchCurrent";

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
  const overloaded = new Set(tooMuchCurrent(ctx).flatMap((w) => w.parts));
  return short.filter(
    (b) => !overloaded.has(b.supplies[0]) && !b.loads.some((l) => overloaded.has(l.part)),
  );
}

export const shortRuntime: Rule = (ctx) => {
  const blocks = shortRuntimeBlocks(ctx, powerBudget(ctx.design, ctx.lang));
  if (!blocks.length) return [];

  const m = pick(shortRuntimeMessages, ctx.lang);
  const out: Warning[] = [];
  for (const b of blocks) {
    const id = b.supplies[0];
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
      parts: [...new Set([id, ...b.loads.map((l) => l.part)])],
      wires: [
        ...new Set(
          ctx.nets
            .filter((n) => n.pins.some((p) => p.ref.part === id))
            .flatMap((n) => n.wireIds),
        ),
      ],
      estimate: b.estimate,
    });
  }
  return out;
};
