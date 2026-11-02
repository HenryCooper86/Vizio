// Rule 8: a part's input on a board pin that lacks what the input needs: PWM
// for a servo, the board's fixed I²C pins, or any output at all (ESP32
// GPIO34–39 are input-only). Also an L298N enable pin driven while its jumper
// still ties it to 5V (I3).

import { getPart } from "../../parts/catalog";
import { defaultSettings } from "../../parts/types";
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

// The L298N's ENA/ENB jumpers tie the enable pins to the module's 5 V logic
// supply, so a board pin driving one fights the jumper (see the part's
// "ENA/ENB jumpers fitted" setting).
const L298N = "l298n";
const ENABLES = new Set(["ena", "enb"]);
const JUMPERS = "enJumpers";

function jumperFitted(ctx: RuleContext, input: NetPin): boolean {
  if (input.partType !== L298N || !ENABLES.has(input.def.id)) return false;
  const placed = ctx.design.parts.find((p) => p.id === input.ref.part);
  const def = getPart(L298N);
  if (!placed || !def) return false;
  return { ...defaultSettings(def), ...placed.settings }[JUMPERS] === true;
}

function enableJumper(
  ctx: RuleContext,
  input: NetPin,
  driver: NetPin,
  wires: string[],
): Warning {
  const en = input.def.label;
  const setting = getPart(L298N)?.settings?.find((s) => s.id === JUMPERS);
  return {
    id: warningId("pin-capability", [pinKey(input.ref), pinKey(driver.ref)]),
    rule: "pin-capability",
    severity: "problem",
    what: `${pinName(ctx, input)} is wired to ${pinName(ctx, driver)}, but the ${en} jumper is still fitted.`,
    why: `The jumper ties ${en} to 5V, so ${driver.def.label} fights it when it goes LOW.`,
    fix: `Remove the ${en} jumper (turn off “${setting?.label ?? "ENA/ENB jumpers fitted"}” in the part's settings) to control speed from ${driver.def.label}, or remove this wire.`,
    parts: partsOf([input, driver]),
    wires,
    estimate: false,
  };
}

export const pinCapability: Rule = (ctx) => {
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    const inputs = net.pins.filter((p) => p.def.kind === "input");
    const ios = net.pins.filter((p) => p.def.kind === "io");
    for (const input of inputs) {
      if (jumperFitted(ctx, input)) {
        const driver = net.pins.find(
          (p) =>
            p.ref.part !== input.ref.part &&
            (p.def.kind === "io" || p.def.kind === "output"),
        );
        if (driver) {
          out.push(enableJumper(ctx, input, driver, [...net.wireIds]));
          continue;
        }
      }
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
