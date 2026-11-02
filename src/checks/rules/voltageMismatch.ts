// Rule 2: a 5 V signal (or supply) into a pin that isn't 5 V tolerant.

import type { Figure } from "../../parts/types";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  catalogName,
  joinList,
  partName,
  partsOf,
  pinName,
  volts,
  warningId,
} from "./shared";

// The top of the 3.3 V logic range: "VIH High-level input voltage … max
// VDD + 0.3" = 3.6 V (ESP32 datasheet, Table 5-3,
// https://documentation.espressif.com/esp32_datasheet_en.pdf). A level above
// it is a 5 V-class level for this rule.
const HIGH = 3.6;
const SHIFTER = "level-shifter-bss138";

type Source = {
  pin: NetPin;
  volts: number;
  estimate: boolean;
  supply: boolean;
};

/** The level a signal pin drives, and whether that figure is an estimate. */
function signalLevel(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  np: NetPin,
): Source | undefined {
  const v = ctx.power.levels.get(pinKey(np.ref));
  if (v === undefined || v <= HIGH || !np.def.logic) return undefined;
  let estimate = false;
  if ("value" in np.def.logic) {
    estimate = Boolean(np.def.logic.estimate);
  } else {
    const net = netOfPin.get(
      pinKey({ part: np.ref.part, pin: np.def.logic.followsPin }),
    );
    estimate = Boolean(net && ctx.power.netVolts.get(net.id)?.estimate);
  }
  return { pin: np, volts: v, estimate, supply: false };
}

function sourcesOf(
  ctx: RuleContext,
  netOfPin: Map<string, Net>,
  net: Net,
): Source[] {
  const out: Source[] = [];
  // An io pin's direction is unknown, but one wired to a part's input must be
  // driving it (rule 8 needs it to be an output), so its level counts then.
  const drivesInput = net.pins.some((p) => p.def.kind === "input");
  for (const np of net.pins) {
    const k = np.def.kind;
    if (k === "output" || k === "shifted" || (k === "io" && drivesInput)) {
      const s = signalLevel(ctx, netOfPin, np);
      if (s) out.push(s);
    }
  }
  // A live supply on a signal net.
  for (const np of ctx.power.netVolts.get(net.id)?.sources ?? []) {
    const f: Figure | undefined = np.def.volts ?? np.def.maxVolts;
    if (f && f.value > HIGH)
      out.push({
        pin: np,
        volts: f.value,
        estimate: Boolean(f.estimate),
        supply: true,
      });
  }
  return out;
}

export const voltageMismatch: Rule = (ctx) => {
  const netOfPin = new Map<string, Net>();
  for (const n of ctx.nets)
    for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);

  const out: Warning[] = [];
  for (const net of ctx.nets) {
    // A pin that runs at a 5 V-class level itself (a TB6612 input with VCC on
    // 5 V) takes that level fine, even though it isn't marked 5 V tolerant.
    const victims = net.pins.filter((p) => {
      if (p.def.kind !== "io" && p.def.kind !== "input") return false;
      if (p.def.tolerant5V !== false) return false;
      const own = ctx.power.levels.get(pinKey(p.ref));
      return own === undefined || own <= HIGH;
    });
    if (!victims.length) continue;
    const sources = sourcesOf(ctx, netOfPin, net);
    if (!sources.length) continue;
    // Highest first; on a tie, a signal before a supply.
    const src = sources.reduce((best, s) => (s.volts > best.volts ? s : best));

    const about = src.estimate ? "about " : "";
    const v = `${about}${volts(src.volts)} V`;
    const victim = victims[0];
    const victimNames = joinList(victims.map((p) => pinName(ctx, p)));
    const lv = ctx.power.levels.get(pinKey(victim.ref));
    const shifter = catalogName(SHIFTER);

    const what = src.supply
      ? `${pinName(ctx, src.pin)} supply pin is wired to ${victimNames}, which can't take ${v}.`
      : `${pinName(ctx, src.pin)} sends ${v} into ${victimNames}, which can't take ${v}.`;
    const fix = src.supply
      ? `Take this wire off ${victim.def.label}, since supply pins don't go to signal pins. For a ${volts(src.volts)} V signal, use the ${shifter}.`
      : `Put the ${shifter} between them: ${src.pin.def.label} → HV1 and LV1 → ${victim.def.label}, with HV on ${volts(src.volts)} V and LV on ${lv === undefined ? "the lower supply" : `${volts(lv)} V`}.`;

    out.push({
      id: warningId(
        "voltage-mismatch",
        [src.pin, ...victims].map((p) => pinKey(p.ref)),
      ),
      rule: "voltage-mismatch",
      severity: "problem",
      what,
      why: `Too much voltage ${src.estimate ? "may" : "can"} permanently damage ${victims.length > 1 ? "these pins" : victim.def.label}, or the whole ${joinList([...new Set(victims.map((p) => partName(ctx, p.ref.part)))])}.`,
      fix,
      parts: partsOf([src.pin, ...victims]),
      wires: [...net.wireIds],
      estimate: src.estimate,
    });
  }
  return out;
};
