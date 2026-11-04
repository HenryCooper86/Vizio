// Rule 1: a DC motor terminal wired straight to a board pin or to a board's
// own supply pin (5V, 3.3V), or a driver's motor output wired to a signal pin.

import { getPart } from "../../parts/catalog";
import type { Net, NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  about,
  catalogName,
  joinList,
  ma,
  partName,
  partsOf,
  pinName,
  pinsOfPart,
  warningId,
} from "./shared";

const DRIVER = "l298n";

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
  const why = limit
    ? `${io.def.label} can supply ${limit.estimate ? "about " : "only "}${limit.value} mA, far too little for a motor, and the board may be damaged.`
    : "A board pin can't supply enough current for a motor, and the board may be damaged.";
  return {
    what: `${joinList(motors.map((p) => pinName(ctx, p)))} ${motors.length > 1 ? "are" : "is"} wired straight to ${joinList(board.map((p) => pinName(ctx, p)))}.`,
    why,
    fix: `Put an ${catalogName(DRIVER)} between them: wire ${io.def.label} → IN${ch} and OUT${ch} → ${motor.def.label}, and power the driver from a battery.`,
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
  const why = outside
    ? `A motor can draw ${draw ? `up to ${about(Boolean(draw.estimate))}${ma(draw.value)} mA` : "a lot of current"} when it stalls, all from ${pinName(ctx, outside)}, and its noise can reset the board.`
    : draw
      ? `A motor can draw up to ${about(Boolean(draw.estimate))}${ma(draw.value)} mA when it stalls — far more than the board can supply — and its electrical noise can reset the board.`
      : "A motor can draw far more current than the board can supply, and its electrical noise can reset the board.";
  return {
    what: `${joinList(motors.map((p) => pinName(ctx, p)))} ${motors.length > 1 ? "are" : "is"} wired straight to ${joinList(supplies.map((p) => pinName(ctx, p)))}.`,
    why,
    fix: `Drive it through a motor driver (${catalogName(DRIVER).replace(/ motor driver$/, "")}) powered from a battery.`,
    estimate: Boolean(draw?.estimate),
  };
}

/** The driver input that controls a motor output: OUT1 → IN1, A01 → AIN1. */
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
  const fix =
    sig.def.kind === "io" && input
      ? `Wire ${sig.def.label} → ${input} to control the motor, and ${out.def.label} only to a motor terminal.`
      : `Wire ${out.def.label} only to a motor terminal, and drive ${pinName(ctx, sig)} from a board pin.`;
  return {
    what: `${pinName(ctx, out)}, a motor output, is wired to ${joinList(signals.map((p) => pinName(ctx, p)))}.`,
    why: `${out.def.label} carries motor power from the driver's supply, which may damage ${sig.def.label} or the whole ${partName(ctx, sig.ref.part)}.`,
    fix,
    estimate: false,
  };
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
    } else continue;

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
