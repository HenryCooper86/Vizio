// Rule 12: a switch that would short a supply. For each pair of contacts a
// part's switch joins (a push button's two sides when pressed, a limit
// switch's COM and NO when pressed, COM and NC while released, a relay's COM
// and NO when on, COM and NC while off), it fires when one side's net has a
// live supply and no ground and the other side's net has a ground and no
// live supply, or when both sides are live at different voltages: switching
// joins them. Vizio never models the switch's state, so either is a problem.
// Once per part, for the first pair that does it.
//
// It stays quiet when:
//   - either side is unwired, or both sides are one net (a button wired on
//     one side only is rule 11's);
//   - the supply side has no power;
//   - power-wrong-place already reports either side's net (`netProblem`):
//     that warning comes first, and this one appears once it is fixed if the
//     short is still there (one mistake, one warning at a time);
//   - the ground is another battery pack's − and every supply is a pack:
//     packs in series, as power-wrong-place's short (`shortingGround`);
//   - two buttons are in series: neither joins the supply to ground alone.

import { pick } from "../../i18n/lang";
import { switchShortMessages } from "../../i18n/checks/switchShort";
import { getPart } from "../../parts/catalog";
import type { SwitchPair } from "../../parts/types";
import { pinKey } from "../nets";
import { pullAdvice } from "../pullPhrase";
import type { Net, NetPin, NetVolts } from "../nets";
import { handSwitch, switchPairs } from "../switches";
import type { Rule, RuleContext, Warning } from "../types";
import { netProblem, shortingGround } from "./powerWrongPlace";
import {
  freePins,
  partName,
  pinLabel,
  pinsOfPart,
  sourceVolts,
  tieGroup,
  tiePinName,
  warningId,
} from "./shared";

/** One side of a switch pair: the pair's pin, the pins tied to it, and its net. */
type Side = { pin: string; group: string[]; net: Net };

type Found = {
  part: string;
  pair: SwitchPair;
  /** The side with the supply (the higher one, for two supplies). */
  live: Side;
  far: Side;
  supply: NetPin;
  /** The ground switching joins the supply to, or the second supply. */
  ground?: NetPin;
  other?: NetPin;
};

const netOf = (ctx: RuleContext, part: string, pin: string) => {
  const key = pinKey({ part, pin });
  return ctx.nets.find((n) => n.pins.some((p) => pinKey(p.ref) === key));
};

/** The source that sets the net's voltage. */
export const supplyOf = (nv: NetVolts): NetPin =>
  nv.sources.find((p) => sourceVolts(p.def).nominal?.value === nv.volts) ??
  nv.sources[0];

/** The first switch pair of this part that would short a supply, if any. */
function findShort(ctx: RuleContext, part: string): Found | undefined {
  const type = ctx.design.parts.find((p) => p.id === part)?.type;
  const def = type ? getPart(type) : undefined;
  if (!def) return undefined;
  for (const pair of switchPairs(def)) {
    const side = (pin: string): Side | undefined => {
      const net = netOf(ctx, part, pin);
      return net && { pin, group: tieGroup(ctx, part, pin), net };
    };
    const a = side(pair.a);
    const b = side(pair.b);
    if (!a || !b || a.net === b.net) continue;
    if (netProblem(ctx, a.net) || netProblem(ctx, b.net)) continue;
    const va = ctx.power.netVolts.get(a.net.id);
    const vb = ctx.power.netVolts.get(b.net.id);
    // A supply on one side, a ground on the other.
    for (const [live, far, nv, farLive] of [
      [a, b, va, vb],
      [b, a, vb, va],
    ] as const) {
      if (!nv || farLive) continue;
      if (shortingGround(live.net.pins, nv.sources)) continue;
      const ground = shortingGround(far.net.pins, nv.sources);
      if (ground) return { part, pair, live, far, supply: supplyOf(nv), ground };
    }
    // Two supplies at different voltages.
    if (va && vb && va.volts !== vb.volts) {
      const [live, far, hi, lo] =
        va.volts > vb.volts ? [a, b, va, vb] : [b, a, vb, va];
      return { part, pair, live, far, supply: supplyOf(hi), other: supplyOf(lo) };
    }
  }
  return undefined;
}

/** True when rule 12 fires for this part. */
export function shortsSupply(ctx: RuleContext, part: string): boolean {
  return findShort(ctx, part) !== undefined;
}

/** The wires on this part's pins. */
const wiresOn = (ctx: RuleContext, part: string, pins: string[]) =>
  ctx.design.wires.filter((w) =>
    [w.a, w.b].some((e) => e.part === part && pins.includes(e.pin)),
  );

/**
 * The contact on this side whose wire runs to a pin `wanted` accepts (the
 * leg the ground wire is on), else the first wired contact on the side.
 */
function legOn(
  ctx: RuleContext,
  part: string,
  side: Side,
  wanted: (p: NetPin) => boolean,
): string {
  const byKey = new Map(side.net.pins.map((p) => [pinKey(p.ref), p]));
  let first: string | undefined;
  for (const w of ctx.design.wires)
    for (const [own, far] of [
      [w.a, w.b],
      [w.b, w.a],
    ]) {
      if (own.part !== part || !side.group.includes(own.pin)) continue;
      first ??= own.pin;
      const p = byKey.get(pinKey(far));
      if (p && wanted(p)) return own.pin;
    }
  return first ?? side.pin;
}

function warningOf(ctx: RuleContext, f: Found): Warning {
  const m = pick(switchShortMessages, ctx.lang);
  const pins = pinsOfPart(ctx, f.part);
  const label = (id: string) =>
    pinLabel(ctx, pins.find((p) => p.id === id)?.label ?? id);
  const name = partName(ctx, f.part);
  const supply = tiePinName(ctx, f.supply);
  const other = f.other && tiePinName(ctx, f.other);
  const a = label(f.pair.a);
  const b = label(f.pair.b);
  const what =
    f.pair.when === "pressed"
      ? m.pressed(name, supply, other)
      : m[f.pair.when](name, a, b, supply, other);
  const supplyLabel = pinLabel(ctx, f.supply.def.label);
  let fix: string;
  const def = getPart(ctx.design.parts.find((p) => p.id === f.part)!.type);
  if (def && handSwitch(def)) {
    // A limit switch: its terminals have names, not legs, so the fix names
    // what the wires are on.
    fix = m.switchFix(supplyLabel, f.other && pinLabel(ctx, f.other.def.label));
  } else if (f.pair.when !== "pressed") {
    fix = m.relayFix(a, b, f.ground ? label(f.far.pin) : undefined);
  } else {
    // The ground side also holds a board pin: a pull-down without its
    // resistor. The board's own pull-up does the job with no supply wire,
    // worded for the board (pullAdvice: a resistor where none is documented).
    const io = f.ground && f.far.net.pins.find((p) => p.def.kind === "io");
    const live = new Set(
      ctx.power.netVolts.get(f.live.net.id)!.sources.map((p) => pinKey(p.ref)),
    );
    // A pin with no pull-up (ESP32 GPIO34-39) moves to a free one that has
    // one: every output-capable io pin does (pinCapability's floatingInput).
    const to = io?.def.noInternalPull
      ? freePins(ctx, io.ref.part, ["out"], 1).labels[0]
      : undefined;
    fix =
      io && (!io.def.noInternalPull || to)
        ? m.pullupFix(
            label(legOn(ctx, f.part, f.far, (p) => p.def.kind === "ground")),
            label(legOn(ctx, f.part, f.live, (p) => live.has(pinKey(p.ref)))),
            supplyLabel,
            pinLabel(ctx, io.def.label),
            pullAdvice(ctx, io),
            to,
          )
        : m.buttonFix(
            supplyLabel,
            f.other && pinLabel(ctx, f.other.def.label),
          );
  }
  const far = f.ground ?? f.other!;
  return {
    id: warningId("switch-short", [
      pinKey({ part: f.part, pin: f.pair.a }),
      pinKey({ part: f.part, pin: f.pair.b }),
    ]),
    rule: "switch-short",
    severity: "problem",
    what,
    why: f.ground ? m.shortWhy : m.tiedWhy,
    fix,
    parts: [...new Set([f.part, f.supply.ref.part, far.ref.part])],
    wires: wiresOn(ctx, f.part, [...f.live.group, ...f.far.group]).map(
      (w) => w.id,
    ),
    estimate: false,
  };
}

export const switchShort: Rule = (ctx) =>
  ctx.design.parts.flatMap((p) => {
    const f = findShort(ctx, p.id);
    return f ? [warningOf(ctx, f)] : [];
  });
