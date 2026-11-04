// Rule 9: a cable between ports that don't take the same plug, between two
// power inputs (two boards' power sockets, or an S100's DC jack and its
// camera board's, R19), or between a plug that fits and an accessory its
// maker lists for other boards only. One warning per cable, in that order.

import { allParts, getPart } from "../../parts/catalog";
import {
  PORT_TYPE_LABEL,
  cableTypeFor,
  takesPower,
  type PortType,
} from "../../parts/ports";
import { defaultSettings, resolvePins, type PortDef } from "../../parts/types";
import type { Rule, RuleContext, Warning } from "../types";
import {
  catalogName,
  joinList,
  labelOn,
  partName,
  pinsOfPart,
  warningId,
} from "./shared";

type End = { part: string; type: string; port: PortDef };

const portsOf = (type: string): PortDef[] => getPart(type)?.ports ?? [];

const isBoard = (type: string) => getPart(type)?.category === "Boards";

/** A bridge's port can take `end`: the plug fits and its maker allows it. */
const takes = (p: PortDef, end: End) =>
  Boolean(cableTypeFor(p.type, end.port.type)) &&
  (!p.worksWith || p.worksWith.includes(end.type));

/**
 * A catalog part with one port that takes `a` and another that takes `b`.
 * Boards are never a bridge: a board with two kinds of camera socket isn't an
 * adapter. No bridge is named for an accessory onto a board its maker doesn't
 * list: the bridge would only lead to a setup the documents rule out. A
 * bridge with a required port made for certain boards (the S100 camera
 * board's J2000) must use that port, so it is only named where it sits on
 * one of those boards, not between a D457 and a Raspberry Pi 5.
 */
function bridgeFor(a: End, b: End) {
  if (unsupported(a, b)) return undefined;
  return allParts().find((def) => {
    if (def.id === a.type || def.id === b.type) return false;
    if (def.category === "Boards") return false;
    const ports = def.ports ?? [];
    const anchored = (i: number, j: number) =>
      ports.every((p, k) => !(p.required && p.worksWith) || k === i || k === j);
    return ports.some(
      (p, i) =>
        takes(p, a) &&
        ports.some((q, j) => j !== i && takes(q, b) && anchored(i, j)),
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

const powerInput = (ctx: RuleContext, e: End) =>
  takesPower(pinsOfPart(ctx, e.part), getPart(e.type)?.ties, e.port.id);

/** A catalog power supply whose port gives power and takes `a` or `b`. */
function supplyFor(a: End, b: End) {
  return allParts().find((def) => {
    if (def.category !== "Power") return false;
    const pins = resolvePins(def, defaultSettings(def));
    return (def.ports ?? []).some(
      (p) =>
        (takes(p, a) || takes(p, b)) &&
        pins.some((x) => x.port?.id === p.id && x.kind === "power-out"),
    );
  });
}

function bothInputs(
  ctx: RuleContext,
  a: End,
  b: End,
): Pick<Warning, "what" | "why" | "fix"> {
  const label = (e: End) => `${partName(ctx, e.part)} ${e.port.label}`;
  const supply = supplyFor(a, b);
  return {
    what: `${label(a)} and ${label(b)} are both power inputs.`,
    why: "Neither one supplies power, so connecting them powers nothing and may let one board back-feed the other.",
    fix: supply
      ? `Plug a power supply, such as the ${supply.name}, into one of them instead.`
      : "Plug a power supply into one of them instead.",
  };
}

/**
 * The accessory end and the board end, when the board isn't in worksWith.
 * worksWith names boards, so only a board at the other end is checked: a
 * camera plugged into an adapter isn't held to its board list (ruling R16),
 * while the adapter's own list is checked where it meets the board.
 */
function unsupported(a: End, b: End): { acc: End; board: End } | undefined {
  for (const [acc, board] of [
    [a, b],
    [b, a],
  ]) {
    if (
      acc.port.worksWith &&
      isBoard(board.type) &&
      !acc.port.worksWith.includes(board.type)
    )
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
    } else if (powerInput(ctx, a) && powerInput(ctx, b)) {
      text = bothInputs(ctx, a, b);
    } else {
      const bad = unsupported(a, b);
      if (bad) {
        const names = joinList(
          bad.acc.port.worksWith!.map((t) => catalogName(t)),
        );
        const kind =
          getPart(bad.acc.type)?.category === "Helpers"
            ? "an adapter"
            : bad.acc.port.type.startsWith("csi-")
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
