// Rule 3: power into the wrong place. On each net with a live source, the
// first of these that applies (one mistake, one warning):
//   0. a supply wired straight to ground: a short;
//   1. a supply on a signal pin (io/input/output) or a pin the board uses
//      itself (reserved);
//   2. a supply above a power pin's maxInVolts;
//   3. two live sources of different voltage tied together;
//   4. a board's rail that its regulator makes from VIN or its jack, with a
//      second supply on it at the same voltage (A27);
//   5. a supply below a power pin's minInVolts ("may be too low", R16).
// Separately, once per level shifter: its LV rail above its HV rail (I6).

import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Figure, PinDef } from "../../parts/types";
import type { Net, NetPin, NetVolts } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  about,
  batteriesFor,
  fits,
  joinList,
  labelOn,
  partName,
  partsOf,
  pinName,
  pinsOfPart,
  placedSupplies,
  range,
  sourceVolts,
  swappedShifter,
  switchedOff,
  tieGroup,
  tiePinName,
  volts,
  warningId,
} from "./shared";

const BUCK = "lm2596";
const BUCK_SETTING = "outVolts";

const isPower = (p: NetPin) =>
  p.def.kind === "power-in" || p.def.kind === "power-rail";
const est = (...f: (Figure | undefined)[]) => f.some((x) => x?.estimate);
/** The longest a field of catalog copy may be (users' names aside, A31). */
const COPY_MAX = 160;

const partNames = (ctx: RuleContext, pins: NetPin[]) =>
  joinList(partsOf(pins).map((id) => partName(ctx, id)));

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
    text: `Move this wire from ${victim.def.label} to ${alt.label}, which takes ${range(alt.minInVolts, alt.maxInVolts)}.`,
    estimate: est(alt.minInVolts, alt.maxInVolts),
  };
}

/** The LM2596 set to a voltage the victim takes, if the source can feed it. */
function buckFix(src: NetPin, victim: NetPin): Fix | undefined {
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
  return {
    text: `Put the ${def.name} between them, set to ${volts(target)} V: ${src.def.label} → ${inPlus.label} and ${outPlus.label} → ${victim.def.label}.`,
    estimate: false,
  };
}

/**
 * A supply elsewhere in the design that suits the victim: a live source on
 * another net, or an unwired supply pin on a part that is powered by USB or
 * is a battery (so the pin is sure to be live), but not on a part waiting
 * for a cable in a required port (B56, `placedSupplies`). Never a port's
 * line: those take a cable, not a wire.
 */
function designSupply(
  ctx: RuleContext,
  net: Net,
  victim: NetPin,
): Fix | undefined {
  const candidates: { part: string; def: PinDef }[] = [];
  for (const [id, nv] of ctx.power.netVolts)
    if (id !== net.id)
      for (const s of nv.sources)
        if (!s.def.port) candidates.push({ part: s.ref.part, def: s.def });
  candidates.push(...placedSupplies(ctx));
  const need = victim.def.drawMa?.value ?? 0;
  for (const c of candidates) {
    if (c.part === victim.ref.part) continue;
    if (!fits(c.def, victim.def.minInVolts, victim.def.maxInVolts)) continue;
    if ((c.def.maxCurrentMa?.value ?? 0) < need) continue;
    const v = sourceVolts(c.def).nominal!;
    return {
      text: `Move this wire to ${labelOn(ctx, c.part, c.def.label)}, which gives ${about(Boolean(v.estimate))}${volts(v.value)} V.`,
      estimate: Boolean(v.estimate),
    };
  }
  return undefined;
}

function suppliesFix(src: NetPin, victim: NetPin): Fix {
  const { minInVolts: min, maxInVolts: max, drawMa } = victim.def;
  const names = batteriesFor(min, max, drawMa?.value ?? 0, src.partType);
  if (names.length)
    return { text: `Use ${joinList(names, "or")} instead.`, estimate: false };
  return {
    text: `Use a supply of ${range(min, max)} instead.`,
    estimate: est(min, max),
  };
}

/** A live supply on a net with a ground pin: a short circuit. */
function short(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  // Battery packs in series (one pack's + on another pack's −) aren't a short.
  const isBattery = (p: NetPin) => !!getPart(p.partType)?.alwaysPowered;
  const sourceParts = new Set(sources.map((p) => p.ref.part));
  const inSeries = (p: NetPin) =>
    isBattery(p) && !sourceParts.has(p.ref.part) && sources.every(isBattery);
  const ground = net.pins.find((p) => p.def.kind === "ground" && !inSeries(p));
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
    what: `${tiePinName(ctx, src)} is wired straight to ground (${pinName(ctx, ground)}).`,
    why: "This is a short circuit: the battery or regulator can overheat, and LiPo packs can catch fire.",
    fix: "Remove this wire: power should reach ground only through a part's VCC → GND.",
    parts: partsOf([src, ground]),
    wires,
    estimate: false,
  };
}

const VICTIM_KINDS = new Set(["io", "input", "output", "reserved"]);

function signalPin(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  const signals = net.pins.filter((p) => VICTIM_KINDS.has(p.def.kind));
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
  const kindText = reserved
    ? plural
      ? "which are pins the board uses itself"
      : "a pin the board uses itself"
    : plural
      ? "which are signal pins"
      : switched
        ? `a signal pin that “${switched.setting}” leaves unconnected`
        : "a signal pin";
  return {
    id: warningId(
      "power-wrong-place",
      [src, ...signals].map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: `${tiePinName(ctx, src)} is a power supply wired to ${joinList(signals.map((p) => pinName(ctx, p)))}, ${kindText}.`,
    why: `${reserved ? (plural ? "These pins aren't" : "This pin isn't") : "Signal pins aren't"} made to carry power, and a supply here can damage ${partNames(ctx, signals)}.`,
    fix:
      move?.text ??
      `Take this wire off ${first.def.label}, since a supply only goes to power pins, never to signal pins.`,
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
  const fix = otherPowerPin(ctx, net, src, victim) ??
    buckFix(src, victim) ?? {
      text: `Power ${victim.def.label} from a supply of ${range(victim.def.minInVolts, limit)} instead.`,
      estimate: est(victim.def.minInVolts, limit),
    };
  const figureEst = est(high, ...victims.map((v) => v.def.maxInVolts));
  const upTo = nominal && nominal.value !== high.value ? "up to " : "";
  // A tied port line stands for its group (onePerTiedLine).
  const victimNames = joinList(victims.map((p) => tiePinName(ctx, p)));
  const limitText =
    victims.length > 1
      ? "which can't take that much"
      : `which takes at most ${about(Boolean(limit.estimate))}${volts(limit.value)} V`;
  return {
    id: warningId(
      "power-wrong-place",
      [src, ...victims].map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: `${tiePinName(ctx, src)} (${upTo}${about(Boolean(high.estimate))}${volts(high.value)} V) is wired to ${victimNames}, ${limitText}.`,
    why: `Too much voltage ${figureEst ? "may" : "can"} permanently damage ${partNames(ctx, victims)}.`,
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
  const items = sorted.map((p) => {
    const v = nominal(p)!;
    return `${pinName(ctx, p)} at ${about(Boolean(v.estimate))}${volts(v.value)} V`;
  });
  // Up to three sources are named, as long as the copy stays within 160
  // characters; otherwise the highest one or two and a count of the others,
  // always two or more (backlog ruling R17, like A107's victims).
  const lead = `${sorted.length > 2 ? "Several" : "Two"} power sources are tied together: `;
  const counts = [
    ...(items.length <= 3 ? [items.length] : []),
    ...[2, 1].filter((n) => items.length - n >= 2),
  ];
  const lists = counts.map((n) =>
    n === items.length
      ? joinList(items)
      : joinList([...items.slice(0, n), `${items.length - n} others`]),
  );
  const list =
    lists.find((l) => `${lead}${l}.`.length <= COPY_MAX) ??
    lists[lists.length - 1];
  const why = `The higher one pushes current back into the lower one, which ${estimate ? "may" : "can"} damage `;
  const damaged = partNames(ctx, sorted);
  const fix = `Power these parts from one source only: ${unhook(ctx, sorted)}.`;
  return {
    id: warningId(
      "power-wrong-place",
      sorted.map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: `${lead}${list}.`,
    // Too long to name every part: the warning highlights them.
    why:
      `${why}${damaged}.`.length <= COPY_MAX
        ? `${why}${damaged}.`
        : `${why}these parts.`,
    fix:
      fix.length <= COPY_MAX
        ? fix
        : `Power these parts from one source only: take the ${sorted.some((p) => p.def.port) ? "wires or cables" : "wires"} off all of these sources but one.`,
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
function unhook(ctx: RuleContext, pins: NetPin[]): string {
  const items = pins.map((p) => {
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
      ? { cable: true, name: labelOn(ctx, far.part, port.label) }
      : { cable: false, name: pinName(ctx, p) };
  });
  const verb = (cable: boolean) =>
    cable ? "the cable out of" : "the wire off";
  if (items.every((x) => x.cable === items[0].cable))
    return `take ${verb(items[0].cable)} ${joinList(
      items.map((x) => x.name),
      "or",
    )}`;
  return `take ${joinList(
    items.map((x) => `${verb(x.cable)} ${x.name}`),
    "or",
  )}`;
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
    const jumper = setting && jumperOf(setting);
    return {
      id: warningId("power-wrong-place", [
        pinKey(rail.ref),
        pinKey(other.ref),
        pinKey(inRef),
      ]),
      rule: "power-wrong-place",
      severity: "problem",
      what: `${pinName(ctx, rail)} gets power from ${pinName(ctx, other)}, while ${board} also runs from ${input.label}.`,
      why: jumper
        ? `${board} already makes ${rail.def.label} from ${input.label}, and its maker says ${jumper.offStep} while ${input.label} is in use.`
        : `${board} already makes ${rail.def.label} from ${input.label}; if ${input.label} drops below ${volts(need)} V, the second supply pushes current back into its regulator and can damage it.`,
      fix: `Power ${board} one way only: take the wire off ${labelOn(ctx, rail.ref.part, input.label)} or ${pinName(ctx, other)}.`,
      parts: partsOf([rail, other]),
      wires: [...new Set([...net.wireIds, ...inNet.wireIds])],
      estimate: false,
    };
  }
  return undefined;
}

/**
 * A jumper setting's wording: "U112 jumper fitted" is "the U112 jumper", to
 * take off; any other label is a setting to turn off.
 */
function jumperOf(label: string): { has: string; offStep: string } {
  const m = /^(.+) fitted$/.exec(label);
  return m
    ? { has: `has its ${label}`, offStep: `to take the ${m[1]} off` }
    : { has: `has “${label}” on`, offStep: `to turn off “${label}”` };
}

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
  let from: { runs: string; inUse: string; undo: string; wires: string[] };
  if (values[own.id] === true) {
    from = {
      runs: "its own supply",
      inUse: `“${own.label}”`,
      undo: `turn off “${own.label}”`,
      wires: [],
    };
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
    from = {
      runs: input.label,
      inUse: input.label,
      undo: `take the wire off ${labelOn(ctx, partId, input.label)}`,
      wires: [...(netOf(ctx, partId, input.id)?.wireIds ?? [])],
    };
  }
  const name = partName(ctx, partId);
  return (def.settings ?? [])
    .filter(
      (s) =>
        s.type === "boolean" && s.offWithOwnSupply && values[s.id] === true,
    )
    .map((s) => {
      const j = jumperOf(s.label);
      const take = /^to take /.test(j.offStep)
        ? `Take ${j.offStep.slice("to take ".length)} and turn off “${s.label}” in its settings`
        : `Turn off “${s.label}” in its settings`;
      return {
        id: warningId("power-wrong-place", [`${partId}:${s.id}`]),
        rule: "power-wrong-place",
        severity: "problem",
        what: `${name} ${j.has} while it runs from ${from.runs}.`,
        why: `Its maker says ${j.offStep} while ${from.inUse} is in use.`,
        fix: `${take}, or ${from.undo}.`,
        parts: [partId],
        wires: from.wires,
        estimate: false,
      };
    });
}

/** The label of a boolean setting, on, without which this pin is no rail. */
function railSetting(ctx: RuleContext, rail: NetPin): string | undefined {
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
  })?.label;
}

function tooLow(
  ctx: RuleContext,
  net: Net,
  sources: NetPin[],
): Warning | undefined {
  const nv = ctx.power.netVolts.get(net.id)!;
  const live = new Set(sources.map((p) => pinKey(p.ref)));
  // A live rail makes its own voltage, so only sinks can be under-fed.
  const victims = onePerTiedLine(
    ctx,
    net.pins.filter(
      (p) =>
        isPower(p) &&
        !live.has(pinKey(p.ref)) &&
        p.def.minInVolts &&
        nv.volts < p.def.minInVolts.value,
    ),
  );
  if (!victims.length) return undefined;
  // Always found: nv.volts is the nominal voltage (volts ?? maxVolts, as in
  // sourceVolts) of one of these same sources.
  const src = sources.find(
    (p) => sourceVolts(p.def).nominal?.value === nv.volts,
  )!;
  const victim = victims[0];
  const need = Math.min(...victims.map((p) => p.def.minInVolts!.value));
  const needEst = victims.some(
    (p) => p.def.minInVolts!.value === need && p.def.minInVolts!.estimate,
  );
  const fix = designSupply(ctx, net, victim) ?? suppliesFix(src, victim);
  const figureEst = nv.estimate || needEst;
  // A tied port line stands for its group (onePerTiedLine).
  const victimNames = joinList(victims.map((p) => tiePinName(ctx, p)));
  return {
    id: warningId(
      "power-wrong-place",
      [src, ...victims].map((p) => pinKey(p.ref)),
    ),
    rule: "power-wrong-place",
    severity: "problem",
    what: `${tiePinName(ctx, src)} gives ${about(nv.estimate)}${volts(nv.volts)} V, which may be too low for ${victimNames}: ${victims.length > 1 ? "they need" : "it needs"} at least ${about(needEst)}${volts(need)} V.`,
    why: `With too little voltage, ${partNames(ctx, victims)} may not start, or may reset at random.`,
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
  const at = (nv: NetVolts) => `${about(nv.estimate)}${volts(nv.volts)} V`;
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
    what: `${labelOn(ctx, partId, "LV")} side is at ${at(lv.volts)} and its HV side at ${at(hv.volts)} — they're swapped.`,
    why: `${name} only works with the higher voltage on HV, so parts on its ${at(hv.volts)} side may get too much voltage on their signals.`,
    fix: `Connect the higher voltage (${pinName(ctx, source(lv.volts))}) to HV and the lower (${pinName(ctx, source(hv.volts))}) to LV.`,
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
  }
  for (const net of ctx.nets) {
    const sources = ctx.power.netVolts.get(net.id)?.sources ?? [];
    if (!sources.length) continue;
    const w =
      short(ctx, net, sources) ??
      signalPin(ctx, net, sources) ??
      tooHigh(ctx, net, sources) ??
      tiedTogether(ctx, net, sources) ??
      backFeed(ctx, net, sources) ??
      tooLow(ctx, net, sources);
    if (w) out.push(w);
  }
  return out;
};
