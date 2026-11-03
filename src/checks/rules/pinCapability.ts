// Rule 8: a part's input on a board pin that lacks what the input needs: PWM
// for a servo, the board's fixed I²C pins, or any output at all (ESP32
// GPIO34–39 are input-only). Likewise a part's output on a board pin that
// lacks what it needs: a serial TX (the LD19's Tx) needs the board's serial
// RX. A pin has what's in its `caps` plus what the chip can route to it
// (`routable`: serial on most ESP32 GPIOs). Also an L298N enable pin driven
// while its jumper still ties it to 5V (I3), and any wire to a pin the board
// keeps for itself (reserved: ESP32 flash pins, EN, RESET, AREF…), unless a
// live supply is on it, which power-wrong-place reports (I4: one mistake, one
// warning). A
// reserved pin that another position of one of the board's choice settings
// connects (a switch lever) is reported as not connected, with the setting
// to change (R11).

import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Capability, PinDef } from "../../parts/types";
import type { NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import {
  fits,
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

/** What a board pin can do: its fixed capabilities and what the chip can route to it. */
const offers = (def: PinDef): Capability[] => [
  ...(def.caps ?? []),
  ...(def.routable ?? []),
];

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

/** A pin of the right kind to move the other end to. */
function reservedFix(
  ctx: RuleContext,
  reserved: NetPin,
  other: NetPin | undefined,
): string {
  const board = reserved.ref.part;
  if (!other) return "Remove this wire.";
  const k = other.def.kind;
  if (k === "input") {
    const needed: Capability[] = [
      "out",
      ...(other.def.needs ?? []).filter((c) => c !== "out"),
    ];
    const special = needed.find((c) => c !== "out");
    if (special && isI2c(special)) return i2cFix(ctx, other, board);
    return movePins(
      ctx,
      board,
      needed,
      special ? `a ${CAP_NAME[special]} pin` : "a pin that can send signals",
    );
  }
  if (k === "output" && other.def.needs?.length) {
    const needed = other.def.needs;
    return movePins(ctx, board, needed, `a ${CAP_NAME[needed[0]]} pin`);
  }
  if (k === "output" || k === "shifted" || k === "io")
    return movePins(ctx, board, [], "a free signal pin");
  if (k === "power-in") {
    // A port's lines take a cable, so they're never offered for a wire.
    const supply = pinsOfPart(ctx, board).find(
      (p) =>
        !p.port &&
        (p.kind === "power-out" || p.kind === "power-rail") &&
        fits(p, other.def.minInVolts, other.def.maxInVolts),
    );
    if (supply) return `Move the wire to ${supply.label}.`;
  }
  if (k === "power-out" || k === "power-rail") {
    const feed = pinsOfPart(ctx, board).find(
      (p) =>
        !p.port &&
        (p.kind === "power-in" || p.kind === "power-rail") &&
        (p.minInVolts || p.maxInVolts) &&
        fits(other.def, p.minInVolts, p.maxInVolts),
    );
    if (feed) return `Move the wire to ${feed.label}.`;
  }
  return "Remove this wire.";
}

/**
 * A reserved pin that another position of one of the board's choice settings
 * connects (the RDK S100's SW6 levers): that setting, its current option's
 * label, the option that connects the pin, and the pin as it is there.
 */
function switchedOff(
  ctx: RuleContext,
  reserved: NetPin,
):
  | { setting: string; current: string; enable: string; label: string }
  | undefined {
  const placed = ctx.design.parts.find((p) => p.id === reserved.ref.part);
  const def = placed && getPart(placed.type);
  if (!placed || !def) return undefined;
  const values = { ...defaultSettings(def), ...placed.settings };
  for (const s of def.settings ?? []) {
    if (s.type !== "choice") continue;
    const current = s.options.find((o) => o.value === values[s.id]);
    for (const o of s.options) {
      if (o.value === values[s.id]) continue;
      const pin = resolvePins(def, { ...values, [s.id]: o.value }).find(
        (p) => p.id === reserved.ref.pin,
      );
      if (pin && pin.kind !== "reserved")
        return {
          setting: s.label,
          current: current?.label ?? String(values[s.id]),
          enable: o.label,
          label: pin.label,
        };
    }
  }
  return undefined;
}

function reservedPins(ctx: RuleContext): Warning[] {
  const out: Warning[] = [];
  for (const net of ctx.nets) {
    if (ctx.power.netVolts.get(net.id)?.sources.length) continue;
    for (const r of net.pins.filter((p) => p.def.kind === "reserved")) {
      const wires = ctx.design.wires
        .filter(
          (w) =>
            net.wireIds.includes(w.id) &&
            [w.a, w.b].some(
              (e) => e.part === r.ref.part && e.pin === r.ref.pin,
            ),
        )
        .map((w) => w.id);
      // Only pins wired directly, not ones a tie pulls into the net.
      if (!wires.length) continue;
      const other = net.pins.find(
        (p) => p !== r && p.def.kind !== "reserved",
      );
      const board = partName(ctx, r.ref.part);
      const keys = [r, ...(other ? [other] : [])];
      const off = switchedOff(ctx, r);
      if (off) {
        out.push({
          id: warningId(
            "pin-capability",
            keys.map((p) => pinKey(p.ref)),
          ),
          rule: "pin-capability",
          severity: "problem",
          what: `${off.label} on ${board} isn't connected while “${off.setting}” is set to “${off.current}”.`,
          why: `Signals on this pin never reach ${board}, so ${other ? pinName(ctx, other) : "a part wired to it"} can't talk to it.`,
          // A jumper's caps move; a switch (the RDK S100's SW6) slides.
          fix: `Set “${off.setting}” to “${off.enable}” in the part's settings and ${/jumper/i.test(off.setting) ? "move the jumper caps" : "slide the switch"} to match, or remove this wire.`,
          parts: partsOf(keys),
          wires,
          estimate: false,
        });
        continue;
      }
      out.push({
        id: warningId(
          "pin-capability",
          keys.map((p) => pinKey(p.ref)),
        ),
        rule: "pin-capability",
        severity: "problem",
        what: `${r.def.label} on ${board} is used by the board itself (for example flash memory or reset) — don't connect parts to it.`,
        why: `Wiring ${other ? pinName(ctx, other) : "anything"} to it may stop ${board} working properly, or damage it.`,
        fix: reservedFix(ctx, r, other),
        parts: partsOf(keys),
        wires,
        estimate: false,
      });
    }
  }
  return out;
}

/** A part's output on a board pin that can't take what it sends (a serial TX on a pin that isn't a serial RX). */
function outputNeeds(
  ctx: RuleContext,
  output: NetPin,
  io: NetPin,
  wires: string[],
): Warning | undefined {
  const needed = output.def.needs ?? [];
  const has = offers(io.def);
  const missing = needed.find((c) => !has.includes(c));
  if (!missing) return undefined;
  const label = io.def.label;
  const part = partName(ctx, output.ref.part);
  return {
    id: warningId("pin-capability", [pinKey(output.ref), pinKey(io.ref)]),
    rule: "pin-capability",
    severity: "problem",
    what: `${pinName(ctx, output)} is on ${pinName(ctx, io)}, which isn't a ${CAP_NAME[missing]} pin.`,
    why:
      missing === "uart-rx"
        ? `${part} sends serial data on ${output.def.label}, and ${label} can't receive it.`
        : `${part} needs ${CAP_NAME[missing]} on ${output.def.label}, and ${label} can't provide it.`,
    fix: movePins(ctx, io.ref.part, needed, `a ${CAP_NAME[missing]} pin`),
    parts: partsOf([output, io]),
    wires,
    estimate: false,
  };
}

export const pinCapability: Rule = (ctx) => {
  const out: Warning[] = reservedPins(ctx);
  for (const net of ctx.nets) {
    const inputs = net.pins.filter((p) => p.def.kind === "input");
    const ios = net.pins.filter((p) => p.def.kind === "io");
    // No version-1 output has needs, so version-1 designs are unchanged.
    for (const output of net.pins) {
      if (output.def.kind !== "output" || !output.def.needs?.length) continue;
      for (const io of ios) {
        const w = outputNeeds(ctx, output, io, [...net.wireIds]);
        if (w) out.push(w);
      }
    }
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
        const has = offers(io.def);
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
