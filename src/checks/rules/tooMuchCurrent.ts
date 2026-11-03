// Rule 4: more current drawn from a supply than it can give. On a net with one
// live source that has a budget, the power-in pins' worst-case draw is added
// up. A driver's supply pin counts only its own draw: motor current isn't
// followed through the driver (R6). A board fed through one of its rails (a
// rail that isn't live, so a sink) counts its own draw. Each load counts once
// per tie group: a bus servo's two tied Vcc lines, both on the net when the
// chain runs through it, are one servo's draw.

import { getPart } from "../../parts/catalog";
import type { Figure } from "../../parts/types";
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
 * fix puts a supply big enough for all of them on it.
 */
function feedFix(
  ctx: RuleContext,
  net: Net,
  loads: NetPin[],
  total: number,
  drawEst: boolean,
): string | undefined {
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
  return `${wire} ${to}; ${who} power through ${feed.def.label}.`;
}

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

export const tooMuchCurrent: Rule = (ctx) => {
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    const live = ctx.power.netVolts.get(net.id)?.sources ?? [];
    // A supply on ground is a short, which rule 3 reports.
    if (net.pins.some((p) => p.def.kind === "ground")) continue;
    // A motor on a board's supply pin is rule 1's (one mistake, one warning).
    if (motorOnSupply(net.pins)) continue;
    const sources = distinctSources(ctx, live);
    if (sources.length !== 1) continue;
    const src = sources[0];
    const budget = src.def.maxCurrentMa;
    if (!budget) continue;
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
    const total = loads.reduce((sum, p) => sum + p.def.drawMa!.value, 0);
    if (total <= budget.value) continue;

    const drawEst = loads.some((p) => p.def.drawMa!.estimate);
    const budgetEst = Boolean(budget.estimate);
    const estimate = drawEst || budgetEst;
    const srcName = pinName(ctx, src);

    const who =
      loads.length > 2
        ? `${loads.length} parts on ${srcName}`
        : joinList(loads.map((p) => pinName(ctx, p)));
    const when =
      loads.length > 1
        ? " together"
        : isMotor(loads[0])
          ? " when it stalls"
          : "";
    const what =
      loads.length > 2
        ? `${who} can draw up to ${about(drawEst)}${ma(total)} mA${when}, more than it can supply.`
        : `${who} can draw up to ${about(drawEst)}${ma(total)} mA${when}, more than ${srcName} can supply.`;

    // Move the fewest, heaviest loads to their own supply, until what stays
    // fits the budget. Loads fed through a cable get the fix on their feed.
    const heaviest = [...loads].sort(
      (a, b) => b.def.drawMa!.value - a.def.drawMa!.value,
    );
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
    const fix =
      handoverFix(ctx, src) ??
      feedFix(ctx, net, loads, total, drawEst) ??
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
      why: `${srcName} can supply ${budgetEst ? "about " : "only "}${ma(budget.value)} mA, and drawing more ${estimate ? "may" : "can"} make parts reset or damage ${partName(ctx, src.ref.part)}.`,
      fix,
      parts: partsOf([src, ...loads]),
      wires: [...net.wireIds],
      estimate,
    });
  }
  return out;
};
