// Rule 6: two part outputs wired together. Board io pins don't count, since
// their direction is unknown.

import { pick } from "../../i18n/lang";
import { outputsFightingMessages } from "../../i18n/checks/outputsFighting";
import { pinKey } from "../nets";
import type { Rule, Warning } from "../types";
import { freePins, partName, partsOf, pinName, warningId } from "./shared";

export const outputsFighting: Rule = (ctx) => {
  const m = pick(outputsFightingMessages, ctx.lang);
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    const outputs = net.pins.filter((p) => p.def.kind === "output");
    if (outputs.length < 2) continue;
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
  return out;
};
