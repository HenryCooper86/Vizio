// Rule 9: a cable between ports that don't take the same plug, or between a
// plug that fits and an accessory its maker lists for other boards only.

import { allParts, getPart } from "../../parts/catalog";
import {
  PORT_TYPE_LABEL,
  cableTypeFor,
  type PortType,
} from "../../parts/ports";
import type { PortDef } from "../../parts/types";
import type { Rule, RuleContext, Warning } from "../types";
import { catalogName, joinList, labelOn, partName, warningId } from "./shared";

type End = { part: string; type: string; port: PortDef };

const portsOf = (type: string): PortDef[] => getPart(type)?.ports ?? [];

/**
 * A catalog part with one port that fits `a` and another that fits `b`. Boards
 * are never a bridge: a board with two kinds of camera socket isn't an
 * adapter.
 */
function bridgeFor(a: End, b: End) {
  return allParts().find((def) => {
    if (def.id === a.type || def.id === b.type) return false;
    if (def.category === "Boards") return false;
    const ports = def.ports ?? [];
    return ports.some(
      (p, i) =>
        cableTypeFor(p.type, a.port.type) &&
        ports.some((q, j) => j !== i && cableTypeFor(q.type, b.port.type)),
    );
  });
}

/** A port of `onto`'s part, free of cables, that `from`'s plug fits. */
function freePortFor(
  ctx: RuleContext,
  from: End,
  onto: End,
): PortDef | undefined {
  return portsOf(onto.type).find(
    (p) =>
      p.id !== onto.port.id &&
      cableTypeFor(p.type, from.port.type) &&
      !ctx.design.cables.some((c) =>
        [c.a, c.b].some((e) => e.part === onto.part && e.port === p.id),
      ),
  );
}

function doesntFit(
  ctx: RuleContext,
  a: End,
  b: End,
): Pick<Warning, "what" | "why" | "fix"> {
  const label = (e: End) => `${partName(ctx, e.part)} ${e.port.label}`;
  const bridge = bridgeFor(a, b);
  let fix: string;
  if (bridge) fix = `Put the ${bridge.name} between them.`;
  else {
    const onB = freePortFor(ctx, a, b);
    const onA = freePortFor(ctx, b, a);
    const found = onB ? { end: b, port: onB } : onA && { end: a, port: onA };
    fix = found
      ? `Plug it into a ${PORT_TYPE_LABEL[found.port.type]} instead, like ${labelOn(ctx, found.end.part, found.port.label)}.`
      : `Plug it into a ${PORT_TYPE_LABEL[a.port.type]} instead.`;
  }
  return {
    what: `${label(a)} and ${label(b)} don't take the same plug.`,
    why: `A ${PORT_TYPE_LABEL[a.port.type as PortType]} can't connect to a ${PORT_TYPE_LABEL[b.port.type as PortType]}.`,
    fix,
  };
}

/** The accessory end and the board end, when the board isn't in worksWith. */
function unsupported(a: End, b: End): { acc: End; board: End } | undefined {
  for (const [acc, board] of [
    [a, b],
    [b, a],
  ]) {
    if (acc.port.worksWith && !acc.port.worksWith.includes(board.type))
      return { acc, board };
  }
  return undefined;
}

export const plugFit: Rule = (ctx) => {
  const out: Warning[] = [];
  const end = (r: { part: string; port: string }): End | undefined => {
    const type = ctx.design.parts.find((p) => p.id === r.part)?.type;
    const port = type ? portsOf(type).find((p) => p.id === r.port) : undefined;
    return type && port ? { part: r.part, type, port } : undefined;
  };

  for (const cable of ctx.design.cables) {
    const a = end(cable.a);
    const b = end(cable.b);
    if (!a || !b) continue;

    let text: Pick<Warning, "what" | "why" | "fix"> | undefined;
    if (!cableTypeFor(a.port.type, b.port.type)) {
      text = doesntFit(ctx, a, b);
    } else {
      const bad = unsupported(a, b);
      if (bad) {
        const names = joinList(
          bad.acc.port.worksWith!.map((t) => catalogName(t)),
        );
        const kind = bad.acc.port.type.startsWith("csi-")
          ? "a camera"
          : "an accessory";
        text = {
          what: `${partName(ctx, bad.acc.part)} isn't made for ${partName(ctx, bad.board.part)}.`,
          why: `Its maker's documents list it for ${names} only.`,
          fix: `Use it with ${catalogName(bad.acc.port.worksWith![0])}, or pick ${kind} made for ${partName(ctx, bad.board.part)}.`,
        };
      }
    }
    if (!text) continue;

    out.push({
      id: warningId("plug-fit", [cable.id]),
      rule: "plug-fit",
      severity: "problem",
      ...text,
      parts: [a.part, b.part],
      wires: [cable.id],
      estimate: false,
    });
  }
  return out;
};
