// Rule 1: a DC motor terminal wired straight to a board pin.

import { pinKey } from "../nets";
import type { Rule, Warning } from "../types";
import {
  catalogName,
  joinList,
  partsOf,
  pinName,
  pinsOfPart,
  warningId,
} from "./shared";

const DRIVER = "l298n";

export const motorOnPin: Rule = (ctx) => {
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    const motors = net.pins.filter((p) => p.def.kind === "motor-in");
    const board = net.pins.filter((p) => p.def.kind === "io");
    if (!motors.length || !board.length) continue;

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

    out.push({
      id: warningId(
        "motor-on-pin",
        [...motors, ...board].map((p) => pinKey(p.ref)),
      ),
      rule: "motor-on-pin",
      severity: "problem",
      what: `${joinList(motors.map((p) => pinName(ctx, p)))} ${motors.length > 1 ? "are" : "is"} wired straight to ${joinList(board.map((p) => pinName(ctx, p)))}.`,
      why,
      fix: `Put an ${catalogName(DRIVER)} between them: wire ${io.def.label} → IN${ch} and OUT${ch} → ${motor.def.label}, and power the driver from a battery.`,
      parts: partsOf([...motors, ...board]),
      wires: [...net.wireIds],
      estimate: Boolean(limit?.estimate),
    });
  }
  return out;
};
