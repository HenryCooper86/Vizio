// Rule 2: a signal above what a pin that isn't 5 V tolerant can take: a 5 V
// signal into a 3.3 V pin, or a 3.3 V one into a 1.8 V pin (R8). A live supply
// on a signal net is power-wrong-place's (rule 3) to report, not this rule's
// (R20). Two board pins wired together have no known direction, so a 5 V board
// pin on another board's 3.3 V pin gets a "may" warning (I1).
//
// Then the other way: a net's one driver whose high is below the lowest level
// an input reads as high (its `minHigh`), such as a 3.3 V board into an A4988
// with VDD on 5 V (0.7 × VDD = 3.5 V). One warning per net: a net the
// too-high branch already warns about gets nothing more. There a level
// shifter channel with nothing driving its far side isn't a driver: it only
// passes the level through.

import { pick } from "../../i18n/lang";
import { voltageMismatchMessages } from "../../i18n/checks/voltageMismatch";
import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Figure, PinDef } from "../../parts/types";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import { handSwitch, resolveMinHigh, switchPairs } from "../switches";
import { pullAdvice } from "../pullPhrase";
import type { Rule, RuleContext, Warning } from "../types";
import {
  catalogName,
  fits,
  HIGH,
  labelOn,
  limitOf,
  partName,
  partsOf,
  pinLabel,
  pinName,
  pinsOfPart,
  sourceVolts,
  swappedShifter,
  warningId,
  words,
} from "./shared";
import { switchedOver } from "./switchReads";

const SHIFTER = "level-shifter-bss138";

type Source = { pin: NetPin; volts: number; estimate: boolean };
/** Whether a pin's own logic level is an estimate: its figure, or the supply it follows. */
function levelEstimate(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  np: NetPin,
): boolean {
  if (!np.def.logic) return false;
  if ("value" in np.def.logic) return Boolean(np.def.logic.estimate);
  const net = netOfPin.get(
    pinKey({ part: np.ref.part, pin: np.def.logic.followsPin }),
  );
  return Boolean(net && ctx.power.netVolts.get(net.id)?.estimate);
}

/**
 * A pin whose level follows a supply pin of its own part that is fed above
 * that pin's maximum (an NRF24L01's VCC on 5 V): rule 3 reports the supply,
 * and the level that pin would have is no working level, so this rule leaves
 * it out as a source and as a victim (one mistake, one warning; R150).
 */
function overSupplied(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  np: NetPin,
): boolean {
  const logic = np.def.logic;
  if (!logic || !("followsPin" in logic)) return false;
  const key = pinKey({ part: np.ref.part, pin: logic.followsPin });
  const net = netOfPin.get(key);
  const max = net?.pins.find((p) => pinKey(p.ref) === key)?.def.maxInVolts;
  const nv = net && ctx.power.netVolts.get(net.id);
  return Boolean(nv && max && nv.maxVolts > max.value);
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
  if (overSupplied(ctx, netOfPin, np)) return undefined;
  return { pin: np, volts: v, estimate: levelEstimate(ctx, netOfPin, np) };
}

/** The pins that set the net's level: outputs, shifters, pulled-up inputs, and io pins wired to an input. */
function driversOf(ctx: RuleContext, net: Net): NetPin[] {
  // An io pin's direction is unknown, but one wired to a part's input must be
  // driving it (rule 8 needs it to be an output), so its level counts then.
  const drivesInput = net.pins.some((p) => p.def.kind === "input");
  return net.pins.filter((np) => {
    const k = np.def.kind;
    // A shifter with its rails swapped is rule 3's (one mistake, one warning).
    if (k === "shifted" && swappedShifter(ctx, np.ref.part)) return false;
    // An input with pull-ups (an I²C breakout's SDA/SCL) holds the line at
    // its own level.
    const pulled = k === "input" && np.def.pullUp === true;
    return (
      k === "output" ||
      k === "shifted" ||
      (k === "io" && drivesInput) ||
      pulled
    );
  });
}

/** A shifter channel's other side: HV1 for LV1, LV1 for HV1. */
function farSide(np: NetPin): string | undefined {
  if (np.partType !== SHIFTER) return undefined;
  const m = /^(lv|hv)(\d+)$/.exec(np.def.id);
  return m ? `${m[1] === "lv" ? "hv" : "lv"}${m[2]}` : undefined;
}

/**
 * A shifter channel whose far side has no output, io or shifted pin of its
 * own, whether or not an input is there: it only passes a level through, so
 * it isn't a source. Only the too-low branch asks; the over-voltage branch
 * still counts the channel (an ESP32 pin on a lone HV1 gets 5 V).
 */
function passesThrough(netOfPin: Map<string, Net>, np: NetPin): boolean {
  const far = farSide(np);
  if (np.def.kind !== "shifted" || !far) return false;
  const farKey = pinKey({ part: np.ref.part, pin: far });
  const channel = new Set([pinKey(np.ref), farKey]);
  const net = netOfPin.get(farKey);
  return !net?.pins.some(
    (p) =>
      !channel.has(pinKey(p.ref)) &&
      (p.def.kind === "output" || p.def.kind === "io" || p.def.kind === "shifted"),
  );
}

function sourcesOf(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  net: Net,
  above: number,
): Source[] {
  return driversOf(ctx, net)
    .map((np) => signalLevel(ctx, netOfPin, np, above))
    .filter((s): s is Source => !!s);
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

/**
 * The shifter channels a fix may name: those with neither pin wired on any
 * level shifter in the design. Naming a wired one would join the signal to
 * whatever is already on it (STEP onto DIR's net).
 */
function freeChannels(ctx: RuleContext, netOfPin: Map<string, Net>): number[] {
  const shifters = ctx.design.parts.filter((p) => p.type === SHIFTER);
  const out: number[] = [];
  for (let n = 1; n <= shifterChannels(); n++) {
    const wired = shifters.some((p) =>
      [`lv${n}`, `hv${n}`].some((pin) => netOfPin.has(pinKey({ part: p.id, pin }))),
    );
    if (!wired) out.push(n);
  }
  return out;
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
function shifterFix(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  src: Source,
  victims: NetPin[],
): string {
  const levelOf = (p: NetPin) => ctx.power.levels.get(pinKey(p.ref));
  const groups = new Map<number | undefined, NetPin[]>();
  for (const p of victims) {
    const lv = levelOf(p);
    groups.set(lv, [...(groups.get(lv) ?? []), p]);
  }
  const shifted = src.pin.def.kind === "shifted";
  // A shifter channel as the sender is never named, whatever the levels
  // ("HV1 → HV"). Victims at several levels: LV on the lowest, which every
  // pin can take.
  if (shifted && groups.size > 1) {
    const known = [...groups.keys()].filter((l): l is number => l !== undefined);
    const lowest =
      groups.has(undefined) || !known.length ? undefined : Math.min(...known);
    return msgs(ctx).downPerSignal(catalogName(SHIFTER), src.volts, lowest);
  }
  if (groups.size > 1) return perLevelFix(ctx, src, groups);
  const lv = levelOf(victims[0]);
  const from = src.pin.def.label;
  const shifter = catalogName(SHIFTER);
  const m = msgs(ctx);
  const shown = (label: string) => pinLabel(ctx, label);
  // A shifter channel sending the signal itself: naming it would wire a pin
  // to itself ("HV1 → HV1"). Move the receivers to the channel's other side
  // when that is free, otherwise the form that names no pins.
  if (shifted) {
    // Only an HV-side sender can move its receivers down: from an LV-side
    // sender, HV1 sits at the HV rail and would keep the high level.
    const move =
      lv === undefined || !/^hv\d+$/.test(src.pin.def.id)
        ? undefined
        : moveDownFix(ctx, netOfPin, src, victims, lv);
    return move ?? m.downPerSignal(shifter, src.volts, lv);
  }
  // Only channels with nothing on them yet, first free first.
  const free = freeChannels(ctx, netOfPin);
  if (!free.length) return m.shifterPerPin(shifter, shown(from), src.volts, lv);
  if (victims.length === 1)
    return m.shifterOne(shifter, shown(from), shown(victims[0].def.label), src.volts, lv, free[0]);
  const n = victims.length;
  const to = victims.map((p) => p.def.label);
  const channels = free.slice(0, n);
  const named = EN.shifterNamed(shifter, from, to, src.volts, lv, channels);
  return n <= free.length && named.length <= 160
    ? m.shifterNamed(shifter, shown(from), to.map(shown), src.volts, lv, channels)
    : m.shifterPerPin(shifter, shown(from), src.volts, lv);
}

/**
 * The sending channel's other side is unwired: the receiving pins move onto
 * it ("Move IO18 from HV1 to LV1, with LV on 3.3 V"), when the English fits
 * 160 characters.
 */
function moveDownFix(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  src: Source,
  victims: NetPin[],
  lv: number,
): string | undefined {
  const far = farSide(src.pin);
  if (!far || netOfPin.has(pinKey({ part: src.pin.ref.part, pin: far })))
    return undefined;
  const to = pinsOfPart(ctx, src.pin.ref.part).find((p) => p.id === far);
  if (!to) return undefined;
  const text = (c: RuleContext) => {
    const shown = (label: string) => pinLabel(c, label);
    return pick(voltageMismatchMessages, c.lang).downMove(
      [{ pins: victims.map((p) => shown(p.def.label)), from: shown(src.pin.def.label), to: shown(to.label) }],
      lv,
    );
  };
  return text(inEnglish(ctx)).length <= 160 ? text(ctx) : undefined;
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
      fix: shifterFix(ctx, netOfPin, src, victims),
      parts: partsOf([src.pin, ...victims]),
      wires: [...net.wireIds],
      estimate: src.estimate || limitEstimate,
    };
  }
  return undefined;
}

/** A signal level too high for some pin on the net. */
function tooHigh(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  net: Net,
): Warning | undefined {
  // A pin that runs at a 5 V-class level itself (a TB6612 input with VCC on
  // 5 V) takes that level fine, even though it isn't marked 5 V tolerant.
  const candidates = net.pins.filter((p) => {
    if (p.def.kind !== "io" && p.def.kind !== "input") return false;
    if (p.def.tolerant5V !== false) return false;
    const own = ctx.power.levels.get(pinKey(p.ref));
    return own === undefined || own <= HIGH;
  });
  if (!candidates.length) return undefined;
  // A source counts once it is above the lowest limit on the net.
  const lowest = Math.min(...candidates.map((p) => limitOf(ctx, p).volts));
  const sources = sourcesOf(ctx, netOfPin, net, lowest);
  if (!sources.length) return boardToBoard(ctx, netOfPin, net, candidates);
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
  const fix = shifterFix(ctx, netOfPin, src, victims);

  return {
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
  };
}

/**
 * An input whose minimum high is above the driver's level: what it needs,
 * its own level (the shifter's HV), and for a minimum that is a fraction of
 * its own level (0.7 × VDD), that fraction and the supply pin it follows.
 */
type LowVictim = {
  pin: NetPin;
  need: { volts: number; estimate: boolean };
  level: number;
  ofLevel?: { fraction: number; follows: string };
};

function lowVictims(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  net: Net,
  src: Source,
): LowVictim[] {
  const out: LowVictim[] = [];
  for (const p of net.pins) {
    const mh = p.def.minHigh;
    if (!mh || p === src.pin) continue;
    if (overSupplied(ctx, netOfPin, p)) continue;
    // An input whose own level isn't known stays quiet: unfinished and the
    // power rules cover its supply.
    const level = ctx.power.levels.get(pinKey(p.ref));
    if (level === undefined) continue;
    let need = resolveMinHigh(p.def, level);
    // A fraction of an estimated supply is judged at the supply's top too:
    // the Pico 2's VSYS reads 4.7 V but can reach 5 V (rulings R90).
    if (need && "ofLevel" in mh && p.def.logic && "followsPin" in p.def.logic) {
      const followed = netOfPin.get(
        pinKey({ part: p.ref.part, pin: p.def.logic.followsPin }),
      );
      const nv = followed && ctx.power.netVolts.get(followed.id);
      if (nv?.estimate && nv.maxVolts > level) {
        const atTop = resolveMinHigh(p.def, nv.maxVolts);
        if (atTop && atTop.volts > need.volts) need = atTop;
      }
    }
    if (!need || need.volts <= src.volts) continue;
    if (!("ofLevel" in mh)) {
      out.push({ pin: p, need, level });
      continue;
    }
    // A fraction of the pin's own level is as firm as that level too.
    const follows =
      p.def.logic && "followsPin" in p.def.logic
        ? p.def.logic.followsPin
        : undefined;
    out.push({
      pin: p,
      need: {
        volts: need.volts,
        estimate: need.estimate || levelEstimate(ctx, netOfPin, p),
      },
      level,
      ofLevel: follows ? { fraction: mh.ofLevel.value, follows } : undefined,
    });
  }
  return out;
}

const inEnglish = (ctx: RuleContext): RuleContext => ({ ...ctx, lang: "en" });

/** One net's too-low finding: its one driver, and the inputs it can't drive high. */
type LowNet = { net: Net; src: Source; victims: LowVictim[] };

/** A driving part's too-low findings on one victim part: one mistake, one warning. */
type LowGroup = { driver: string; victim: string; nets: LowNet[] };

/**
 * For inputs whose minimum high is a fraction of the supply they follow: a
 * power pin on the driver's part that the supply pins take and whose voltage
 * times the fraction is within the driver's level ("Wire A4988's VDD to ESP32
 * DevKitC's 3V3 instead"), the lowest such pin. Never a port's line or a pin
 * whose voltage is an estimate (the Pico 2's VSYS), and only while the
 * English fits 160 characters.
 */
function powerPinFix(
  ctx: RuleContext,
  driver: string,
  level: number,
  victims: LowVictim[],
): string | undefined {
  const follows: { part: string; def: PinDef }[] = [];
  for (const v of victims) {
    if (!v.ofLevel) return undefined;
    const part = v.pin.ref.part;
    if (follows.some((f) => f.part === part && f.def.id === v.ofLevel!.follows))
      continue;
    const def = pinsOfPart(ctx, part).find((p) => p.id === v.ofLevel!.follows);
    if (!def) return undefined;
    follows.push({ part, def });
  }
  // The range every supply pin takes.
  const higher = (a?: Figure, b?: Figure) => (!a || (b && b.value > a.value) ? b : a);
  const lower = (a?: Figure, b?: Figure) => (!a || (b && b.value < a.value) ? b : a);
  const min = follows.reduce<Figure | undefined>((r, f) => higher(r, f.def.minInVolts), undefined);
  const max = follows.reduce<Figure | undefined>((r, f) => lower(r, f.def.maxInVolts), undefined);
  const draw = follows.reduce((n, f) => n + (f.def.drawMa?.value ?? 0), 0);
  const fitting = pinsOfPart(ctx, driver).filter((p) => {
    if (p.port || (p.kind !== "power-out" && p.kind !== "power-rail")) return false;
    const { nominal, top } = sourceVolts(p);
    if (!nominal || !top || nominal.estimate || top.estimate) return false;
    return (
      fits(p, min, max) &&
      (p.maxCurrentMa?.value ?? 0) >= draw &&
      victims.every((v) => top.value * v.ofLevel!.fraction <= level)
    );
  });
  const alt = fitting.reduce<PinDef | undefined>(
    (best, p) => (!best || sourceVolts(p).top!.value < sourceVolts(best).top!.value ? p : best),
    undefined,
  );
  if (!alt) return undefined;
  const text = (c: RuleContext) =>
    pick(voltageMismatchMessages, c.lang).lowPowerFix(
      follows.map((f) => labelOn(c, f.part, f.def.label)),
      labelOn(c, driver, alt.label),
      min,
      max,
    );
  return text(inEnglish(ctx)).length <= 160 ? text(ctx) : undefined;
}

/**
 * The level shifter the other way round: the driver on LV at its own level,
 * each input on an HV channel at the inputs' level. One signal keeps the
 * one-driver forms; several signals get a channel each, named while they fit.
 * Inputs at more than one level get HV on each pin's own level.
 */
function shifterUpFix(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  nets: LowNet[],
  lv: number,
): string {
  const shifter = catalogName(SHIFTER);
  const m = msgs(ctx);
  const shown = (label: string) => pinLabel(ctx, label);
  const all = nets.flatMap((n) => n.victims);
  const levels = new Set(all.map((v) => v.level));
  const hv = levels.size === 1 ? all[0].level : undefined;
  // A shifter channel sending the signal itself: naming it would wire a pin
  // to itself ("LV1 → LV1"), so the form that names no pins.
  if (nets.some((n) => n.src.pin.def.kind === "shifted"))
    return m.upPerSignal(shifter, lv, hv);
  // Only channels with nothing on them yet, first free first.
  const free = freeChannels(ctx, netOfPin);
  if (nets.length > 1) {
    const pairs = nets.map((n, i) => ({
      from: n.src.pin.def.label,
      to: n.victims[0].pin.def.label,
      channel: free[i],
    }));
    const named =
      hv !== undefined &&
      nets.every((n) => n.victims.length === 1) &&
      nets.length <= free.length &&
      EN.upPairs(shifter, pairs, lv, hv).length <= 160;
    return named
      ? m.upPairs(shifter, pairs.map((x) => ({ ...x, from: shown(x.from), to: shown(x.to) })), lv, hv)
      : m.upPerSignal(shifter, lv, hv);
  }
  const from = nets[0].src.pin.def.label;
  if (all.length === 1 && free.length)
    return m.upOne(shifter, shown(from), shown(all[0].pin.def.label), lv, all[0].level, free[0]);
  const to = all.map((v) => v.pin.def.label);
  const channels = free.slice(0, to.length);
  if (
    all.length > 1 &&
    hv !== undefined &&
    to.length <= free.length &&
    EN.upNamed(shifter, from, to, lv, hv, channels).length <= 160
  )
    return m.upNamed(shifter, shown(from), to.map(shown), lv, hv, channels);
  return m.upPerPin(shifter, shown(from), lv, hv);
}

/**
 * Inputs on a shifter's LV channels that belong on HV: the channel's HV pin
 * is unwired, or the channel itself is what sends the signal, so its HV pin
 * holds the sending board's pin ("Move A4988 stepper driver's STEP from LV1
 * to HV1, with HV on 5 V"). Only when every signal has one such channel, the
 * inputs share one level, and the English fits 160 characters.
 */
function moveFix(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  victim: string,
  nets: LowNet[],
): string | undefined {
  const moves: { pins: string[]; from: string; to: string }[] = [];
  for (const n of nets) {
    const lvs = n.net.pins.filter((p) => {
      const far = farSide(p);
      return (
        p.def.group === "lv" &&
        far !== undefined &&
        (p === n.src.pin || !netOfPin.has(pinKey({ part: p.ref.part, pin: far })))
      );
    });
    if (lvs.length !== 1) return undefined;
    const far = farSide(lvs[0])!;
    const to = pinsOfPart(ctx, lvs[0].ref.part).find((p) => p.id === far);
    if (!to) return undefined;
    moves.push({
      pins: n.victims.map((v) => v.pin.def.label),
      from: lvs[0].def.label,
      to: to.label,
    });
  }
  const all = nets.flatMap((n) => n.victims);
  if (new Set(all.map((v) => v.level)).size !== 1) return undefined;
  const hv = all[0].level;
  const text = (c: RuleContext) => {
    const shown = (label: string) => pinLabel(c, label);
    return pick(voltageMismatchMessages, c.lang).upMove(
      partName(c, victim),
      moves.map((x) => ({ pins: x.pins.map(shown), from: shown(x.from), to: shown(x.to) })),
      hv,
    );
  };
  return text(inEnglish(ctx)).length <= 160 ? text(ctx) : undefined;
}

/** The net's one driver sends a high too low for an input to read as high. */
function tooLow(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  net: Net,
): LowNet | undefined {
  // Two or more drivers: which one sets the level isn't known, so the net
  // stays quiet. A shifter channel with nothing driving its far side only
  // passes the level through, so it isn't one of them.
  const drivers = driversOf(ctx, net).filter((np) => !passesThrough(netOfPin, np));
  if (drivers.length !== 1) return undefined;
  const src = signalLevel(ctx, netOfPin, drivers[0], -Infinity);
  if (!src) return undefined;
  const victims = lowVictims(ctx, netOfPin, net, src);
  return victims.length ? { net, src, victims } : undefined;
}

/**
 * One driving part's too-low signals into one part, across nets, as one
 * warning: an A4988 with VDD on 5 V is one wrong supply wire, however many
 * of its inputs a 3.3 V board drives.
 */
function lowWarning(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  g: LowGroup,
): Warning {
  const order = pinsOfPart(ctx, g.victim).map((p) => p.id);
  const at = (v: LowVictim) => order.indexOf(v.pin.def.id);
  const nets = g.nets
    .map((n) => ({ ...n, victims: [...n.victims].sort((a, b) => at(a) - at(b)) }))
    .sort((a, b) => at(a.victims[0]) - at(b.victims[0]));
  const victims = nets.flatMap((n) => n.victims).sort((a, b) => at(a) - at(b));
  const srcs = nets.map((n) => n.src);

  const estimate =
    srcs.some((s) => s.estimate) || victims.some((v) => v.need.estimate);
  // The highest level any driver sends, and the highest minimum any named
  // input needs, so neither figure is understated.
  const top = Math.max(...srcs.map((s) => s.volts));
  const level = {
    value: top,
    estimate: srcs.some((s) => s.volts === top && s.estimate),
  };
  const most = Math.max(...victims.map((v) => v.need.volts));
  const need = {
    value: most,
    estimate: victims.some((v) => v.need.volts === most && v.need.estimate),
  };
  const what = (c: RuleContext, pins: string[] | number) =>
    pick(voltageMismatchMessages, c.lang).lowWhat(
      srcs.length === 1 ? pinName(c, srcs[0].pin) : partName(c, g.driver),
      level,
      partName(c, g.victim),
      pins,
      need,
      estimate,
    );
  const labels = (c: RuleContext) => victims.map((v) => pinLabel(c, v.pin.def.label));
  // The English decides whether the pins are named or counted.
  const listed = what(inEnglish(ctx), labels(inEnglish(ctx))).length <= 160;
  const pins = [...srcs.map((s) => s.pin), ...victims.map((v) => v.pin)];
  const low = Math.min(...srcs.map((s) => s.volts));
  return {
    id: warningId("voltage-mismatch", [
      g.driver,
      g.victim,
      "low",
      ...pins.map((p) => pinKey(p.ref)),
    ]),
    rule: "voltage-mismatch",
    severity: "problem",
    what: what(ctx, listed ? labels(ctx) : victims.length),
    why: msgs(ctx).lowWhy(estimate, [partName(ctx, g.victim)]),
    fix:
      powerPinFix(ctx, g.driver, low, victims) ??
      moveFix(ctx, netOfPin, g.victim, nets) ??
      shifterUpFix(ctx, netOfPin, nets, top),
    parts: [g.driver, g.victim],
    wires: [...new Set(nets.flatMap((n) => [...n.net.wireIds]))],
    estimate,
  };
}

/**
 * A board io pin read through a button or relay contact whose far side is a
 * live supply above what the pin can take: pressing (or switching on) puts
 * that supply on the pin. The nets never join through the switch, so the
 * checks above can't see it. One warning per pin, naming the highest supply;
 * rule 8's floating notes give way to it (one mistake, one warning).
 */
function switchOver(ctx: RuleContext, net: Net): Warning[] {
  const out: Warning[] = [];
  for (const io of net.pins) {
    if (io.def.kind !== "io") continue;
    const over = switchedOver(ctx, net, io);
    if (!over) continue;
    const { supply, volts: top, limit, far } = over;
    const contactPart = far.contact.ref.part;
    const def = getPart(far.contact.partType);
    const pair =
      (def &&
        switchPairs(def).find(
          (p) =>
            [p.a, p.b].includes(far.contact.ref.pin) &&
            [p.a, p.b].includes(far.farPin),
        )) ||
      undefined;
    const when = far.buttons ? "pressed" : (pair?.when ?? "on");
    const labels = pinsOfPart(ctx, contactPart);
    const labelOfPinIn = (c: RuleContext, id: string) =>
      pinLabel(c, labels.find((p) => p.id === id)?.label ?? id);
    const m = msgs(ctx);
    const may = top.estimate === true || limit.estimate;
    const sameBoard = supply.ref.part === io.ref.part;
    const ioLabel = pinLabel(ctx, io.def.label);
    const level = { value: top.value, estimate: top.estimate === true };
    // The supply is named with its board while the English fits 160
    // characters, otherwise by its label alone (the board is on the pin's
    // side too).
    const whatOf = (c: RuleContext, full: boolean) =>
      pick(voltageMismatchMessages, c.lang).switchOver(
        partName(c, contactPart),
        when,
        pair ? labelOfPinIn(c, pair.a) : "",
        pair ? labelOfPinIn(c, pair.b) : "",
        full || !sameBoard ? pinName(c, supply) : pinLabel(c, supply.def.label),
        sameBoard ? pinLabel(c, io.def.label) : pinName(c, io),
        level,
        may,
      );
    const full = whatOf(inEnglish(ctx), true).length <= 160;
    out.push({
      id: warningId("voltage-mismatch", [
        pinKey(io.ref),
        pinKey(supply.ref),
        "switch",
      ]),
      rule: "voltage-mismatch",
      severity: "problem",
      what: whatOf(ctx, full),
      why: m.why(may, ioLabel, [partName(ctx, io.ref.part)]),
      fix: m.switchOverFix(
        sameBoard ? pinLabel(ctx, supply.def.label) : pinName(ctx, supply),
        ioLabel,
        pullAdvice(ctx, io),
        far.buttons,
        def !== undefined && handSwitch(def),
      ),
      parts: partsOf([io, far.contact, supply]),
      wires: [...new Set([...net.wireIds, ...far.net.wireIds])],
      estimate: may,
    });
  }
  return out;
}

export const voltageMismatch: Rule = (ctx) => {
  const netOfPin = new Map<string, Net>();
  for (const n of ctx.nets)
    for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);

  const out: Warning[] = [];
  const groups = new Map<string, LowGroup>();
  for (const net of ctx.nets) {
    // A live supply here is rule 3's: one mistake, one warning (R20).
    if (ctx.power.netVolts.get(net.id)?.sources.length) continue;
    // A switch that puts a supply on the pin: nothing else here is left to say.
    const over = switchOver(ctx, net);
    if (over.length) {
      out.push(...over);
      continue;
    }
    // Too high first: a net it warns about gets nothing more.
    const high = tooHigh(ctx, netOfPin, net);
    if (high) {
      out.push(high);
      continue;
    }
    const low = tooLow(ctx, netOfPin, net);
    if (!low) continue;
    const driver = low.src.pin.ref.part;
    for (const victim of new Set(low.victims.map((v) => v.pin.ref.part))) {
      const key = `${driver}\n${victim}`;
      const g = groups.get(key) ?? { driver, victim, nets: [] };
      g.nets.push({ ...low, victims: low.victims.filter((v) => v.pin.ref.part === victim) });
      groups.set(key, g);
    }
  }
  for (const g of groups.values()) out.push(lowWarning(ctx, netOfPin, g));
  return out;
};
