// Rule 6: two part outputs wired together. Board io pins don't count, since
// their direction is unknown.

import { pinKey } from "../nets";
import type { Rule, Warning } from "../types";
import {
  freePins,
  joinList,
  partName,
  partsOf,
  pinName,
  warningId,
} from "./shared";

export const outputsFighting: Rule = (ctx) => {
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    const outputs = net.pins.filter((p) => p.def.kind === "output");
    if (outputs.length < 2) continue;

    // Suggest a free pin on the board this net already goes to, else on the
    // first board in the design.
    const boardId =
      net.pins.find((p) => p.def.kind === "io")?.ref.part ??
      ctx.design.parts.find((p) => freePins(ctx, p.id, []).labels.length)?.id;
    const free = boardId ? freePins(ctx, boardId, [], 1).labels[0] : undefined;
    const moved = outputs[outputs.length - 1];
    const fix = free
      ? `Give each output its own board pin: move ${pinName(ctx, moved)} to ${free} on ${partName(ctx, boardId!)}.`
      : "Give each output its own board pin, so only one part drives each wire.";

    out.push({
      id: warningId(
        "outputs-fighting",
        outputs.map((p) => pinKey(p.ref)),
      ),
      rule: "outputs-fighting",
      severity: "problem",
      what: `${joinList(outputs.map((p) => pinName(ctx, p)))} are outputs wired together.`,
      why: "When one drives the wire high and another drives it low, the signal can't be read and the parts may be damaged.",
      fix,
      parts: partsOf(outputs),
      wires: [...net.wireIds],
      estimate: false,
    });
  }
  return out;
};
