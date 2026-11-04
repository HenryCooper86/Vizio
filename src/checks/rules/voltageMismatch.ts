// Rule 2: a signal above what a pin that isn't 5 V tolerant can take: a 5 V
// signal into a 3.3 V pin, or a 3.3 V one into a 1.8 V pin (R8). A live supply
// on a signal net is power-wrong-place's (rule 3) to report, not this rule's
// (R20). Two board pins wired together have no known direction, so a 5 V board
// pin on another board's 3.3 V pin gets a "may" warning (I1).

import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  catalogName,
  joinList,
  partName,
  partsOf,
  pinName,
  swappedShifter,
  volts,
  warningId,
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

const levelText = (lv: number | undefined) =>
  lv === undefined ? "the lower supply" : `${volts(lv)} V`;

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
  if (groups.size > 1) return perLevelFix(src, groups);
  const lv = levelOf(victims[0]);
  const from = src.pin.def.label;
  const rails = `with HV on ${volts(src.volts)} V and LV on ${levelText(lv)}`;
  const shifter = `Put the ${catalogName(SHIFTER)} between them`;
  if (victims.length === 1)
    return `${shifter}: ${from} → HV1 and LV1 → ${victims[0].def.label}, ${rails}.`;
  const n = victims.length;
  const channels = shifterChannels();
  const hv = n === 2 ? "HV1 and HV2" : `HV1–HV${n}`;
  const lvs = joinList(victims.map((p, i) => `LV${i + 1} → ${p.def.label}`));
  const named = `${shifter}: ${from} → ${hv}, ${lvs}, ${rails}.`;
  return n <= channels && named.length <= 160
    ? named
    : `${shifter}, one channel per pin: ${from} → HV and the pin → LV, ${rails}.`;
}

/** One shifter per victim level, each pin named while it fits 160 characters. */
function perLevelFix(
  src: Source,
  groups: Map<number | undefined, NetPin[]>,
): string {
  const from = src.pin.def.label;
  const order = [...groups.keys()].sort(
    (a, b) => (b ?? -Infinity) - (a ?? -Infinity),
  );
  const head = `Put one ${catalogName(SHIFTER)} per level, each with HV on ${volts(src.volts)} V`;
  const named = `${head}: ${order
    .map(
      (lv) =>
        `LV on ${levelText(lv)} for ${joinList(groups.get(lv)!.map((p) => p.def.label))}`,
    )
    .join(", ")}; ${from} → HV, each pin → LV.`;
  const fits = order.every((lv) => groups.get(lv)!.length <= shifterChannels());
  return fits && named.length <= 160
    ? named
    : `${head} and LV on that level (${joinList(order.map(levelText), "or")}), one channel per pin: ${from} → HV and the pin → LV.`;
}

/** "Arduino Uno R3's", "Test parts'". */
const owner = (name: string) => `${name}${name.endsWith("s") ? "'" : "'s"}`;

/**
 * "ESP32 DevKitC's pins can't take 5 V, and RDK X3 Module's may not": the
 * boards whose limit is firm, then those whose limit is an estimate (B43).
 */
function boardsCant(firm: string[], est: string[], v: string): string {
  // Three or more boards are named in `what`; here they are "these boards".
  if (firm.length + est.length > 2) {
    if (!est.length) return `these boards' pins can't take ${v}`;
    if (!firm.length) return `these boards' pins may not take ${v}`;
    return `some of these boards' pins can't take ${v}, and the rest may not`;
  }
  const list = (names: string[]) => joinList(names.map(owner));
  if (!est.length) return `${list(firm)} pins can't take ${v}`;
  if (!firm.length) return `${list(est)} pins may not take ${v}`;
  return `${list(firm)} pins can't take ${v}, and ${list(est)} may not`;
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
    const v = `${src.estimate ? "about " : ""}${volts(src.volts)} V`;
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
    const to =
      victims.length < 3
        ? joinList(victims.map((p) => pinName(ctx, p)))
        : `pins on ${
            all.length <= 3
              ? joinList(all)
              : `${all.slice(0, 2).join(", ")} and ${all.length - 2} other boards`
          }`;
    const limitEstimate = victims.some((p) => limitOf(ctx, p).estimate);
    return {
      id: warningId(
        "voltage-mismatch",
        [src.pin, ...victims].map((p) => pinKey(p.ref)),
      ),
      rule: "voltage-mismatch",
      severity: "problem",
      // The boards are named already: more than one is "both boards".
      what: `If ${pinName(ctx, src.pin)} sends signals to ${to}, its ${v} level may damage ${all.length === 1 ? all[0] : all.length === 2 ? "both boards" : "these boards"}.`,
      why: `${victims.length > 1 ? "Any of these pins" : "Either pin"} may be set as an output in code, and ${boardsCant(boards(false), boards(true), v)}.`,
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

    const about = src.estimate ? "about " : "";
    const v = `${about}${volts(src.volts)} V`;
    const victim = victims[0];
    const victimNames = joinList(victims.map((p) => pinName(ctx, p)));

    // B43: firm and estimated victims in two clauses.
    const firm = victims.filter((p) => !limitOf(ctx, p).estimate);
    const est = victims.filter((p) => limitOf(ctx, p).estimate);
    const names = (ps: NetPin[]) => joinList(ps.map((p) => pinName(ctx, p)));
    const what =
      firm.length && est.length
        ? `${pinName(ctx, src.pin)} sends ${v} into ${names(firm)}, which can't take ${v}, and ${names(est)}, which may not.`
        : `${pinName(ctx, src.pin)} sends ${v} into ${victimNames}, which ${limitEstimate ? "may not" : "can't"} take ${v}.`;
    const fix = shifterFix(ctx, src, victims);

    out.push({
      id: warningId(
        "voltage-mismatch",
        [src.pin, ...victims].map((p) => pinKey(p.ref)),
      ),
      rule: "voltage-mismatch",
      severity: "problem",
      what,
      why: `Too much voltage ${src.estimate || !firm.length ? "may" : "can"} permanently damage ${victims.length > 1 ? "these pins" : victim.def.label}, or the whole ${joinList([...new Set(victims.map((p) => partName(ctx, p.ref.part)))])}.`,
      fix,
      parts: partsOf([src.pin, ...victims]),
      wires: [...net.wireIds],
      estimate,
    });
  }
  return out;
};
