// Rule 9: a cable between ports that don't take the same plug, between two
// power inputs (two boards' power sockets, or an S100's DC jack and its
// camera board's, R19), or between a plug that fits and an accessory its
// maker lists for other boards only. One warning per cable, in that order.
// A fix names only sockets that exist: a bridge on the diagram or in the
// catalog, a free socket on either part, or a catalog part with a socket the
// plug can be cabled to.

import { allParts, getPart } from "../../parts/catalog";
import {
  PORT_TYPE_LABEL,
  cableTypeFor,
  takesPower,
  type PortType,
} from "../../parts/ports";
import {
  defaultSettings,
  resolvePins,
  type PartDef,
  type PortDef,
} from "../../parts/types";
import type { Rule, RuleContext, Warning } from "../types";
import {
  catalogLabel,
  catalogName,
  joinList,
  labelOn,
  partName,
  pinsOfPart,
  socketsFor,
  warningId,
} from "./shared";

type End = { part: string; type: string; port: PortDef };

const portsOf = (type: string): PortDef[] => getPart(type)?.ports ?? [];

const isBoard = (type: string) => getPart(type)?.category === "Boards";

/** A bridge's port can take `end`: the plug fits and its maker allows it. */
const takes = (p: PortDef, end: End) =>
  Boolean(cableTypeFor(p.type, end.port.type)) &&
  (!p.worksWith || p.worksWith.includes(end.type));

/** Port index pairs (i, j) of `def` where port i takes `a` and port j takes `b`. */
function bridgePorts(def: PartDef, a: End, b: End): [number, number][] {
  const ports = def.ports ?? [];
  const anchored = (i: number, j: number) =>
    ports.every((p, k) => !(p.required && p.worksWith) || k === i || k === j);
  const out: [number, number][] = [];
  ports.forEach((p, i) => {
    if (!takes(p, a)) return;
    ports.forEach((q, j) => {
      if (j !== i && takes(q, b) && anchored(i, j)) out.push([i, j]);
    });
  });
  return out;
}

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
    return bridgePorts(def, a, b).length > 0;
  });
}

/**
 * Where the bridge comes from (B12): one already on the diagram with both of
 * the ports it would use free, by its name ("Put RDK X3 Camera Adapter 2
 * between them", "the" when it kept its catalog name); "another" when every
 * placed one is busy; otherwise the catalog part.
 */
function bridgeFix(ctx: RuleContext, def: PartDef, a: End, b: End): string {
  const ports = def.ports ?? [];
  const free = (part: string, port: PortDef) =>
    !ctx.design.cables.some((c) =>
      [c.a, c.b].some((e) => e.part === part && e.port === port.id),
    );
  const placed = ctx.design.parts.filter((p) => p.type === def.id);
  const ready = placed.find((p) =>
    bridgePorts(def, a, b).some(
      ([i, j]) => free(p.id, ports[i]) && free(p.id, ports[j]),
    ),
  );
  if (ready) {
    const name = partName(ctx, ready.id);
    return `Put ${name === def.name ? "the " : ""}${name} between them.`;
  }
  return placed.length
    ? `Put another ${def.name} between them.`
    : `Put the ${def.name} between them.`;
}

/**
 * A port of `onto`'s part, free of cables, that `from`'s plug fits. Never a
 * power input when `from` is one too: a lead between two jacks that take
 * power powers nothing (the S100's DC jack and its camera board's).
 */
function freePortFor(
  ctx: RuleContext,
  from: End,
  onto: End,
): PortDef | undefined {
  const fromTakesPower = powerInput(ctx, from);
  return portsOf(onto.type).find(
    (p) =>
      p.id !== onto.port.id &&
      cableTypeFor(p.type, from.port.type) &&
      !(fromTakesPower && powerInput(ctx, { ...onto, port: p })) &&
      !ctx.design.cables.some((c) =>
        [c.a, c.b].some((e) => e.part === onto.part && e.port === p.id),
      ),
  );
}

/** "FAKRA connectors (C-code, blue)": the plural of a port type's label. */
const plural = (t: PortType) =>
  PORT_TYPE_LABEL[t].replace(/\b(port|connector|header|jack)\b/, "$1s");

/**
 * Where to plug a plug that fits neither part: a catalog socket a cable joins
 * it to (`socketsFor`: its own boards first), named by an example, so the fix
 * never names a socket nothing in the catalog has (the D457's FAKRA, which
 * only the 4-in-1 cable's far end takes). With none, its own type. Every
 * port type's label takes "a" ("a USB-C port", "a FAKRA connector").
 *
 * A plug is never the example for a type the label calls a jack (the 12 V
 * Power Supply's DC plug for a DC barrel jack). A socket that takes power
 * (the S100's DC jack) is told to take a power supply whose plug fits, not
 * another power input (R19). An example whose label only repeats the type
 * ("Camera connector") is "the one on" its part.
 */
function elsewhere(ctx: RuleContext, plug: End): string {
  const all = socketsFor(plug.type, plug.port);
  const isPlug = (x: (typeof all)[number]) =>
    /\bjack\b/.test(PORT_TYPE_LABEL[x.port.type]) &&
    /\bplug\b/i.test(x.port.label);
  const supply = all.find((x) => isPlug(x) && x.def.category === "Power");
  // A socket that takes power wants the supply, not another power input.
  if (supply && powerInput(ctx, plug))
    return `Plug a power supply, such as the ${supply.def.name}, into ${labelOn(ctx, plug.part, plug.port.label)} instead.`;
  const to = all.find((x) => !isPlug(x));
  if (to) {
    const type = PORT_TYPE_LABEL[to.port.type];
    const like = type.toLowerCase().endsWith(to.port.label.toLowerCase())
      ? `the one on the ${to.def.name}`
      : catalogLabel(to.def.name, to.port.label);
    return `Plug it into a ${type} instead, like ${like}.`;
  }
  return `Plug it into a ${PORT_TYPE_LABEL[plug.port.type]} instead.`;
}

function doesntFit(
  ctx: RuleContext,
  a: End,
  b: End,
): Pick<Warning, "what" | "why" | "fix"> {
  const label = (e: End) => `${partName(ctx, e.part)} ${e.port.label}`;
  const bridge = bridgeFor(a, b);
  let fix: string;
  if (bridge) {
    fix = bridgeFix(ctx, bridge, a, b);
  } else {
    const onB = freePortFor(ctx, a, b);
    const onA = freePortFor(ctx, b, a);
    const found = onB ? { end: b, port: onB } : onA && { end: a, port: onA };
    // The end that moves is the one that isn't a board.
    const plug = isBoard(a.type) && !isBoard(b.type) ? b : a;
    fix = found
      ? `Plug it into a ${PORT_TYPE_LABEL[found.port.type]} instead, like ${labelOn(ctx, found.end.part, found.port.label)}.`
      : elsewhere(ctx, plug);
  }
  return {
    what: `${label(a)} and ${label(b)} don't take the same plug.`,
    why:
      a.port.type === b.port.type
        ? `No cable joins two ${plural(a.port.type)}.`
        : `A ${PORT_TYPE_LABEL[a.port.type as PortType]} can't connect to a ${PORT_TYPE_LABEL[b.port.type as PortType]}.`,
    fix,
  };
}

/**
 * B54: the accessory on a board it isn't made for is a go-between (an
 * adapter) whose other side holds a part that the board has a free socket
 * for: "plug Raspberry Pi Camera Module 3 straight into RDK X3 Module's CAM0".
 */
function straightInto(
  ctx: RuleContext,
  acc: End,
  board: End,
): string | undefined {
  for (const c of ctx.design.cables) {
    const ends = [c.a, c.b];
    const mine = ends.find(
      (e) => e.part === acc.part && e.port !== acc.port.id,
    );
    if (!mine) continue;
    const other = ends.find((e) => e !== mine)!;
    if (other.part === board.part) continue;
    const type = ctx.design.parts.find((p) => p.id === other.part)?.type;
    const port = type
      ? portsOf(type).find((p) => p.id === other.port)
      : undefined;
    if (!type || !port) continue;
    if (port.worksWith && !port.worksWith.includes(board.type)) continue;
    const socket = freePortFor(ctx, { part: other.part, type, port }, board);
    if (socket)
      return `plug ${partName(ctx, other.part)} straight into ${labelOn(ctx, board.part, socket.label)}`;
  }
  return undefined;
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
        const instead =
          straightInto(ctx, bad.acc, bad.board) ??
          `pick ${kind} made for ${partName(ctx, bad.board.part)}`;
        text = {
          what: `${partName(ctx, bad.acc.part)} isn't made for ${partName(ctx, bad.board.part)}.`,
          why: `Its maker's documents list it for ${names} only.`,
          fix: `Use it with ${catalogName(bad.acc.port.worksWith![0])}, or ${instead}.`,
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
