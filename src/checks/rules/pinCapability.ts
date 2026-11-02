// Rule 8: a part's input on a board pin that lacks what the input needs: PWM
// for a servo, the board's fixed I²C pins, or any output at all (ESP32
// GPIO34–39 are input-only).

import type { Capability } from "../../parts/types";
import type { NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  freePins,
  joinList,
  partName,
  partsOf,
  pinName,
  pinsOfPart,
  warningId,
} from "./shared";

const CAP_NAME: Record<Capability, string> = {
  out: "output",
  pwm: "PWM",
  analog: "analog input",
  "i2c-sda": "I²C SDA",
  "i2c-scl": "I²C SCL",
  "uart-tx": "serial TX",
  "uart-rx": "serial RX",
};

const isI2c = (c: Capability) => c === "i2c-sda" || c === "i2c-scl";

/** "Move the wire to a PWM pin: D3, D5 or D6." */
function movePins(
  ctx: RuleContext,
  board: string,
  needed: Capability[],
  kind: string,
): string {
  const { labels, more } = freePins(ctx, board, needed);
  if (!labels.length)
    return `Move the wire to ${kind}. Every one on ${partName(ctx, board)} is in use, so free one up first.`;
  return `Move the wire to ${kind}${more ? ", such as" : ":"} ${joinList(labels, "or")}.`;
}

/** "Wire SDA → A4 and SCL → A5, the I²C pins on Arduino Uno R3." */
function i2cFix(ctx: RuleContext, input: NetPin, board: string): string {
  const boardPins = pinsOfPart(ctx, board);
  const devicePins = pinsOfPart(ctx, input.ref.part);
  const steps: string[] = [];
  for (const cap of ["i2c-sda", "i2c-scl"] as const) {
    const at = boardPins.find((p) => p.kind === "io" && p.caps?.includes(cap));
    const from =
      devicePins.find((p) => p.kind === "input" && p.needs?.includes(cap))
        ?.label ?? (cap === "i2c-sda" ? "SDA" : "SCL");
    if (at) steps.push(`${from} → ${at.label}`);
  }
  if (!steps.length)
    return `${partName(ctx, board)} has no fixed I²C pins, so use a board that does.`;
  return `Wire ${joinList(steps)}, the I²C pins on ${partName(ctx, board)}.`;
}

export const pinCapability: Rule = (ctx) => {
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    const inputs = net.pins.filter((p) => p.def.kind === "input");
    const ios = net.pins.filter((p) => p.def.kind === "io");
    for (const input of inputs) {
      for (const io of ios) {
        // Driving an input needs an output, plus whatever the input asks for.
        const needed: Capability[] = [
          "out",
          ...(input.def.needs ?? []).filter((c) => c !== "out"),
        ];
        const has = io.def.caps ?? [];
        const missing = needed.filter((c) => !has.includes(c));
        if (!missing.length) continue;

        const board = io.ref.part;
        const ioName = pinName(ctx, io);
        const inName = pinName(ctx, input);
        const part = partName(ctx, input.ref.part);
        const label = io.def.label;
        const special = missing.find((c) => c !== "out");
        const fix =
          special && isI2c(special)
            ? i2cFix(ctx, input, board)
            : movePins(
                ctx,
                board,
                needed,
                special
                  ? `a ${CAP_NAME[special]} pin`
                  : "a pin that can send signals",
              );

        let what: string;
        let why: string;
        if (missing.includes("out")) {
          what = `${ioName} is input-only, so it can't drive ${inName}.`;
          why = `${label} can read signals but never send them, so ${part} won't respond.`;
        } else if (isI2c(special!)) {
          what = `${inName} is on ${ioName}, which isn't an I²C pin.`;
          why = `I²C only works on the board's fixed SDA and SCL pins, so ${part} won't respond.`;
        } else if (special === "pwm") {
          what = `${inName} is on ${ioName}, which isn't a PWM pin.`;
          why = `${part} needs a pulse signal (PWM) on ${input.def.label}, and ${label} can't make one.`;
        } else {
          what = `${inName} is on ${ioName}, which has no ${CAP_NAME[special!]}.`;
          why = `${part} needs ${CAP_NAME[special!]} on ${input.def.label}, and ${label} can't provide it.`;
        }

        out.push({
          id: warningId("pin-capability", [pinKey(input.ref), pinKey(io.ref)]),
          rule: "pin-capability",
          severity: "problem",
          what,
          why,
          fix,
          parts: partsOf([input, io]),
          wires: [...net.wireIds],
          estimate: false,
        });
      }
    }
  }
  return out;
};
