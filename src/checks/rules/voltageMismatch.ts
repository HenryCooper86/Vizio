// Rule 2: a signal above what a pin that isn't 5 V tolerant can take: a 5 V
// signal into a 3.3 V pin, or a 3.3 V one into a 1.8 V pin (R8). A live supply
// on a signal net is power-wrong-place's (rule 3) to report, not this rule's
// (R20). Two board pins wired together have no known direction, so a 5 V board
// pin on another board's 3.3 V pin gets a "may" warning (I1).

import { pick } from "../../i18n/lang";
import { voltageMismatchMessages } from "../../i18n/checks/voltageMismatch";
import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  catalogName,
  partName,
  partsOf,
  pinLabel,
  pinName,
  swappedShifter,
  warningId,
  words,
} from "./shared";

// The top of the 3.3 V logic range: "VIH High-level input voltage … max
// VDD + 0.3" = 3.6 V (ESP32 datasheet, Table 5-3,
// https://documentation.espressif.com/esp32_datasheet_en.pdf). A level above
// it is a 5 V-class level for this rule.
const HIGH = 3.6;
// R8: a pin below the 3.3 V class (a 1.8 V pin) takes up to its own level plus
// the same 0.3 V margin, a generic figure (2.1 V for a 1.8 V pin), so warnings
// there say "may". A pin above LOW_CLASS keeps the firm 3.6 V limit, as in
// version 1. R24: only a pin with a fixed board level gets the estimate; a pin
// whose level follows a supply (a TB6612 input on its VCC) keeps the firm
// limit whatever that supply gives, as in version 1.
const MARGIN = 0.3;
const LOW_CLASS = 2.5;
const SHIFTER = "level-shifter-bss138";

type Source = { pin: NetPin; volts: number; estimate: boolean };
type Limit = { volts: number; estimate: boolean };

/** The highest level a victim pin can take, and whether that's an estimate. */
function limitOf(ctx: RuleContext, victim: NetPin): Limit {
  const own = ctx.power.levels.get(pinKey(victim.ref));
  const fixed = victim.def.logic !== undefined && "value" in victim.def.logic;
  if (!fixed || own === undefined || own > LOW_CLASS)
    return { volts: HIGH, estimate: false };
  return { volts: own + MARGIN, estimate: true };
}

/** The level a signal pin drives above `above`, and whether that figure is an estimate. */
function signalLevel(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  np: NetPin,
  above: number,
): Source | undefined {
  const v = ctx.power.levels.get(pinKey(np.ref));
  if (v === undefined || v <= above || !np.def.logic) return undefined;
  let estimate = false;
  if ("value" in np.def.logic) {
    estimate = Boolean(np.def.logic.estimate);
  } else {
    const net = netOfPin.get(
      pinKey({ part: np.ref.part, pin: np.def.logic.followsPin }),
    );
    estimate = Boolean(net && ctx.power.netVolts.get(net.id)?.estimate);
  }
  return { pin: np, volts: v, estimate };
}

function sourcesOf(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  net: Net,
  above: number,
): Source[] {
  const out: Source[] = [];
  // An io pin's direction is unknown, but one wired to a part's input must be
  // driving it (rule 8 needs it to be an output), so its level counts then.
  const drivesInput = net.pins.some((p) => p.def.kind === "input");
  for (const np of net.pins) {
    const k = np.def.kind;
    // A shifter with its rails swapped is rule 3's (one mistake, one warning).
    if (k === "shifted" && swappedShifter(ctx, np.ref.part)) continue;
    // An input with pull-ups (an I²C breakout's SDA/SCL) holds the line at
    // its own level.
    const pulled = k === "input" && np.def.pullUp === true;
    if (
      k === "output" ||
      k === "shifted" ||
      (k === "io" && drivesInput) ||
      pulled
    ) {
      const s = signalLevel(ctx, netOfPin, np, above);
      if (s) out.push(s);
    }
  }
  return out;
}

/** The shifter's channels: its LV1, LV2… pins. */
function shifterChannels(): number {
  const def = getPart(SHIFTER);
  return def
    ? resolvePins(def, defaultSettings(def)).filter((p) =>
        /^LV\d+$/.test(p.label),
      ).length
    : 0;
}

const msgs = (ctx: RuleContext) => pick(voltageMismatchMessages, ctx.lang);
// The English decides which fix fits 160 characters, so every language
// names the same pins.
const EN = voltageMismatchMessages.en;

/**
 * The level shifter between the source and its victims, one channel each:
 * named while the fix fits within 160 characters and the shifter's four
 * channels ("D1 → HV1 and HV2, LV1 → RX and LV2 → GPIO15"), otherwise
 * "one channel per pin". A shifter has one LV rail, so victims at more than
 * one level (a 3.3 V and a 1.8 V pin) get one shifter per level, highest
 * first: LV on 3.3 V would still be too much for the 1.8 V pin.
 */
function shifterFix(ctx: RuleContext, src: Source, victims: NetPin[]): string {
  const levelOf = (p: NetPin) => ctx.power.levels.get(pinKey(p.ref));
  const groups = new Map<number | undefined, NetPin[]>();
  for (const p of victims) {
    const lv = levelOf(p);
    groups.set(lv, [...(groups.get(lv) ?? []), p]);
  }
  if (groups.size > 1) return perLevelFix(ctx, src, groups);
  const lv = levelOf(victims[0]);
  const from = src.pin.def.label;
  const shifter = catalogName(SHIFTER);
  const m = msgs(ctx);
  const shown = (label: string) => pinLabel(ctx, label);
  if (victims.length === 1)
    return m.shifterOne(shifter, shown(from), shown(victims[0].def.label), src.volts, lv);
  const n = victims.length;
  const channels = shifterChannels();
  const to = victims.map((p) => p.def.label);
  const named = EN.shifterNamed(shifter, from, to, src.volts, lv);
  return n <= channels && named.length <= 160
    ? m.shifterNamed(shifter, shown(from), to.map(shown), src.volts, lv)
    : m.shifterPerPin(shifter, shown(from), src.volts, lv);
}

/** One shifter per victim level, each pin named while it fits 160 characters. */
function perLevelFix(
  ctx: RuleContext,
  src: Source,
  groups: Map<number | undefined, NetPin[]>,
): string {
  const from = src.pin.def.label;
  const shifter = catalogName(SHIFTER);
  const order = [...groups.keys()].sort(
    (a, b) => (b ?? -Infinity) - (a ?? -Infinity),
  );
  const levels = order.map((lv) => ({
    level: lv,
    pins: groups.get(lv)!.map((p) => p.def.label),
  }));
  const named = EN.perLevelNamed(shifter, from, src.volts, levels);
  const fits = order.every((lv) => groups.get(lv)!.length <= shifterChannels());
  const m = msgs(ctx);
  const shown = (label: string) => pinLabel(ctx, label);
  return fits && named.length <= 160
    ? m.perLevelNamed(
        shifter,
        shown(from),
        src.volts,
        levels.map((l) => ({ ...l, pins: l.pins.map(shown) })),
      )
    : m.perLevel(shifter, shown(from), src.volts, order);
}

/**
 * A board io pin wired to a lower-level io pin on another board (5 V on 3.3
 * V, or 3.3 V on 1.8 V). Every other board's pin that level is too high for
 * is a victim too (A107).
 */
function boardToBoard(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  net: Net,
  candidates: NetPin[],
): Warning | undefined {
  for (const first of candidates) {
    if (first.def.kind !== "io") continue;
    const limit = limitOf(ctx, first);
    const src = net.pins
      .filter((p) => p.def.kind === "io" && p.ref.part !== first.ref.part)
      .map((p) => signalLevel(ctx, netOfPin, p, limit.volts))
      .find((x): x is Source => !!x);
    if (!src) continue;
    const victims = candidates.filter(
      (p) =>
        p.def.kind === "io" &&
        p.ref.part !== src.pin.ref.part &&
        src.volts > limitOf(ctx, p).volts,
    );
    const level = { value: src.volts, estimate: src.estimate };
    const boards = (estimate: boolean) => [
      ...new Set(
        victims
          .filter((p) => limitOf(ctx, p).estimate === estimate)
          .map((p) => partName(ctx, p.ref.part)),
      ),
    ];
    const all = [...new Set(victims.map((p) => partName(ctx, p.ref.part)))];
    // One or two victim pins are named; three or more, the boards they are
    // on, at most three by name, so the copy stays within 160 characters.
    const m = msgs(ctx);
    const to =
      victims.length < 3
        ? words(ctx).list(victims.map((p) => pinName(ctx, p)))
        : m.pinsOnBoards(all);
    const limitEstimate = victims.some((p) => limitOf(ctx, p).estimate);
    return {
      id: warningId(
        "voltage-mismatch",
        [src.pin, ...victims].map((p) => pinKey(p.ref)),
      ),
      rule: "voltage-mismatch",
      severity: "problem",
      what: m.boardWhat(pinName(ctx, src.pin), to, level, all),
      why: m.boardWhy(victims.length > 1, boards(false), boards(true), level),
      fix: shifterFix(ctx, src, victims),
      parts: partsOf([src.pin, ...victims]),
      wires: [...net.wireIds],
      estimate: src.estimate || limitEstimate,
    };
  }
  return undefined;
}

export const voltageMismatch: Rule = (ctx) => {
  const netOfPin = new Map<string, Net>();
  for (const n of ctx.nets)
    for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);

  const out: Warning[] = [];
  for (const net of ctx.nets) {
    // A live supply here is rule 3's: one mistake, one warning (R20).
    if (ctx.power.netVolts.get(net.id)?.sources.length) continue;
    // A pin that runs at a 5 V-class level itself (a TB6612 input with VCC on
    // 5 V) takes that level fine, even though it isn't marked 5 V tolerant.
    const candidates = net.pins.filter((p) => {
      if (p.def.kind !== "io" && p.def.kind !== "input") return false;
      if (p.def.tolerant5V !== false) return false;
      const own = ctx.power.levels.get(pinKey(p.ref));
      return own === undefined || own <= HIGH;
    });
    if (!candidates.length) continue;
    // A source counts once it is above the lowest limit on the net.
    const lowest = Math.min(...candidates.map((p) => limitOf(ctx, p).volts));
    const sources = sourcesOf(ctx, netOfPin, net, lowest);
    if (!sources.length) {
      const w = boardToBoard(ctx, netOfPin, net, candidates);
      if (w) out.push(w);
      continue;
    }
    // The highest level wins, and harms the pins whose limit it is above.
    const src = sources.reduce((best, s) => (s.volts > best.volts ? s : best));
    const victims = candidates.filter((p) => src.volts > limitOf(ctx, p).volts);
    const limitEstimate = victims.some((p) => limitOf(ctx, p).estimate);
    const estimate = src.estimate || limitEstimate;

    const level = { value: src.volts, estimate: src.estimate };
    const victim = victims[0];
    const m = msgs(ctx);

    // B43: firm and estimated victims in two clauses.
    const firm = victims.filter((p) => !limitOf(ctx, p).estimate);
    const est = victims.filter((p) => limitOf(ctx, p).estimate);
    const names = (ps: NetPin[]) => ps.map((p) => pinName(ctx, p));
    const source = pinName(ctx, src.pin);
    const what =
      firm.length && est.length
        ? m.sendsMixed(source, level, names(firm), names(est))
        : m.sends(source, level, names(victims), limitEstimate);
    const fix = shifterFix(ctx, src, victims);

    out.push({
      id: warningId(
        "voltage-mismatch",
        [src.pin, ...victims].map((p) => pinKey(p.ref)),
      ),
      rule: "voltage-mismatch",
      severity: "problem",
      what,
      why: m.why(
        src.estimate || !firm.length,
        victims.length > 1 ? undefined : pinLabel(ctx, victim.def.label),
        [...new Set(victims.map((p) => partName(ctx, p.ref.part)))],
      ),
      fix,
      parts: partsOf([src.pin, ...victims]),
      wires: [...net.wireIds],
      estimate,
    });
  }
  return out;
};
