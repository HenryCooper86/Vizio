// Rule 4: more current drawn from a supply than it can give. On a net with one
// live source that has a budget, the power-in pins' worst-case draw is added
// up. A driver's supply pin counts only its own draw: motor current isn't
// followed through the driver (R6). A board fed through one of its rails (a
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

import { getPart } from "../../parts/catalog";
import type { Figure, PinDef } from "../../parts/types";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import { motorOnSupply } from "./motorOnPin";
import type { Rule, RuleContext, Warning } from "../types";
import {
  about,
  batteriesFor,
  joinList,
  labelOn,
  ma,
  partName,
  partsOf,
  pinName,
  pinsOfPart,
  tieGroup,
  tiePinName,
  volts,
  warningId,
} from "./shared";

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
  const [battery] = batteriesFor(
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
  const pack = battery?.replace(/^the /, "");
  const names = [...new Set(loads.map((p) => partName(ctx, p.ref.part)))];
  const who =
    names.length > 2
      ? `these ${names.length} parts get their`
      : `${joinList(names)} ${names.length > 1 ? "get their" : "gets its"}`;
  const wire = `Wire ${pinName(ctx, feed)}${ground ? ` and ${ground.label}` : ""}`;
  const to = pack
    ? `to a ${pack} instead`
    : `to a supply that can give at least ${about(drawEst)}${ma(total)} mA`;
  return {
    text: `${wire} ${to}; ${who} power through ${feed.def.label}.`,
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
  return `Plug a ${volts(src.def.volts.value)} V supply into ${labelOn(ctx, src.ref.part, port.label)}.`;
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
    text: `Plug a ${volts(v.value)} V supply that can give at least ${about(drawEst)}${ma(total)} mA into ${labelOn(ctx, far.part, socket.label)} instead.`,
    part: far.part,
  };
}

/**
 * Per socket: a port line's `lineMaxMa` against the draw of the line at the
 * far end of its cable. The socket's `socketNoun` says what kind it is and
 * what plugs into it ("GMSL", "camera"); without one, its label and "part".
 */
function socketLimits(ctx: RuleContext): Warning[] {
  const out: Warning[] = [];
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
        const kind = socket.socketNoun?.kind ?? socket.label;
        const noun = socket.socketNoun?.takes ?? "part";
        const drawEst = Boolean(draw.estimate);
        const limitEst = Boolean(limit.estimate);
        out.push({
          id: warningId("too-much-current", [
            pinKey({ part: near.part, pin: pin.id }),
            pinKey({ part: far.part, pin: load.id }),
          ]),
          rule: "too-much-current",
          severity: "problem",
          what: `${partName(ctx, far.part)} can draw up to ${about(drawEst)}${ma(draw.value)} mA through ${labelOn(ctx, near.part, socket.label)}, more than one socket can carry.`,
          why: `Each ${kind} socket carries at most ${about(limitEst)}${ma(limit.value)} mA.`,
          fix: `Use a ${kind} ${noun} that draws ${about(limitEst)}${ma(limit.value)} mA or less.`,
          parts: [far.part, near.part],
          wires: [c.id],
          estimate: drawEst || limitEst,
        });
      }
    }
  }
  return out;
}

export const tooMuchCurrent: Rule = (ctx) => {
  const out: Warning[] = [];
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

    const drawEst = loads.some((p) => p.def.drawMa!.estimate);
    const budgetEst = Boolean(budget.estimate);
    const estimate = drawEst || budgetEst;
    const srcName = tiePinName(ctx, src);

    // The rails whose loads are counted here too: "its 3.3V" on the source's
    // own board, otherwise by their part's name.
    const own = fed.every((f) => f.rail.ref.part === src.ref.part);
    const railLabels = joinList(
      fed.map((f) =>
        own
          ? f.rail.def.label
          : labelOn(ctx, f.rail.ref.part, f.rail.def.label),
      ),
    );
    // A count of parts takes in the loads on those rails, so it names them
    // too: "3 parts on uno's 5V and 3.3V".
    const railNames = fed.length ? ` and ${railLabels}` : "";
    const who =
      loads.length > 2
        ? `${loads.length} parts on ${srcName}${railNames}`
        : joinList(loads.map((p) => tiePinName(ctx, p)));
    const when =
      loads.length > 1
        ? " together"
        : isMotor(loads[0])
          ? " when it stalls"
          : "";
    const what =
      loads.length > 2
        ? `${who} can draw up to ${about(drawEst)}${ma(total)} mA${when}, more than ${!fed.length ? "it" : own ? `its ${src.def.label}` : srcName} can supply.`
        : `${who} can draw up to ${about(drawEst)}${ma(total)} mA${when}, more than ${srcName} can supply.`;
    // The rails made from this one, whose loads are counted here too.
    const fedText = fed.length
      ? `including what ${own ? "its " : ""}${railLabels} ${fed.length > 1 ? "give" : "gives"} out, `
      : "";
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
      : `${partName(ctx, src.ref.part)}'s ground`;
    const [battery] = batteriesFor(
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
    const whom =
      names.length > 2
        ? `these ${names.length} parts from their`
        : `${joinList(names)} from ${names.length > 1 ? "their" : "its"}`;
    const pack = battery?.replace(/^the /, "");
    // Suggesting more of the battery that's already overloaded: say "a
    // second" one, and tell its − apart from the first pack's.
    const again = pack !== undefined && pack === getPart(src.partType)?.name;
    const movedNames =
      names.length > 2 ? `these ${names.length} parts` : joinList(names);
    const named =
      plugFix(ctx, src, loads, total, drawEst) ??
      feedFix(ctx, net, loads, total, drawEst);
    const handover = handoverFix(ctx, src);
    const fix =
      handover ??
      named?.text ??
      (!pack
        ? `Power ${whom} own supply that can give at least ${about(needEst)}${ma(need)} mA, and join its ground to ${join}.`
        : again
          ? `Power ${movedNames} from a second ${pack}, and wire the new pack's − to ${join}.`
          : `Power ${whom} own ${pack}, and wire the battery's − to ${join}.`);

    out.push({
      id: warningId(
        "too-much-current",
        [src, ...loads].map((p) => pinKey(p.ref)),
      ),
      rule: "too-much-current",
      severity: "problem",
      what,
      why: `${srcName} can supply ${budgetEst ? "about " : "only "}${ma(budget.value)} mA, ${fedText}and drawing more ${estimate ? "may" : "can"} make parts reset or damage ${partName(ctx, src.ref.part)}.`,
      fix,
      parts: [
        ...new Set([
          ...partsOf([src, ...loads]),
          ...(!handover && named?.part ? [named.part] : []),
        ]),
      ],
      wires: [...net.wireIds, ...fed.flatMap((f) => f.net.wireIds)],
      estimate,
    });
  }
  return [...out, ...socketLimits(ctx)];
};
