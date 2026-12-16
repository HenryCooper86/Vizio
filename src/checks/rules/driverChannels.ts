// Rule 4, a driver's side of it: motors that share one channel of a motor
// driver and together can draw more than the channel is rated to give (R212).
// The supply's side is in tooMuchCurrent.ts; motor current is still not
// followed back to the battery (R6).
//
// What counts as sharing: two or more motor windings, each with its two
// terminals on the channel's two outputs, so they are in parallel. Motors in
// series carry one current, not two, and are left alone. One motor on a
// channel is never flagged, even when its stall current is over the
// continuous rating (a TT motor on a TB6612FNG): that is how the driver is
// meant to be used, and a stall is a peak. Outputs joined to another
// channel's are left alone too: a bridge may be paralleled to carry more.

import { pick } from "../../i18n/lang";
import { driverChannelMessages } from "../../i18n/checks/driverChannels";
import { DRIVER_CHANNELS, MOTOR_WINDINGS } from "../../connect/channels";
import { getPart } from "../../parts/catalog";
import type { Figure } from "../../parts/types";
import { pinKey, type Net } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import { catalogName, partName, pinLabel, pinsOfPart, warningId } from "./shared";

type Winding = { part: string; pins: readonly [string, string]; draw: Figure; stalls: boolean };
type Channel = { pins: readonly [string, string]; nets: [Net | undefined, Net | undefined]; load: Winding[]; free: boolean };

const sum = (load: Winding[]) => load.reduce((n, w) => n + w.draw.value, 0);

/** The first windings that fit the rating together, always at least one, and the rest. */
function split(load: Winding[], limit: number): { kept: Winding[]; moved: Winding[] } {
  const kept: Winding[] = [], moved: Winding[] = [];
  for (const w of load) (!kept.length || sum(kept) + w.draw.value <= limit ? kept : moved).push(w);
  return { kept, moved };
}

export const driverChannels: Rule = (ctx) => {
  const netOf = new Map<string, Net>();
  for (const n of ctx.nets) for (const p of n.pins) netOf.set(pinKey(p.ref), n);
  const out: Warning[] = [];
  for (const driver of ctx.design.parts) {
    const limit = getPart(driver.type)?.channelMaxMa;
    const known = DRIVER_CHANNELS[driver.type];
    if (!limit || !known) continue;
    const channels = known.channels.map((pins) => channelOf(ctx, netOf, driver.id, pins));
    const over = channels.filter((c) => c.load.length > 1 && sum(c.load) > limit.value);
    if (!over.length) continue;

    const m = pick(driverChannelMessages, ctx.lang);
    const name = partName(ctx, driver.id);
    const labels = (c: Channel) => c.pins.map((id) => pinLabel(ctx, pinsOfPart(ctx, driver.id).find((p) => p.id === id)!.label)) as [string, string];
    const names = (load: Winding[]) => [...new Set(load.map((w) => partName(ctx, w.part)))];
    const worst = over.reduce((a, b) => (sum(b.load) > sum(a.load) ? b : a));
    const total = { value: sum(worst.load), estimate: worst.load.some((w) => w.draw.estimate) };
    const stalls = over.every((c) => c.load.every((w) => w.stalls));

    const moved = over.flatMap((c) => split(c.load, limit.value).moved);
    const spare = channels.find((c) => c.free);
    const fitsSpare = spare && split(moved, limit.value).moved.length === 0;
    out.push({
      id: warningId("too-much-current", over.flatMap((c) => [...c.pins.map((pin) => pinKey({ part: driver.id, pin })), ...c.load.map((w) => pinKey({ part: w.part, pin: w.pins[0] }))])),
      rule: "too-much-current",
      severity: "problem",
      what: over.length === 1 ? m.what({ motors: names(worst.load), driver: name, outputs: labels(worst), total, stalls }) : m.whatEach({ driver: name, outputs: over.map(labels), total, stalls }),
      why: m.why(name, limit),
      fix: fitsSpare ? m.spareFix(names(moved), labels(spare), name) : m.secondFix(names(moved), catalogName(driver.type), moved.length > channels.length, total),
      parts: [driver.id, ...new Set(over.flatMap((c) => c.load.map((w) => w.part)))],
      wires: [...new Set(over.flatMap((c) => c.nets.flatMap((n) => n?.wireIds ?? [])))],
      estimate: Boolean(limit.estimate) || total.estimate,
    });
  }
  return out;
};

/** A driver channel: its outputs' nets and the motor windings joined across them. */
function channelOf(ctx: RuleContext, netOf: Map<string, Net>, driver: string, pins: readonly [string, string]): Channel {
  const [a, b] = pins.map((pin) => netOf.get(pinKey({ part: driver, pin })));
  const others = (n: Net | undefined) => (n?.pins ?? []).filter((p) => !(p.ref.part === driver && pins.includes(p.ref.pin)));
  const free = !others(a).length && !others(b).length;
  const joined = [...others(a), ...others(b)].some((p) => p.def.kind === "motor-out");
  const load: Winding[] = [];
  if (a && b && a !== b && !joined) {
    for (const part of ctx.design.parts) {
      const motor = MOTOR_WINDINGS[part.type];
      for (const winding of motor?.windings ?? []) {
        const ends = winding.map((pin) => netOf.get(pinKey({ part: part.id, pin })));
        if (!((ends[0] === a && ends[1] === b) || (ends[0] === b && ends[1] === a))) continue;
        const draw = pinsOfPart(ctx, part.id).find((p) => p.id === winding[0])?.drawMa;
        if (draw) load.push({ part: part.id, pins: winding, draw, stalls: motor.kind === "dc" });
      }
    }
  }
  return { pins, nets: [a, b], load, free };
}
