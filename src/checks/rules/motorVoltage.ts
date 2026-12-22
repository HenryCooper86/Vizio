// Rule 3, a motor's side of it: a brushed motor on far more volts than its
// maker rates it for (R219), such as a 3–6 V motor on a 12 V supply. The
// driver's own supply pin is powerWrongPlace.ts's: a driver takes 12 V where
// the motor behind it doesn't.
//
// The line is FAR_OVER times the rating, not the rating itself. A 6 V motor
// on a 2S LiPo or six AA cells is ordinary practice (the driver drops some,
// and code holds the speed down), so a warning there would be noise; three
// LiPo cells or 12 V is another matter. The supply's nominal volts are
// compared, and the driver's own loss is not taken off: the only driver here
// with much of one is the L298N, and it changes no verdict at this line.
//
// Left alone: a stepper (its driver limits the coil's current, so a supply
// far over the coil's volts is how it is meant to be run), a motor of the
// maker's own (it carries no rating), a motor with a terminal still unwired,
// and any supply another warning is already about.

import { pick } from "../../i18n/lang";
import { motorVoltageMessages } from "../../i18n/checks/motorVoltage";
import { DRIVER_CHANNELS, MOTOR_WINDINGS } from "../../connect/channels";
import { CATALOG, getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins, type Figure } from "../../parts/types";
import { pinKey, type Net, type NetPin } from "../nets";
import { farContacts } from "../switches";
import type { Rule, RuleContext, Warning } from "../types";
import { motorOnSupply } from "./motorOnPin";
import { netProblem } from "./powerWrongPlace";
import { catalogName, fits, labelOn, partName, pinName, pinsOfPart, warningId } from "./shared";

/** How far over its rating a motor's supply may be before Vizio says so. This project's figure, no maker's. */
export const FAR_OVER = 1.5;

type Feed = { net: Net; source: NetPin; volts: number; estimate: boolean; driver?: string; input?: string };
type Hot = { part: string; rated: Figure; feed: Feed; wires: string[]; running: number };

export const motorVoltage: Rule = (ctx) => {
  const netOf = new Map<string, Net>();
  for (const n of ctx.nets) for (const p of n.pins) netOf.set(pinKey(p.ref), n);
  const hot: Hot[] = [];
  for (const placed of ctx.design.parts) {
    const rated = getPart(placed.type)?.motorMaxVolts;
    if (!rated) continue;
    for (const winding of MOTOR_WINDINGS[placed.type]?.windings ?? []) {
      const [a, b] = winding.map((pin) => netOf.get(pinKey({ part: placed.id, pin })));
      if (!a || !b || a === b || [a, b].some((n) => motorOnSupply(n.pins) || n.pins.some((p) => p.def.kind === "io"))) continue;
      const feed = [feedOf(ctx, netOf, a, b), feedOf(ctx, netOf, b, a)].filter((f) => f !== null).sort((x, y) => y.volts - x.volts)[0];
      if (!feed || feed.volts <= rated.value * FAR_OVER) continue;
      const running = pinsOfPart(ctx, placed.id).find((p) => p.id === winding[0])?.typicalMa?.value ?? 0;
      hot.push({ part: placed.id, rated, feed, wires: [...a.wireIds, ...b.wireIds], running });
    }
  }
  // One supply is one mistake, however many motors and drivers it feeds.
  const groups = new Map<string, Hot[]>();
  for (const h of hot) groups.set(h.feed.net.id, [...(groups.get(h.feed.net.id) ?? []), h]);
  return [...groups.values()].map((g) => warningFor(ctx, g));
};

/** What reaches a motor's terminal on `net` when the other is on `other`: a driver's supply, or a supply itself with a way back. */
function feedOf(ctx: RuleContext, netOf: Map<string, Net>, net: Net, other: Net): Feed | null {
  for (const out of net.pins.filter((p) => p.def.kind === "motor-out")) {
    if (DRIVER_CHANNELS[out.partType]?.drives === "stepper") continue;
    for (const input of out.def.drawsFrom?.pins ?? []) {
      const from = supplyOn(ctx, netOf.get(pinKey({ part: out.ref.part, pin: input })));
      if (from) return { ...from, driver: out.ref.part, input };
    }
  }
  const live = reached(netOf, net).map((n) => supplyOn(ctx, n)).find((f) => f !== null);
  const back = reached(netOf, other).some((n) => n.pins.some((p) => p.def.kind === "ground"));
  return live && back ? live : null;
}

/** The net and, through one switch or relay, the nets its contacts can join it to. */
function reached(netOf: Map<string, Net>, net: Net): Net[] {
  const far = net.pins.flatMap((p) => {
    const def = p.def.kind === "contact" ? getPart(p.partType) : undefined;
    return def ? farContacts(def, p.def.id).map((pin) => netOf.get(pinKey({ part: p.ref.part, pin }))) : [];
  });
  return [net, ...far.filter((n): n is Net => n !== undefined)];
}

/** The live supply on a net, unless rule 3 already has something to say about it. */
function supplyOn(ctx: RuleContext, net: Net | undefined): Feed | null {
  const live = net && ctx.power.netVolts.get(net.id);
  const source = live?.sources[0];
  if (!net || !live || !source || netProblem(ctx, net)) return null;
  return { net, source, volts: live.volts, estimate: live.estimate };
}

function warningFor(ctx: RuleContext, hot: Hot[]): Warning {
  const m = pick(motorVoltageMessages, ctx.lang);
  const { feed } = hot[0];
  const parts = [...new Set(hot.map((h) => h.part))];
  const drivers = [...new Set(hot.flatMap((h) => h.feed.driver ?? []))];
  const rated = hot.map((h) => h.rated).reduce((a, b) => (b.value < a.value ? b : a));
  const motors = parts.map((p) => partName(ctx, p));
  return {
    id: warningId("power-wrong-place", [pinKey(feed.source.ref), ...parts.map((p) => `${p}:rated`)]),
    rule: "power-wrong-place",
    severity: "problem",
    what: m.what({ motors, volts: { value: feed.volts, estimate: feed.estimate }, supply: pinName(ctx, feed.source), driver: drivers.length === 1 ? partName(ctx, drivers[0]) : undefined, rated }),
    why: m.why,
    fix: fixFor(ctx, hot, drivers, rated),
    parts: [...new Set([...parts, ...drivers, ...feed.net.pins.filter((p) => feed.source.ref.part === p.ref.part).map((p) => p.ref.part)])],
    wires: [...new Set([...feed.net.wireIds, ...hot.flatMap((h) => h.wires)])],
    estimate: feed.estimate || Boolean(rated.estimate),
  };
}

/** A converter already in the way is turned down; one driver gets a pack that suits it and the motors; else the volts to look for. */
function fixFor(ctx: RuleContext, hot: Hot[], drivers: string[], rated: Figure): string {
  const m = pick(motorVoltageMessages, ctx.lang);
  const { feed } = hot[0];
  const input = drivers.length === 1 ? pinsOfPart(ctx, drivers[0]).find((p) => p.id === feed.input) : undefined;
  const floor = input?.minInVolts?.value ?? 0;
  if (drivers.length < 2 && feed.source.partType === "lm2596" && floor <= rated.value) return m.converterFix(partName(ctx, feed.source.ref.part), rated);
  if (input) {
    const need = hot.reduce((n, h) => n + h.running, 0);
    const pack = packFor(input.minInVolts, input.maxInVolts, rated, need);
    if (pack) return m.packFix(labelOn(ctx, drivers[0], input.label), catalogName(pack), feed.volts);
  }
  return m.fix(rated, feed.volts);
}

/** The catalog battery nearest under the rating that the driver takes too, else the lowest one the driver takes that isn't far over. */
function packFor(min: Figure | undefined, max: Figure | undefined, rated: Figure, needMa: number): string | null {
  const packs = CATALOG.flatMap((def) => {
    if (!def.alwaysPowered || def.mains || def.ports?.some((p) => p.required)) return [];
    const plus = resolvePins(def, defaultSettings(def)).find((p) => p.kind === "power-out" && !p.port);
    const volts = plus?.volts?.value;
    if (!plus || volts === undefined || !fits(plus, min, max) || (plus.maxCurrentMa?.value ?? 0) < needMa) return [];
    return volts <= rated.value * FAR_OVER ? [{ id: def.id, volts }] : [];
  });
  const under = packs.filter((p) => p.volts <= rated.value).sort((a, b) => b.volts - a.volts)[0];
  return (under ?? packs.sort((a, b) => a.volts - b.volts)[0])?.id ?? null;
}
