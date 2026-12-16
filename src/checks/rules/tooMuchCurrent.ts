// Rule 4: more current drawn from a supply than it can give. On a net with one
// live source that has a budget, the power-in pins' worst-case draw is added
// up. A driver's supply pin counts only its own draw: motor current isn't
// followed through the driver (R6); what its channels can give is checked in
// driverChannels.ts (R212). A board fed through one of its rails (a
// rail that isn't live, so a sink) counts its own draw. Each load counts once
// per tie group: a bus servo's two tied Vcc lines, both on the net when the
// chain runs through it, are one servo's draw.
//
// A rail a regulator makes from the source (`fedFrom`: the Uno's 3.3V, made
// from its 5V off USB), or from a board's rail the source feeds (the Uno's
// 5V pin on an outside 5 V supply), adds its loads to the source's while it
// is within its own budget. Over it, the rail adds its budget (all it can take) under its
// own name, since its warning already names its loads: each load is named
// once, and the source still counts the rail (A19).
//
// Separately, per socket: a port line with `lineMaxMa` (each of the S100
// camera board's GMSL sockets) can carry only that much to the part on its
// cable, whatever the shared budget behind it.

import { pick } from "../../i18n/lang";
import { tooMuchCurrentMessages } from "../../i18n/checks/tooMuchCurrent";
import { getPart } from "../../parts/catalog";
import type { Figure, PinDef } from "../../parts/types";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import { motorOnSupply } from "./motorOnPin";
import type { Rule, RuleContext, Warning } from "../types";
import {
  batteryNames,
  labelOn,
  partName,
  partsOf,
  pinLabel,
  pinName,
  pinsOfPart,
  textOf,
  tieGroup,
  tiePinName,
  underFed,
  warningId,
} from "./shared";

const msgs = (ctx: RuleContext) => pick(tooMuchCurrentMessages, ctx.lang);

/** Live sources, counting tied pins on one part (the Pi's two 5V) once. */
function distinctSources(ctx: RuleContext, sources: NetPin[]): NetPin[] {
  const seen = new Set<string>();
  return sources.filter((s) => {
    const key = `${s.ref.part}:${tieGroup(ctx, s.ref.part, s.def.id)[0]}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The narrowest bound: the highest minimum or the lowest maximum. */
function tightest(
  figures: (Figure | undefined)[],
  side: "min" | "max",
): Figure | undefined {
  let best: Figure | undefined;
  for (const f of figures) {
    if (!f) continue;
    if (!best || (side === "min" ? f.value > best.value : f.value < best.value))
      best = f;
  }
  return best;
}

const isMotor = (p: NetPin) => getPart(p.partType)?.category === "Motors";

/**
 * Loads that get their power only through a cable (bus servos on their
 * sockets) can't be wired to a supply of their own. When every load is a
 * port line and the net has a wireable power input on a part that also has a
 * port line here (the bus servo adapter's DC+), that input is the feed: the
 * fix puts a supply big enough for all of them on it, and names the feed's
 * part, which the warning then highlights too (B65).
 */
function feedFix(
  ctx: RuleContext,
  net: Net,
  loads: NetPin[],
  total: number,
  drawEst: boolean,
): Fix | undefined {
  if (!loads.every((p) => p.def.port)) return undefined;
  const lineParts = new Set(
    net.pins.filter((p) => p.def.port).map((p) => p.ref.part),
  );
  const feed = net.pins.find(
    (p) =>
      !p.def.port && p.def.kind === "power-in" && lineParts.has(p.ref.part),
  );
  if (!feed) return undefined;
  const ground = pinsOfPart(ctx, feed.ref.part).find(
    (p) => !p.port && p.kind === "ground",
  );
  const [pack] = batteryNames(
    tightest(
      [...loads.map((p) => p.def.minInVolts), feed.def.minInVolts],
      "min",
    ),
    tightest(
      [...loads.map((p) => p.def.maxInVolts), feed.def.maxInVolts],
      "max",
    ),
    total,
  );
  const names = [...new Set(loads.map((p) => partName(ctx, p.ref.part)))];
  return {
    text: msgs(ctx).feedFix({
      feed: pinName(ctx, feed),
      ground: ground && pinLabel(ctx, ground.label),
      pack,
      total: { value: total, estimate: drawEst },
      parts: names,
      via: pinLabel(ctx, feed.def.label),
    }),
    part: feed.ref.part,
  };
}

/** A fix, and the part it names that the warning doesn't already highlight. */
type Fix = { text: string; part?: string };

/**
 * A source that gives power only until a supply is plugged into one of its
 * part's ports (the S100 camera board's GMSL 12 V, ruling R4): the fix is to
 * plug one in.
 */
function handoverFix(ctx: RuleContext, src: NetPin): string | undefined {
  const portId = src.def.untilPlugged;
  if (!portId || !src.def.volts) return undefined;
  const placed = ctx.design.parts.find((p) => p.id === src.ref.part);
  const port = getPart(placed?.type ?? "")?.ports?.find((q) => q.id === portId);
  if (!port) return undefined;
  return msgs(ctx).handoverFix(
    src.def.volts.value,
    labelOn(ctx, src.ref.part, textOf(ctx, src.ref.part).port(port.id)),
  );
}

/**
 * A net's supply: its single live source with a budget (tied pins of one
 * part count once), and the loads that draw on it: power-in pins and sink
 * rails with a draw, once per tie group. Undefined for nets without one, and
 * for nets other rules report (a supply on ground, a motor on a board's
 * supply pin).
 */
function supplyOf(
  ctx: RuleContext,
  net: Net,
): { src: NetPin; budget: Figure; loads: NetPin[] } | undefined {
  const live = ctx.power.netVolts.get(net.id)?.sources ?? [];
  // A supply on ground is a short, which rule 3 reports.
  if (net.pins.some((p) => p.def.kind === "ground")) return undefined;
  // A motor on a board's supply pin is rule 1's (one mistake, one warning).
  if (motorOnSupply(net.pins)) return undefined;
  const sources = distinctSources(ctx, live);
  if (sources.length !== 1) return undefined;
  const src = sources[0];
  const budget = src.def.maxCurrentMa;
  if (!budget) return undefined;
  const liveKeys = new Set(live.map((p) => pinKey(p.ref)));
  const counted = new Set<string>();
  const loads = net.pins.filter((p) => {
    if (!p.def.drawMa) return false;
    // Moving an under-fed load to the right rail is power-wrong-place's fix.
    if (underFed(ctx, net, p)) return false;
    if (p.def.kind === "power-rail") {
      if (liveKeys.has(pinKey(p.ref))) return false;
    } else if (p.def.kind !== "power-in") return false;
    const key = `${p.ref.part}:${tieGroup(ctx, p.ref.part, p.def.id)[0]}`;
    if (counted.has(key)) return false;
    counted.add(key);
    return true;
  });
  return { src, budget, loads };
}

const drawOf = (loads: NetPin[]) =>
  loads.reduce((sum, p) => sum + p.def.drawMa!.value, 0);

/**
 * Rails of the source's part made from the source (`fedFrom`), each the only
 * source on its own net, with what they take from the source. A rail within
 * its own budget passes on its loads, named. A rail over it passes on only
 * its budget (it can't give more), as a stand-in for the rail itself: its
 * loads are named in its own warning, so each load is named once, but the
 * source still counts what the rail takes.
 */
function fedRails(
  ctx: RuleContext,
  src: NetPin,
): { net: Net; rail: NetPin; loads: NetPin[]; standIn?: NetPin }[] {
  const feeds = tieGroup(ctx, src.ref.part, src.def.id);
  const out: { net: Net; rail: NetPin; loads: NetPin[]; standIn?: NetPin }[] =
    [];
  for (const pin of pinsOfPart(ctx, src.ref.part)) {
    if (!pin.fedFrom || !feeds.includes(pin.fedFrom)) continue;
    const key = pinKey({ part: src.ref.part, pin: pin.id });
    const net = ctx.nets.find((n) => n.pins.some((p) => pinKey(p.ref) === key));
    const fed = net && supplyOf(ctx, net);
    if (!net || !fed || fed.src.ref.part !== src.ref.part) continue;
    if (!tieGroup(ctx, src.ref.part, pin.id).includes(fed.src.def.id)) continue;
    if (!fed.loads.length) continue;
    if (drawOf(fed.loads) <= fed.budget.value) {
      out.push({ net, rail: fed.src, loads: fed.loads });
      continue;
    }
    const standIn: NetPin = {
      ...fed.src,
      def: { ...fed.src.def, drawMa: fed.budget },
    };
    out.push({ net, rail: fed.src, loads: [standIn], standIn });
  }
  return out;
}

/**
 * A supply whose output is a plug (a power supply's DC lead) feeding parts
 * that get their power through cables: the fix is a bigger supply in the same
 * socket, whose part it names. It is general, for any plug-in supply and any
 * cable-fed loads; in the catalog today only the S100 camera board's DC jack
 * feeding GMSL cameras reaches it, which is what the tests cover.
 */
function plugFix(
  ctx: RuleContext,
  src: NetPin,
  loads: NetPin[],
  total: number,
  drawEst: boolean,
): Fix | undefined {
  const port = src.def.port?.id;
  const v = src.def.volts;
  if (!port || !v || !loads.every((p) => p.def.port)) return undefined;
  const cable = ctx.design.cables.find((c) =>
    [c.a, c.b].some((e) => e.part === src.ref.part && e.port === port),
  );
  if (!cable) return undefined;
  const far =
    cable.a.part === src.ref.part && cable.a.port === port ? cable.b : cable.a;
  const placed = ctx.design.parts.find((p) => p.id === far.part);
  const socket = getPart(placed?.type ?? "")?.ports?.find(
    (q) => q.id === far.port,
  );
  if (!socket) return undefined;
  return {
    text: msgs(ctx).plugFix(
      v.value,
      { value: total, estimate: drawEst },
      labelOn(ctx, far.part, textOf(ctx, far.part).port(socket.id)),
    ),
    part: far.part,
  };
}

/**
 * Per socket: a port line's `lineMaxMa` against the draw of the line at the
 * far end of its cable. The socket's `socketNoun` says what kind it is and
 * what plugs into it ("GMSL", "camera"); without one, its label and "part".
 */
function socketLimits(ctx: RuleContext): Overload[] {
  const out: Overload[] = [];
  const line = (part: string, port: string): PinDef[] =>
    pinsOfPart(ctx, part).filter((p) => p.port?.id === port);
  for (const c of ctx.design.cables) {
    for (const [near, far] of [
      [c.a, c.b],
      [c.b, c.a],
    ]) {
      const farLines = line(far.part, far.port);
      for (const pin of line(near.part, near.port)) {
        const limit = pin.lineMaxMa;
        if (!limit) continue;
        const load = farLines.find((p) => p.port!.line === pin.port!.line);
        const draw = load?.drawMa;
        if (!load || !draw || draw.value <= limit.value) continue;
        const nearType = ctx.design.parts.find((p) => p.id === near.part)?.type;
        const socket = getPart(nearType ?? "")?.ports?.find(
          (q) => q.id === near.port,
        );
        if (!socket) continue;
        // In the maker's language: the port's socket noun, else its label.
        const text = textOf(ctx, near.part);
        const noun = text.socketNoun(socket.id);
        const kind = noun?.kind ?? text.port(socket.id);
        const drawEst = Boolean(draw.estimate);
        const limitEst = Boolean(limit.estimate);
        const m = msgs(ctx);
        out.push({
          supply: near.part,
          warning: {
            id: warningId("too-much-current", [
              pinKey({ part: near.part, pin: pin.id }),
              pinKey({ part: far.part, pin: load.id }),
            ]),
            rule: "too-much-current",
            severity: "problem",
            what: m.socketWhat(
              partName(ctx, far.part),
              draw,
              labelOn(ctx, near.part, text.port(socket.id)),
            ),
            why: m.socketWhy(kind, limit),
            fix: m.socketFix(kind, noun?.takes, limit),
            parts: [far.part, near.part],
            wires: [c.id],
            estimate: drawEst || limitEst,
          },
        });
      }
    }
  }
  return out;
}

/**
 * A kit's own supply (rulings R157): every load on the supply is the same
 * kind of motor, its kit's maker documents running `count` of them from one
 * supply of these volts giving at least this much, there are no more than
 * that many, and this supply is at least that one. Their stall currents are
 * then not added up: the maker's figure for the set stands in for the sum.
 * One load of any other kind, one motor more, or a smaller or different
 * supply, and the sum counts as it always did.
 */
function kitRun(src: NetPin, budget: Figure, loads: NetPin[]): boolean {
  const kit = getPart(loads[0]?.partType ?? "")?.kitSupply;
  if (!kit || !loads.every((p) => p.partType === loads[0]!.partType)) return false;
  return loads.length <= kit.count && src.def.volts?.value === kit.volts.value && budget.value >= kit.minMa.value;
}

/** A rule 4 warning and the part whose supply it is about. */
export type Overload = { warning: Warning; supply: string };

/**
 * Rule 4's warnings, each with the placed part whose supply is over: the
 * net's live source, or the socket's part for a per-socket limit. Other rules
 * read this rather than a warning's `parts`, whose order isn't the source's.
 */
export function overloads(ctx: RuleContext): Overload[] {
  const out: Overload[] = [];
  for (const net of ctx.nets) {
    const supply = supplyOf(ctx, net);
    if (!supply) continue;
    const { src, budget } = supply;
    // Rails made from the source, or from a board's rail it feeds (the Uno's
    // 3.3V, made from its 5V pin when an outside supply is on it).
    const fed = [
      src,
      ...supply.loads.filter((p) => p.def.kind === "power-rail"),
    ].flatMap((p) => fedRails(ctx, p));
    const loads = [...supply.loads, ...fed.flatMap((f) => f.loads)];
    const total = drawOf(loads);
    if (total <= budget.value) continue;
    if (kitRun(src, budget, loads)) continue;

    const drawEst = loads.some((p) => p.def.drawMa!.estimate);
    const budgetEst = Boolean(budget.estimate);
    const estimate = drawEst || budgetEst;
    const srcName = tiePinName(ctx, src);

    // The rails whose loads are counted here too: "its 3.3V" on the source's
    // own board, otherwise by their part's name.
    const own = fed.every((f) => f.rail.ref.part === src.ref.part);
    const rails = fed.map((f) =>
      own ? pinLabel(ctx, f.rail.def.label) : labelOn(ctx, f.rail.ref.part, f.rail.def.label),
    );
    const m = msgs(ctx);
    const what = m.what({
      source: srcName,
      sourceLabel: pinLabel(ctx, src.def.label),
      loads: loads.map((p) => tiePinName(ctx, p)),
      rails,
      ownRails: own,
      stalls: loads.length === 1 && isMotor(loads[0]),
      total: { value: total, estimate: drawEst },
    });
    // Move the fewest, heaviest loads to their own supply, until what stays
    // fits the budget. Loads fed through a cable get the fix on their feed.
    // A rail's stand-in isn't a part to move: its own warning has the fix.
    const standIns = new Set(fed.flatMap((f) => f.standIn ?? []));
    const heaviest = loads
      .filter((p) => !standIns.has(p))
      .sort((a, b) => b.def.drawMa!.value - a.def.drawMa!.value);
    // Only rails over their own budget: their own warnings cover it.
    if (!heaviest.length) continue;
    const moved: NetPin[] = [];
    let left = total;
    for (const p of heaviest) {
      if (left <= budget.value) break;
      moved.push(p);
      left -= p.def.drawMa!.value;
    }
    const need = total - left;
    const needEst = moved.some((p) => p.def.drawMa!.estimate);
    const ground = pinsOfPart(ctx, src.ref.part).find(
      (p) => p.kind === "ground",
    );
    const join = ground
      ? labelOn(ctx, src.ref.part, ground.label)
      : m.groundOf(partName(ctx, src.ref.part));
    const [pack] = batteryNames(
      tightest(
        moved.map((p) => p.def.minInVolts),
        "min",
      ),
      tightest(
        moved.map((p) => p.def.maxInVolts),
        "max",
      ),
      need,
    );
    const names = [...new Set(moved.map((p) => partName(ctx, p.ref.part)))];
    // Suggesting more of the battery that's already overloaded: say "a
    // second" one, and tell its − apart from the first pack's.
    const again = pack !== undefined && pack === getPart(src.partType)?.name;
    const named =
      plugFix(ctx, src, loads, total, drawEst) ??
      feedFix(ctx, net, loads, total, drawEst);
    const handover = handoverFix(ctx, src);
    const fix =
      handover ??
      named?.text ??
      (!pack
        ? m.ownSupplyFix(names, { value: need, estimate: needEst }, join)
        : again
          ? m.secondPackFix(names, pack, join)
          : m.ownPackFix(names, pack, join));

    out.push({
      supply: src.ref.part,
      warning: {
        id: warningId(
          "too-much-current",
          [src, ...loads].map((p) => pinKey(p.ref)),
        ),
        rule: "too-much-current",
        severity: "problem",
        what,
        why: m.why({
          source: srcName,
          budget,
          rails,
          ownRails: own,
          may: estimate,
          board: partName(ctx, src.ref.part),
        }),
        fix,
        parts: [
          ...new Set([
            ...partsOf([src, ...loads]),
            ...(!handover && named?.part ? [named.part] : []),
          ]),
        ],
        wires: [...net.wireIds, ...fed.flatMap((f) => f.net.wireIds)],
        estimate,
      },
    });
  }
  return [...out, ...socketLimits(ctx)];
}

export const tooMuchCurrent: Rule = (ctx) =>
  overloads(ctx).map((o) => o.warning);
