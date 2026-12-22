// Rule 1: a DC motor terminal wired straight to a board pin or to a board's
// own supply pin (5V, 3.3V), or a driver's motor output wired to a signal pin,
// to ground, to a supply, or to the other output of its own channel.

import { pick } from "../../i18n/lang";
import { motorOnPinMessages } from "../../i18n/checks/motorOnPin";
import { DRIVER_CHANNELS } from "../../connect/channels";
import { getPart } from "../../parts/catalog";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  catalogName,
  partName,
  partsOf,
  pinLabel,
  pinName,
  pinsOfPart,
  warningId,
} from "./shared";

const DRIVER = "l298n";

const msgs = (ctx: RuleContext) => pick(motorOnPinMessages, ctx.lang);

const isBoard = (p: NetPin) => getPart(p.partType)?.category === "Boards";
const isBoardSupply = (p: NetPin) =>
  isBoard(p) && (p.def.kind === "power-rail" || p.def.kind === "power-out");

/** A motor terminal on board io pins: the original copy. */
function onIo(
  ctx: RuleContext,
  motors: NetPin[],
  board: NetPin[],
): Pick<Warning, "what" | "why" | "fix" | "estimate"> {
  const io = board[0];
  const motor = motors[0];
  // The motor's first terminal goes to IN1/OUT1, its second to IN2/OUT2.
  const terminals = pinsOfPart(ctx, motor.ref.part).filter(
    (p) => p.kind === "motor-in",
  );
  const ch = terminals.findIndex((p) => p.id === motor.def.id) === 1 ? 2 : 1;
  const limit = io.def.maxCurrentMa;
  const m = msgs(ctx);
  return {
    what: m.wiredStraight(
      motors.map((p) => pinName(ctx, p)),
      board.map((p) => pinName(ctx, p)),
    ),
    why: m.ioWhy(pinLabel(ctx, io.def.label), limit),
    fix: m.ioFix(catalogName(DRIVER), pinLabel(ctx, io.def.label), ch, pinLabel(ctx, motor.def.label)),
    estimate: Boolean(limit?.estimate),
  };
}

/**
 * A motor terminal on a board's 5V or 3.3V pin. When the board's pin is a
 * rail fed from outside (an LM2596 on the Uno's 5V), the board isn't what
 * supplies the motor: the warning names the supply on the rail (A106). The
 * board's pin is already in `what`, so the why doesn't repeat it (160-char
 * copy).
 */
function onSupply(
  ctx: RuleContext,
  net: Net,
  motors: NetPin[],
  supplies: NetPin[],
): Pick<Warning, "what" | "why" | "fix" | "estimate"> {
  const draw = motors.find((p) => p.def.drawMa)?.def.drawMa;
  const live = ctx.power.netVolts.get(net.id)?.sources ?? [];
  const isLive = (p: NetPin) =>
    live.some((s) => pinKey(s.ref) === pinKey(p.ref));
  const outside = supplies.some(isLive)
    ? undefined
    : live.find((s) => !isBoardSupply(s));
  const m = msgs(ctx);
  const why = outside
    ? m.supplyWhyFrom(pinName(ctx, outside), draw)
    : m.supplyWhy(draw);
  return {
    what: m.wiredStraight(
      motors.map((p) => pinName(ctx, p)),
      supplies.map((p) => pinName(ctx, p)),
    ),
    why,
    fix: m.supplyFix(catalogName(DRIVER).replace(/ motor driver$/, "")),
    estimate: Boolean(draw?.estimate),
  };
}

/** The driver input that controls a motor output: OUT1 → IN1, A01 → AIN1 (raw labels: compared, not shown). */
function inputFor(ctx: RuleContext, out: NetPin): string | undefined {
  const label = out.def.label
    .replace(/^OUT(\d)$/, "IN$1")
    .replace(/^([AB])0(\d)$/, "$1IN$2");
  return pinsOfPart(ctx, out.ref.part).find(
    (p) => p.kind === "input" && p.label === label,
  )?.label;
}

/** A driver's motor output on a signal pin. */
function outputOnSignal(
  ctx: RuleContext,
  out: NetPin,
  signals: NetPin[],
): Pick<Warning, "what" | "why" | "fix" | "estimate"> {
  const sig = signals[0];
  const input = inputFor(ctx, out);
  const m = msgs(ctx);
  const fix =
    sig.def.kind === "io" && input
      ? m.outputFixInput(pinLabel(ctx, sig.def.label), pinLabel(ctx, input), pinLabel(ctx, out.def.label))
      : m.outputFix(pinLabel(ctx, out.def.label), pinName(ctx, sig));
  return {
    what: m.outputWhat(
      pinName(ctx, out),
      signals.map((p) => pinName(ctx, p)),
    ),
    why: m.outputWhy(pinLabel(ctx, out.def.label), pinLabel(ctx, sig.def.label), partName(ctx, sig.ref.part)),
    fix,
    estimate: false,
  };
}

/**
 * A driver's output joined to what it must never meet: ground, a live supply,
 * or the other output of its channel. Two channels' outputs joined are left
 * alone: that is how a driver is paralleled (R212's rule counts its motors).
 */
function outputShort(ctx: RuleContext, net: Net, outputs: NetPin[]): NetPin[] | null {
  const grounds = net.pins.filter((p) => p.def.kind === "ground");
  const supplies = ctx.power.netVolts.get(net.id)?.sources ?? [];
  if (grounds.length && supplies.length) return null; // a supply on ground is the mistake, and rule 3's
  if (grounds.length) return [outputs[0], grounds[0]];
  if (supplies.length) return [outputs[0], supplies[0]];
  for (const a of outputs) {
    const pair = DRIVER_CHANNELS[a.partType]?.channels.find((ch) => ch[0] === a.def.id);
    const b = pair && outputs.find((p) => p.ref.part === a.ref.part && p.def.id === pair[1]);
    if (b) return [a, b];
  }
  return null;
}

export const motorOnPin: Rule = (ctx) => {
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    const motors = net.pins.filter((p) => p.def.kind === "motor-in");
    const io = net.pins.filter((p) => p.def.kind === "io");
    const supplies = net.pins.filter(isBoardSupply);
    const outputs = net.pins.filter((p) => p.def.kind === "motor-out");
    const signals = net.pins.filter(
      (p) => p.def.kind === "io" || p.def.kind === "input",
    );

    let text: Pick<Warning, "what" | "why" | "fix" | "estimate">;
    let pins: NetPin[];
    if (motors.length && io.length) {
      text = onIo(ctx, motors, io);
      pins = [...motors, ...io];
    } else if (motors.length && supplies.length) {
      text = onSupply(ctx, net, motors, supplies);
      pins = [...motors, ...supplies];
    } else if (outputs.length && signals.length) {
      text = outputOnSignal(ctx, outputs[0], signals);
      pins = [outputs[0], ...signals];
    } else {
      const short = outputs.length ? outputShort(ctx, net, outputs) : null;
      if (!short) continue;
      const m = msgs(ctx);
      const [a, b] = short;
      pins = short;
      text = {
        what: m.shortWhat(pinName(ctx, a), pinName(ctx, b)),
        why: m.shortWhy(pinLabel(ctx, a.def.label), partName(ctx, a.ref.part)),
        fix: m.shortFix(pinLabel(ctx, a.def.label)),
        estimate: false,
      };
    }

    out.push({
      id: warningId(
        "motor-on-pin",
        pins.map((p) => pinKey(p.ref)),
      ),
      rule: "motor-on-pin",
      severity: "problem",
      ...text,
      parts: partsOf(pins),
      wires: [...net.wireIds],
    });
  }
  return out;
};

/** Nets this rule reports, so supply rules can step aside (one warning). */
export function motorOnSupply(pins: NetPin[]): boolean {
  return (
    pins.some((p) => p.def.kind === "motor-in") && pins.some(isBoardSupply)
  );
}
