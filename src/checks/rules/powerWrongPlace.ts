// Rule 3: power into the wrong place. On each net with a live source, the
// first of these that applies (one mistake, one warning):
//   0. a supply wired straight to ground: a short;
//   1. a supply on a signal pin (io/input/output) or a pin the board uses
//      itself (reserved), except an input its maker says may be tied to a
//      supply to hold it high (`tieHigh`, R176);
//   2. a supply above a power pin's maxInVolts;
//   3. two live sources of different voltage tied together;
//   4. a board's rail that its regulator makes from VIN or its jack, with a
//      second supply on it at the same voltage (A27);
//   5. a supply below a power pin's minInVolts ("may be too low", R16).
// Separately, once per level shifter: its LV rail above its HV rail (I6); and
// once per board its maker says to power one way at a time: two ways (R217).

import { pick } from "../../i18n/lang";
import {
  powerWrongPlaceMessages,
  type RunsFrom,
  type SettingName,
  type Unhook,
} from "../../i18n/checks/powerWrongPlace";
import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Figure, PinDef, SettingDef } from "../../parts/types";
import type { Net, NetPin, NetVolts } from "../nets";
import { pinKey } from "../nets";
import { resolveMinHigh } from "../switches";
import type { Rule, RuleContext, Warning } from "../types";
import {
  batteryNames,
  fits,
  labelOn,
  partName,
  partsOf,
  pinLabel,
  pinName,
  pinsOfPart,
  placedSupplies,
  sourceVolts,
  swappedShifter,
  switchedOff,
  textOf,
  tieGroup,
  tiePinName,
  underFed,
  warningId,
} from "./shared";

const BUCK = "lm2596";
const BUCK_SETTING = "outVolts";

const isPower = (p: NetPin) =>
  p.def.kind === "power-in" || p.def.kind === "power-rail";
const est = (...f: (Figure | undefined)[]) => f.some((x) => x?.estimate);
/** The longest a field of catalog copy may be (users' names aside, A31). */
const COPY_MAX = 160;

const msgs = (ctx: RuleContext) => pick(powerWrongPlaceMessages, ctx.lang);
// The English decides what fits 160 characters, so every language names the
// same sources and parts.
const EN = powerWrongPlaceMessages.en;

const partNames = (ctx: RuleContext, pins: NetPin[]) =>
  partsOf(pins).map((id) => partName(ctx, id));

type Fix = { text: string; estimate: boolean };

/**
 * A part's tied port lines once each: a bus servo's two Vcc lines are one
 * input, so it is named once. Other pins are kept as they are.
 */
function onePerTiedLine(ctx: RuleContext, pins: NetPin[]): NetPin[] {
  const seen = new Set<string>();
  return pins.filter((p) => {
    if (!p.def.port) return true;
    const key = `${p.ref.part}:${tieGroup(ctx, p.ref.part, p.def.id)[0]}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Another power pin on the victim's part that takes this source's voltage.
 * A port's lines take a cable, never a wire, so they're never offered. Nor is
 * the source itself, a pin tied to it, or a pin already on this net (A105: a
 * board's 3V3 wired to its own EN isn't told to move the wire to 3V3).
 */
function otherPowerPin(
  ctx: RuleContext,
  net: Net,
  src: NetPin,
  victim: NetPin,
): Fix | undefined {
  const onNet = new Set(net.pins.map((p) => pinKey(p.ref)));
  const srcTie =
    src.ref.part === victim.ref.part
      ? tieGroup(ctx, src.ref.part, src.def.id)
      : [];
  const alt = pinsOfPart(ctx, victim.ref.part).find(
    (p) =>
      !p.port &&
      (p.kind === "power-in" || p.kind === "power-rail") &&
      p.id !== victim.def.id &&
      !srcTie.includes(p.id) &&
      !onNet.has(pinKey({ part: victim.ref.part, pin: p.id })) &&
      (p.minInVolts || p.maxInVolts) &&
      fits(src.def, p.minInVolts, p.maxInVolts),
  );
  if (!alt) return undefined;
  return {
    text: msgs(ctx).movePin(
      pinLabel(ctx, victim.def.label),
      pinLabel(ctx, alt.label),
      alt.minInVolts,
      alt.maxInVolts,
    ),
    estimate: est(alt.minInVolts, alt.maxInVolts),
  };
}

/**
 * The LM2596 set to a voltage the victim takes, if the source can feed it
 * and its output carries every over-fed load that would move behind it.
 */
function buckFix(
  ctx: RuleContext,
  src: NetPin,
  victim: NetPin,
  victims: NetPin[],
): Fix | undefined {
  const def = getPart(BUCK);
  const { nominal } = sourceVolts(src.def);
  if (!def || !nominal) return undefined;
  const min = victim.def.minInVolts?.value ?? -Infinity;
  const max = victim.def.maxInVolts?.value ?? Infinity;
  const target = [victim.def.volts?.value, 5, 3.3].find(
    (v) => v !== undefined && v >= min && v <= max,
  );
  if (target === undefined) return undefined;
  const pins = resolvePins(def, {
    ...defaultSettings(def),
    [BUCK_SETTING]: target,
  });
  const inPlus = pins.find((p) => p.kind === "power-in");
  const outPlus = pins.find((p) => p.kind === "power-out");
  if (!inPlus || !outPlus) return undefined;
  if (inPlus.minInVolts && nominal.value < inPlus.minInVolts.value)
    return undefined;
  const top = sourceVolts(src.def).top ?? nominal;
  if (inPlus.maxInVolts && top.value > inPlus.maxInVolts.value)
    return undefined;
  // Advice that trades this warning for too-much-current on the buck is no fix.
  const draw = victims.reduce((sum, p) => sum + (p.def.drawMa?.value ?? 0), 0);
  if (outPlus.maxCurrentMa && draw > outPlus.maxCurrentMa.value)
    return undefined;
  return {
    text: msgs(ctx).buck(
      def.name,
      target,
      pinLabel(ctx, src.def.label),
      pinLabel(ctx, inPlus.label),
      pinLabel(ctx, outPlus.label),
      pinLabel(ctx, victim.def.label),
    ),
    estimate: false,
  };
}

type Range = { min?: Figure; max?: Figure };

/**
 * The voltages every one of these pins takes: the highest minimum and the
 * lowest maximum. Undefined when no one voltage suits them all.
 */
function sharedRange(pins: NetPin[]): Range | undefined {
  let min: Figure | undefined;
  let max: Figure | undefined;
  for (const { def } of pins) {
    if (def.minInVolts && (!min || def.minInVolts.value > min.value))
      min = def.minInVolts;
    if (def.maxInVolts && (!max || def.maxInVolts.value < max.value))
      max = def.maxInVolts;
  }
  return min && max && min.value > max.value ? undefined : { min, max };
}

/**
 * A supply elsewhere in the design that suits every victim (`range`) and can
 * carry `need` mA, on none of the victims' parts: a live source on
 * another net, or an unwired supply pin on a part that is powered by USB or
 * is a battery (so the pin is sure to be live), but not on a part waiting
 * for a cable in a required port (B56, `placedSupplies`). Never a port's
 * line: those take a cable, not a wire.
 */
function designSupply(
  ctx: RuleContext,
  net: Net,
  victims: NetPin[],
  { min, max }: Range,
  need: number,
): Fix | undefined {
  const own = new Set(victims.map((p) => p.ref.part));
  const candidates: { part: string; def: PinDef }[] = [];
  for (const [id, nv] of ctx.power.netVolts)
    if (id !== net.id)
      for (const s of nv.sources)
        if (!s.def.port) candidates.push({ part: s.ref.part, def: s.def });
  candidates.push(...placedSupplies(ctx));
  for (const c of candidates) {
    if (own.has(c.part)) continue;
    if (!fits(c.def, min, max)) continue;
    if ((c.def.maxCurrentMa?.value ?? 0) < need) continue;
    const v = sourceVolts(c.def).nominal!;
    return {
      text: msgs(ctx).moveTo(labelOn(ctx, c.part, c.def.label), v),
      estimate: Boolean(v.estimate),
    };
  }
  return undefined;
}

function suppliesFix(
  ctx: RuleContext,
  src: NetPin,
  { min, max }: Range,
  need: number,
): Fix {
  const names = batteryNames(min, max, need, src.partType);
  const m = msgs(ctx);
  if (names.length) return { text: m.useBatteries(names), estimate: false };
  return {
    text: m.useSupply(min, max),
    estimate: est(min, max),
  };
}

/**
 * A ground pin among `pins` that these live sources would be shorted to.
 * Battery packs in series (one pack's + on another pack's −) aren't a short,
 * so another pack's − doesn't count when every source is a pack.
 */
export function shortingGround(
  pins: NetPin[],
  sources: NetPin[],
): NetPin | undefined {
  const isBattery = (p: NetPin) => !!getPart(p.partType)?.alwaysPowered;
  const sourceParts = new Set(sources.map((p) => p.ref.part));
  const inSeries = (p: NetPin) =>
    isBattery(p) && !sourceParts.has(p.ref.part) && sources.every(isBattery);
  return pins.find((p) => p.def.kind === "ground" && !inSeries(p));
}

/** A live supply on a net with a ground pin: a short circuit. */
function short(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  const ground = shortingGround(net.pins, sources);
  if (!ground) return undefined;
  const src = sources[0];
  // Point at the wire to remove: one from a supply straight to ground, else
  // one that touches ground, else every wire on the net.
  const live = new Set(sources.map((p) => pinKey(p.ref)));
  const grounds = new Set(
    net.pins.filter((p) => p.def.kind === "ground").map((p) => pinKey(p.ref)),
  );
  const onNet = ctx.design.wires.filter((w) => net.wireIds.includes(w.id));
  const ends = (w: (typeof onNet)[number]) => [pinKey(w.a), pinKey(w.b)];
  const direct = onNet.filter((w) => {
    const [a, b] = ends(w);
    return (live.has(a) && grounds.has(b)) || (live.has(b) && grounds.has(a));
  });
  const touching = onNet.filter((w) => ends(w).some((k) => grounds.has(k)));
  const wires = (
    direct.length ? direct : touching.length ? touching : onNet
  ).map((w) => w.id);
  return {
    id: warningId("power-wrong-place", [pinKey(src.ref), pinKey(ground.ref)]),
    rule: "power-wrong-place",
    severity: "problem",
    what: msgs(ctx).shortWhat(tiePinName(ctx, src), pinName(ctx, ground)),
    why: msgs(ctx).shortWhy,
    fix: msgs(ctx).shortFix,
    parts: partsOf([src, ground]),
    wires,
    estimate: false,
  };
}

const VICTIM_KINDS = new Set(["io", "input", "output", "reserved"]);

/**
 * An input its maker says may be wired straight to a supply to hold it high
 * (`tieHigh`), on a net whose every source stays within what the document
 * allows: no higher than its figure, and high enough to read as high.
 */
function tiedHigh(ctx: RuleContext, p: NetPin, sources: NetPin[]): boolean {
  const allow = p.def.kind === "input" ? p.def.tieHigh : undefined;
  if (!allow) return false;
  const low = resolveMinHigh(p.def, ctx.power.levels.get(pinKey(p.ref)));
  // A page that ties the pin to the part's own supply (`sameAs`) allows only that supply (R218).
  const same = allow.sameAs;
  const own = same ? ctx.nets.find((n) => n.pins.some((q) => q.ref.part === p.ref.part && q.ref.pin === same)) : undefined;
  if (same && !sources.every((s) => own?.pins.some((q) => pinKey(q.ref) === pinKey(s.ref)))) return false;
  return sources.every((s) => {
    const { nominal, top } = sourceVolts(s.def);
    if (!nominal || !top || top.value > allow.maxVolts.value) return false;
    return !low || nominal.value >= low.volts;
  });
}

function signalPin(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  const signals = net.pins.filter(
    (p) => VICTIM_KINDS.has(p.def.kind) && !tiedHigh(ctx, p, sources),
  );
  if (!signals.length) return undefined;
  const src = sources[0];
  const first = signals[0];
  // A reserved pin that a switch position connects (the RDK S100's SW6) is a
  // signal pin the switch leaves unconnected (B48).
  const off = (p: NetPin) =>
    p.def.kind === "reserved" ? switchedOff(ctx, p) : undefined;
  const isReserved = (p: NetPin) => p.def.kind === "reserved" && !off(p);
  // A part's input (a servo's Signal) sits next to the power pin the supply
  // was likely meant for, and a board's reserved pin (AREF) sits by the
  // board's own power pins. An io pin's purpose can't be guessed.
  const move =
    first.def.kind === "input" || isReserved(first)
      ? otherPowerPin(ctx, net, src, first)
      : undefined;
  const plural = signals.length > 1;
  const reserved = signals.every(isReserved);
  const switched = !plural && off(first);
  const m = msgs(ctx);
  // The setting's name in the maker's language.
  const switchedName =
    switched && textOf(ctx, first.ref.part).setting(switched.settingId).label;
  return {
    id: warningId(
      "power-wrong-place",
      [src, ...signals].map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: m.signalWhat(
      tiePinName(ctx, src),
      signals.map((p) => pinName(ctx, p)),
      reserved
        ? { reserved: true }
        : { reserved: false, switched: switchedName || undefined },
    ),
    why: m.signalWhy(reserved, plural, partNames(ctx, signals)),
    fix: move?.text ?? m.signalFix(pinLabel(ctx, first.def.label)),
    parts: partsOf([src, ...signals]),
    wires: [...net.wireIds],
    estimate: Boolean(move?.estimate),
  };
}

function tooHigh(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  const top = (p: NetPin) => sourceVolts(p.def).top?.value ?? -Infinity;
  const src = sources.reduce((a, b) => (top(b) > top(a) ? b : a));
  const { nominal, top: high } = sourceVolts(src.def);
  if (!high) return undefined;
  const victims = onePerTiedLine(
    ctx,
    net.pins.filter(
      (p) =>
        isPower(p) &&
        p !== src &&
        p.def.maxInVolts &&
        high.value > p.def.maxInVolts.value,
    ),
  );
  if (!victims.length) return undefined;
  const victim = victims[0];
  const limit = victim.def.maxInVolts!;
  const m = msgs(ctx);
  const fix = otherPowerPin(ctx, net, src, victim) ??
    buckFix(ctx, src, victim, victims) ?? {
      text: m.highFix(pinLabel(ctx, victim.def.label), victim.def.minInVolts, limit),
      estimate: est(victim.def.minInVolts, limit),
    };
  const figureEst = est(high, ...victims.map((v) => v.def.maxInVolts));
  const upTo = Boolean(nominal && nominal.value !== high.value);
  // A tied port line stands for its group (onePerTiedLine).
  const victimNames = victims.map((p) => tiePinName(ctx, p));
  return {
    id: warningId(
      "power-wrong-place",
      [src, ...victims].map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: m.highWhat(
      tiePinName(ctx, src),
      upTo,
      high,
      victimNames,
      victims.length > 1 ? undefined : limit,
    ),
    why: m.highWhy(figureEst, partNames(ctx, victims)),
    fix: fix.text,
    parts: partsOf([src, ...victims]),
    wires: [...net.wireIds],
    estimate: figureEst || fix.estimate,
  };
}

function tiedTogether(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  const nominal = (p: NetPin) => sourceVolts(p.def).nominal;
  const levels = new Set(sources.map((p) => nominal(p)?.value));
  if (levels.size < 2) return undefined;
  const sorted = [...sources].sort(
    (a, b) => (nominal(b)?.value ?? 0) - (nominal(a)?.value ?? 0),
  );
  const estimate = est(...sorted.map(nominal));
  const m = msgs(ctx);
  // The English copy, which decides what fits.
  const en: RuleContext = { ...ctx, lang: "en" };
  const enItems = sorted.map((p) => EN.tiedItem(pinName(en, p), nominal(p)!));
  const items = sorted.map((p) => m.tiedItem(pinName(ctx, p), nominal(p)!));
  // Up to three sources are named, as long as the copy stays within 160
  // characters; otherwise the highest one or two and a count of the others,
  // always two or more (backlog ruling R17, like A107's victims).
  const several = sorted.length > 2;
  const counts = [
    ...(items.length <= 3 ? [items.length] : []),
    ...[2, 1].filter((n) => items.length - n >= 2),
  ];
  const named = (all: string[], others: (n: number) => string, n: number) =>
    n === all.length ? all : [...all.slice(0, n), others(all.length - n)];
  const count =
    counts.find(
      (n) =>
        EN.tiedWhat(several, named(enItems, EN.tiedOthers, n)).length <=
        COPY_MAX,
    ) ?? counts[counts.length - 1];
  // Too long to name every part: the warning highlights them.
  const whyNamed =
    EN.tiedWhy(estimate, partNames(en, sorted)).length <= COPY_MAX;
  const fixNamed = EN.tiedFix(unhook(en, sorted)).length <= COPY_MAX;
  return {
    id: warningId(
      "power-wrong-place",
      sorted.map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: m.tiedWhat(several, named(items, m.tiedOthers, count)),
    why: m.tiedWhy(estimate, whyNamed ? partNames(ctx, sorted) : undefined),
    fix: fixNamed
      ? m.tiedFix(unhook(ctx, sorted))
      : m.tiedFixAll(sorted.some((p) => p.def.port)),
    parts: partsOf(sorted),
    wires: [...net.wireIds],
    estimate,
  };
}

/**
 * "take the wire off A's 5V or B's +": how to part these pins from the net.
 * A port's line is joined by a cable, so it is "the cable out of" the socket
 * at the cable's other end, where it is unplugged (C: "take the cable out").
 */
function unhook(ctx: RuleContext, pins: NetPin[]): Unhook[] {
  return pins.map((p) => {
    if (!p.def.port) return { cable: false, name: pinName(ctx, p) };
    const cable = ctx.design.cables.find((c) =>
      [c.a, c.b].some(
        (e) => e.part === p.ref.part && e.port === p.def.port!.id,
      ),
    );
    const far =
      cable &&
      (cable.a.part === p.ref.part && cable.a.port === p.def.port.id
        ? cable.b
        : cable.a);
    const type = far && ctx.design.parts.find((x) => x.id === far.part)?.type;
    const port =
      far && getPart(type ?? "")?.ports?.find((q) => q.id === far.port);
    // A line with no cable (a board's USB-C live from its setting) is named
    // as before.
    return far && port
      ? {
          cable: true,
          name: labelOn(ctx, far.part, textOf(ctx, far.part).port(port.id)),
        }
      : { cable: false, name: pinName(ctx, p) };
  });
}

/**
 * A27: a board's rail that it makes with its own regulator from a higher
 * input (the Uno's 5V from VIN), live because that input is fed, with another
 * part's supply on the same rail. Arduino's power guide allows power into the
 * 3V3 or 5V pins only "if no regulated power supply is connected through the
 * other power inputs (USB port, barrel jack connector or VIN pin)", because
 * "Suppose the voltage in the voltage regulator output pin becomes higher than
 * the input voltage of the voltage regulator. In that case, a large current
 * may flow into the voltage regulator from its output pin to its input pin.
 * That large current can permanently damage your board's voltage regulator."
 * (https://docs.arduino.cc/learn/electronics/power-pins, "3V3/5V Pin").
 * Only inputs a regulator steps down from count (minInVolts above the rail),
 * so a board whose 5V is its USB input passed through isn't flagged.
 *
 * A rail that takes power only because of a setting (the RDK X3 Module's 5V
 * with “U112 jumper fitted”) is the maker's documented way in, and only
 * without the other input: "When reverting to using 12VDC power, please
 * disconnect the jumper cap from U112" (the carrier's schematic, quoted in
 * rdk-x3-module.ts). Its warning gives that reason, not Arduino's.
 */
function backFeed(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  for (const rail of sources) {
    if (rail.def.kind !== "power-rail" || !rail.def.volts) continue;
    const other = sources.find((p) => p.ref.part !== rail.ref.part);
    if (!other) continue;
    const need = rail.def.volts.value;
    const input = pinsOfPart(ctx, rail.ref.part).find((pin) => {
      if (pin.kind !== "power-in" || !pin.minInVolts) return false;
      if (pin.minInVolts.value <= need) return false;
      const key = pinKey({ part: rail.ref.part, pin: pin.id });
      const n = ctx.nets.find((x) => x.pins.some((p) => pinKey(p.ref) === key));
      const fed = n && ctx.power.netVolts.get(n.id);
      return !!fed?.sources.some((p) => p.ref.part !== rail.ref.part);
    });
    if (!input) continue;
    const inRef = { part: rail.ref.part, pin: input.id };
    const inNet = ctx.nets.find((x) =>
      x.pins.some((p) => pinKey(p.ref) === pinKey(inRef)),
    )!;
    const board = partName(ctx, rail.ref.part);
    const setting = railSetting(ctx, rail);
    const m = msgs(ctx);
    return {
      id: warningId("power-wrong-place", [
        pinKey(rail.ref),
        pinKey(other.ref),
        pinKey(inRef),
      ]),
      rule: "power-wrong-place",
      severity: "problem",
      what: m.backWhat(
        pinName(ctx, rail),
        pinName(ctx, other),
        board,
        pinLabel(ctx, input.label),
      ),
      why: setting
        ? m.backWhySetting(
            board,
            pinLabel(ctx, rail.def.label),
            pinLabel(ctx, input.label),
            settingName(ctx, rail.ref.part, setting),
          )
        : m.backWhy(board, pinLabel(ctx, rail.def.label), pinLabel(ctx, input.label), need),
      fix: m.backFix(
        board,
        labelOn(ctx, rail.ref.part, input.label),
        pinName(ctx, other),
      ),
      parts: partsOf([rail, other]),
      wires: [...new Set([...net.wireIds, ...inNet.wireIds])],
      estimate: false,
    };
  }
  return undefined;
}

/**
 * A setting's name in the context's language, and whether it is a jumper to
 * take off: the part data's "U112 jumper fitted" is (any other label is a
 * setting to turn off).
 */
const settingName = (
  ctx: RuleContext,
  partId: string,
  s: SettingDef,
): SettingName => ({
  label: textOf(ctx, partId).setting(s.id).label,
  jumper: /^(.+) fitted$/.test(s.label),
});

/** The net holding one of a part's pins. */
const netOf = (ctx: RuleContext, part: string, pin: string) => {
  const key = pinKey({ part, pin });
  return ctx.nets.find((n) => n.pins.some((p) => pinKey(p.ref) === key));
};

/** The pin's net gets power from another part. */
const fedFromOutside = (ctx: RuleContext, part: string, pin: string) => {
  const net = netOf(ctx, part, pin);
  const fed = net && ctx.power.netVolts.get(net.id);
  return !!fed?.sources.some((p) => p.ref.part !== part);
};

/**
 * A setting its maker says must be off while the part runs from its own
 * supply (`offWithOwnSupply`: the RDK X3 Module's U112 jumper with its 12 V
 * adapter), with both on. A supply wired to the input that adapter feeds
 * (the module's DC+) counts the same. When a supply is also on a rail the
 * setting opens up, backFeed already says so with the maker's reason.
 */
function offWithOwnSupply(ctx: RuleContext, partId: string): Warning[] {
  const placed = ctx.design.parts.find((p) => p.id === partId);
  const def = placed && getPart(placed.type);
  const own = def?.settings?.find((s) => s.id === def.poweredBySetting);
  if (!placed || !def || !own) return [];
  const values = { ...defaultSettings(def), ...placed.settings };
  const pins = pinsOfPart(ctx, partId);
  let from: RunsFrom;
  let wires: string[];
  if (values[own.id] === true) {
    from = { own: settingName(ctx, partId, own).label };
    wires = [];
  } else {
    const input = pins.find(
      (p) =>
        p.kind === "power-in" &&
        p.powersPart &&
        fedFromOutside(ctx, partId, p.id),
    );
    if (!input) return [];
    if (
      pins.some(
        (p) => p.kind === "power-rail" && fedFromOutside(ctx, partId, p.id),
      )
    )
      return [];
    from = { pin: pinLabel(ctx, input.label), pinName: labelOn(ctx, partId, input.label) };
    wires = [...(netOf(ctx, partId, input.id)?.wireIds ?? [])];
  }
  const name = partName(ctx, partId);
  const m = msgs(ctx);
  return (def.settings ?? [])
    .filter(
      (s) =>
        s.type === "boolean" && s.offWithOwnSupply && values[s.id] === true,
    )
    .map((s) => {
      const setting = settingName(ctx, partId, s);
      return {
        id: warningId("power-wrong-place", [`${partId}:${s.id}`]),
        rule: "power-wrong-place",
        severity: "problem",
        what: m.ownWhat(name, setting, from),
        why: m.ownWhy(setting, from),
        fix: m.ownFix(setting, from),
        parts: [partId],
        wires,
        estimate: false,
      };
    });
}

/** A boolean setting, on, without which this pin is no rail. */
function railSetting(ctx: RuleContext, rail: NetPin): SettingDef | undefined {
  const placed = ctx.design.parts.find((p) => p.id === rail.ref.part);
  const def = placed && getPart(placed.type);
  if (!placed || !def) return undefined;
  const values = { ...defaultSettings(def), ...placed.settings };
  return def.settings?.find((s) => {
    if (s.type !== "boolean" || values[s.id] !== true) return false;
    const pin = resolvePins(def, { ...values, [s.id]: false }).find(
      (p) => p.id === rail.def.id,
    );
    return pin?.kind !== "power-rail";
  });
}

function tooLow(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  const nv = ctx.power.netVolts.get(net.id)!;
  // A live rail makes its own voltage, so only sinks can be under-fed.
  const victims = onePerTiedLine(
    ctx,
    net.pins.filter((p) => underFed(ctx, net, p)),
  );
  if (!victims.length) return undefined;
  // Always found: nv.volts is the nominal voltage (volts ?? maxVolts, as in
  // sourceVolts) of one of these same sources.
  const src = sources.find(
    (p) => sourceVolts(p.def).nominal?.value === nv.volts,
  )!;
  const need = Math.min(...victims.map((p) => p.def.minInVolts!.value));
  const needEst = victims.some(
    (p) => p.def.minInVolts!.value === need && p.def.minInVolts!.estimate,
  );
  // The supply must carry every under-fed load that moves to it.
  const draw = victims.reduce((sum, p) => sum + (p.def.drawMa?.value ?? 0), 0);
  // A supply that suits every load: an SG90 and a relay take 4.8–5.5 V, so
  // neither 6 V (over the relay) nor 4.5 V (under the SG90) is offered.
  const range = sharedRange(victims);
  const fix: Fix = range
    ? (designSupply(ctx, net, victims, range, draw) ??
      suppliesFix(ctx, src, range, draw))
    : { text: msgs(ctx).lowSplit, estimate: false };
  const figureEst = nv.estimate || needEst;
  // A tied port line stands for its group (onePerTiedLine).
  const victimNames = victims.map((p) => tiePinName(ctx, p));
  const m = msgs(ctx);
  return {
    id: warningId(
      "power-wrong-place",
      [src, ...victims].map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: m.lowWhat(
      tiePinName(ctx, src),
      { value: nv.volts, estimate: nv.estimate },
      victimNames,
      { value: need, estimate: needEst },
    ),
    why: m.lowWhy(partNames(ctx, victims)),
    fix: fix.text,
    parts: partsOf([src, ...victims]),
    wires: [...net.wireIds],
    estimate: figureEst || fix.estimate,
  };
}

/** The level shifter's LV side at a higher voltage than its HV side. */
function shifterSwapped(ctx: RuleContext, partId: string): Warning | undefined {
  const rails = swappedShifter(ctx, partId);
  if (!rails) return undefined;
  const { lv, hv } = rails;
  const at = (nv: NetVolts) => ({ value: nv.volts, estimate: nv.estimate });
  const m = msgs(ctx);
  // Always found: nv.volts is the nominal voltage (volts ?? maxVolts, as in
  // sourceVolts) of one of nv's own sources.
  const source = (nv: NetVolts) =>
    nv.sources.find((p) => sourceVolts(p.def).nominal?.value === nv.volts)!;
  const estimate = lv.volts.estimate || hv.volts.estimate;
  const name = partName(ctx, partId);
  return {
    id: warningId("power-wrong-place", [
      pinKey({ part: partId, pin: "lv" }),
      pinKey({ part: partId, pin: "hv" }),
    ]),
    rule: "power-wrong-place",
    severity: "problem",
    what: m.swapWhat(name, at(lv.volts), at(hv.volts)),
    why: m.swapWhy(name, at(hv.volts)),
    fix: m.swapFix(
      pinName(ctx, source(lv.volts)),
      pinName(ctx, source(hv.volts)),
    ),
    parts: [
      ...new Set([
        partId,
        source(lv.volts).ref.part,
        source(hv.volts).ref.part,
      ]),
    ],
    wires: ctx.design.wires
      .filter((w) =>
        [w.a, w.b].some(
          (e) => e.part === partId && (e.pin === "lv" || e.pin === "hv"),
        ),
      )
      .map((w) => w.id),
    estimate,
  };
}

export const powerWrongPlace: Rule = (ctx) => {
  const out: Warning[] = [];
  for (const placed of ctx.design.parts) {
    const w = shifterSwapped(ctx, placed.id);
    if (w) out.push(w);
    out.push(...offWithOwnSupply(ctx, placed.id));
    const ways = twoWays(ctx, placed.id);
    if (ways) out.push(ways);
  }
  for (const net of ctx.nets) {
    const w = firstNetProblem(ctx, net)?.warning;
    if (w) out.push(w);
  }
  return out;
};

/**
 * A board its maker says takes power one way at a time (`onePowerWay`, R217),
 * with two in use: USB and a supply on its 5V pin, or supplies on 5V and on
 * 3V3. A pin whose net already has a problem (USB's 5 V against a 6 V pack)
 * is left to that one.
 */
function twoWays(ctx: RuleContext, partId: string): Warning | undefined {
  const placed = ctx.design.parts.find((p) => p.id === partId);
  const def = placed && getPart(placed.type);
  if (!placed || !def?.onePowerWay) return undefined;
  const values = { ...defaultSettings(def), ...placed.settings };
  const usb = !!def.poweredBySetting && values[def.poweredBySetting] === true;
  const fed = def.onePowerWay.pins.flatMap((pin) => {
    const net = netOf(ctx, partId, pin);
    const from = net && ctx.power.netVolts.get(net.id)?.sources.find((s) => s.ref.part !== partId);
    const own = pinsOfPart(ctx, partId).find((p) => p.id === pin);
    return net && from && own ? [{ net, from, own }] : [];
  });
  if (fed.length + Number(usb) < 2 || fed.some((f) => netProblem(ctx, f.net))) return undefined;
  const m = msgs(ctx);
  const board = partName(ctx, partId);
  const last = fed[fed.length - 1];
  return {
    id: warningId("power-wrong-place", [`${partId}:one-way`, ...fed.map((f) => pinKey(f.from.ref))]),
    rule: "power-wrong-place",
    severity: "problem",
    what: m.waysWhat(board, usb, fed.map((f) => pinName(ctx, f.from))),
    why: m.waysWhy(!!def.onePowerWay.damage, def.onePowerWay.pins.map((id) => pinLabel(ctx, pinsOfPart(ctx, partId).find((p) => p.id === id)?.label ?? id))),
    fix: usb
      ? m.waysFixUsb(textOf(ctx, partId).setting(def.poweredBySetting!).label)
      : m.waysFix(pinName(ctx, last.from), labelOn(ctx, partId, pinLabel(ctx, last.own.label))),
    parts: [...new Set([partId, ...fed.map((f) => f.from.ref.part)])],
    wires: [...new Set(fed.flatMap((f) => f.net.wireIds))],
    estimate: false,
  };
}

/** The per-net branches, in the order they are tried: the first that applies is the net's warning. */
const NET_BRANCHES = [
  ["short", short],
  ["signalPin", signalPin],
  ["tooHigh", tooHigh],
  ["tiedTogether", tiedTogether],
  ["backFeed", backFeed],
  ["tooLow", tooLow],
] as const;

type NetBranch = (typeof NET_BRANCHES)[number][0];

function firstNetProblem(
  ctx: RuleContext,
  net: Net,
): { branch: NetBranch; warning: Warning } | undefined {
  const sources = ctx.power.netVolts.get(net.id)?.sources ?? [];
  if (!sources.length) return undefined;
  for (const [branch, test] of NET_BRANCHES) {
    const warning = test(ctx, net, sources);
    if (warning) return { branch, warning };
  }
  return undefined;
}

/**
 * The per-net branch power-wrong-place reports for this net ("short",
 * "signalPin", "tooHigh", "tiedTogether", "backFeed" or "tooLow"), or null.
 * Other rules use it to give way to that warning (one mistake, one warning).
 */
export function netProblem(ctx: RuleContext, net: Net): NetBranch | null {
  return firstNetProblem(ctx, net)?.branch ?? null;
}
