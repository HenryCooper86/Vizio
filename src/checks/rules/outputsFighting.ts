// Rule 6: two part outputs wired together. Board io pins don't count, since
// their direction is unknown. Two I²C parts at one address are the same
// mistake on a shared wire, both answering at once: sameAddress.ts (R218).
// So are two SPI parts one chip select picks together: sharedSelect.ts (R221).

import { pick } from "../../i18n/lang";
import { outputsFightingMessages } from "../../i18n/checks/outputsFighting";
import { pinKey, type NetPin } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import { sameAddress } from "./sameAddress";
import { isSelect, selectClashes, sharedSelect, type SelectClash } from "./sharedSelect";
import { freePins, partName, partsOf, pinName, warningId } from "./shared";

/**
 * SPI's shared answer line: each part drives its MISO only while its own chip
 * select picks it, so several on one wire is how the bus is meant to be wired.
 * Two parts picked by one wire would answer at once, and that is a fight,
 * unless the chip select's own warning already says so.
 */
function sharedMiso(ctx: RuleContext, outputs: NetPin[], clashes: SelectClash[]): boolean {
  if (!outputs.every((p) => p.def.needs?.includes("spi-miso"))) return false;
  const parts = new Set(outputs.map((p) => p.ref.part));
  if (parts.size !== outputs.length) return false;
  return !ctx.nets.some((net) => {
    const picked = new Set(net.pins.filter((p) => parts.has(p.ref.part) && isSelect(ctx, p.ref)).map((p) => p.ref.part));
    return picked.size > 1 && !clashes.some((c) => [...picked].every((id) => c.pins.some((q) => q.part === id)));
  });
}

export const outputsFighting: Rule = (ctx) => {
  const m = pick(outputsFightingMessages, ctx.lang);
  const out: Warning[] = [];
  const clashes = selectClashes(ctx);
  for (const net of ctx.nets) {
    const outputs = net.pins.filter((p) => p.def.kind === "output");
    if (outputs.length < 2 || sharedMiso(ctx, outputs, clashes)) continue;
    // A supply on the net is the one mistake: rule 3 says to take the wire
    // off the outputs, as rules 2 and 8 also leave it to (R20).
    if (ctx.power.netVolts.get(net.id)?.sources.length) continue;

    // Suggest a free pin on the board this net already goes to, else on the
    // first board in the design.
    const boardId =
      net.pins.find((p) => p.def.kind === "io")?.ref.part ??
      ctx.design.parts.find((p) => freePins(ctx, p.id, []).labels.length)?.id;
    const free = boardId ? freePins(ctx, boardId, [], 1).labels[0] : undefined;
    const moved = outputs[outputs.length - 1];
    const fix = free
      ? m.moveFix(pinName(ctx, moved), free, partName(ctx, boardId!))
      : m.fix;

    out.push({
      id: warningId(
        "outputs-fighting",
        outputs.map((p) => pinKey(p.ref)),
      ),
      rule: "outputs-fighting",
      severity: "problem",
      what: m.what(outputs.map((p) => pinName(ctx, p))),
      why: m.why,
      fix,
      parts: partsOf(outputs),
      wires: [...net.wireIds],
      estimate: false,
    });
  }
  return [...out, ...sameAddress(ctx), ...sharedSelect(ctx, clashes)];
};
