// Rule 8: a part's input on a board pin that lacks what the input needs: PWM
// for a servo, the board's fixed I²C pins, or any output at all (ESP32
// GPIO34–39 are input-only). Likewise a part's output on a board pin that
// lacks what it needs: a serial TX (the LD19's Tx) needs the board's serial
// RX. A pin has what's in its `caps` plus what the chip can route to it
// (`routable`: serial on most ESP32 GPIOs). Also an L298N enable pin driven
// while its jumper still ties it to 5V (I3), and any wire to a pin the board
// keeps for itself (reserved: ESP32 flash pins, EN, RESET, AREF…), unless a
// live supply is on it, which power-wrong-place reports (I4: one mistake, one
// warning). A reserved pin that another position of one of the board's
// choice settings connects (a switch lever) is reported as not connected,
// with the setting to change (R11). Several inputs on one input-only pin
// give one warning that lists them all (A30). A digital signal (a part's
// input or digital output) on a pin that reaches only the ADC (`analogOnly`:
// the Nano's A6/A7) is a problem of its own, in place of the others (B70).
// A button read on a pin with no internal pull (`noInternalPull`: ESP32
// GPIO34–39) with nothing else setting its level floats while open: one
// warning per pin, quiet when rule 12 (switch-short) fires for that button.
// A button to a supply on a pin with a pull-up but no pull-down
// (`noInternalPullDown`: the Uno, Nano and Pico 2) floats the same way: a
// to-finish note, with the same guards (rulings R93). Pull advice is worded
// for the board's language (src/checks/pullPhrase.ts, rulings R94).

import { pick } from "../../i18n/lang";
import {
  pinCapabilityMessages,
  type PinWant,
} from "../../i18n/checks/pinCapability";
import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Capability, PinDef } from "../../parts/types";
import type { NetPin } from "../nets";
import { pinKey } from "../nets";
import { farContacts, switchPairs } from "../switches";
import type { Rule, RuleContext, Warning } from "../types";
import { pullAdvice } from "../pullPhrase";
import { shortsSupply, supplyOf } from "./switchShort";
import {
  fits,
  freePins,
  partName,
  partsOf,
  pinLabel,
  pinName,
  pinsOfPart,
  sourceVolts,
  switchedOff,
  textOf,
  warningId,
} from "./shared";

const msgs = (ctx: RuleContext) => pick(pinCapabilityMessages, ctx.lang);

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
  want: PinWant,
): string {
  const { labels, more } = freePins(ctx, board, needed);
  if (!labels.length) return msgs(ctx).moveNone(want, partName(ctx, board));
  return msgs(ctx).move(want, labels, more);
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
    if (at) steps.push(`${pinLabel(ctx, from)} → ${pinLabel(ctx, at.label)}`);
  }
  if (!steps.length) return msgs(ctx).noI2c(partName(ctx, board));
  return msgs(ctx).i2cFix(steps, partName(ctx, board));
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
  const en = pinLabel(ctx, input.def.label);
  const setting = getPart(L298N)?.settings?.find((s) => s.id === JUMPERS);
  const label =
    setting && textOf(ctx, input.ref.part).setting(setting.id).label;
  const m = msgs(ctx);
  return {
    id: warningId("pin-capability", [pinKey(input.ref), pinKey(driver.ref)]),
    rule: "pin-capability",
    severity: "problem",
    what: m.jumperWhat(pinName(ctx, input), pinName(ctx, driver), en),
    why: m.jumperWhy(en, pinLabel(ctx, driver.def.label)),
    fix: m.jumperFix(en, label, pinLabel(ctx, driver.def.label)),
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
  const m = msgs(ctx);
  if (!other) return m.removeWire;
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
      special ? { kind: "cap", cap: special } : { kind: "send" },
    );
  }
  if (k === "output" && other.def.needs?.length) {
    const needed = other.def.needs;
    return movePins(ctx, board, needed, { kind: "cap", cap: needed[0] });
  }
  if (k === "output" || k === "shifted" || k === "io")
    return movePins(ctx, board, [], { kind: "free" });
  if (k === "power-in") {
    // A port's lines take a cable, so they're never offered for a wire.
    const supply = pinsOfPart(ctx, board).find(
      (p) =>
        !p.port &&
        (p.kind === "power-out" || p.kind === "power-rail") &&
        fits(p, other.def.minInVolts, other.def.maxInVolts),
    );
    if (supply) return m.moveTo(pinLabel(ctx, supply.label));
  }
  if (k === "power-out" || k === "power-rail") {
    const feed = pinsOfPart(ctx, board).find(
      (p) =>
        !p.port &&
        (p.kind === "power-in" || p.kind === "power-rail") &&
        (p.minInVolts || p.maxInVolts) &&
        fits(other.def, p.minInVolts, p.maxInVolts),
    );
    if (feed) return m.moveTo(pinLabel(ctx, feed.label));
  }
  return m.removeWire;
}

function reservedPins(ctx: RuleContext): Warning[] {
  const m = msgs(ctx);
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
      const other = net.pins.find((p) => p !== r && p.def.kind !== "reserved");
      const board = partName(ctx, r.ref.part);
      const keys = [r, ...(other ? [other] : [])];
      const off = switchedOff(ctx, r);
      if (off) {
        const text = textOf(ctx, r.ref.part);
        const setting = text.setting(off.settingId).label;
        out.push({
          id: warningId(
            "pin-capability",
            keys.map((p) => pinKey(p.ref)),
          ),
          rule: "pin-capability",
          severity: "problem",
          what: m.switchedWhat(
            pinLabel(ctx, off.label),
            board,
            setting,
            text.option(off.settingId, off.currentValue),
          ),
          why: m.switchedWhy(board, other ? pinName(ctx, other) : undefined),
          // A jumper's caps move; a switch (the RDK S100's SW6) slides. The
          // part data's English label says which.
          fix: m.switchedFix(
            setting,
            text.option(off.settingId, off.enableValue),
            /jumper/i.test(off.setting),
          ),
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
        what: m.reservedWhat(pinLabel(ctx, r.def.label), board),
        why: m.reservedWhy(other ? pinName(ctx, other) : undefined, board),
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
  const label = pinLabel(ctx, io.def.label);
  const part = partName(ctx, output.ref.part);
  const m = msgs(ctx);
  return {
    id: warningId("pin-capability", [pinKey(output.ref), pinKey(io.ref)]),
    rule: "pin-capability",
    severity: "problem",
    what: m.notCapPin(pinName(ctx, output), pinName(ctx, io), missing),
    why:
      missing === "uart-rx"
        ? m.serialWhy(part, pinLabel(ctx, output.def.label), label)
        : m.needsWhy(part, missing, pinLabel(ctx, output.def.label), label),
    fix: movePins(ctx, io.ref.part, needed, { kind: "cap", cap: missing }),
    parts: partsOf([output, io]),
    wires,
    estimate: false,
  };
}

/**
 * One or more parts' inputs on a board pin that can't send (ESP32
 * GPIO34–39): one warning for the pin, naming every input on it. The fix
 * asks for whatever else the inputs need too (PWM for a servo).
 */
function inputOnlyWarning(
  ctx: RuleContext,
  io: NetPin,
  inputs: NetPin[],
  wires: string[],
): Warning {
  const board = io.ref.part;
  const label = pinLabel(ctx, io.def.label);
  const needed = [
    ...new Set<Capability>([
      "out",
      ...inputs.flatMap((p) => p.def.needs ?? []),
    ]),
  ];
  const specials = needed.filter((c) => c !== "out");
  const special = specials[0];
  const many = inputs.length > 1;
  // Every capability the pins must have is named, not only the first.
  const want: PinWant =
    specials.length > 1
      ? { kind: "caps", caps: specials, many }
      : special
        ? { kind: "cap", cap: special, many }
        : { kind: "send", many };
  const fix =
    special && isI2c(special)
      ? i2cFix(
          ctx,
          inputs.find((p) => p.def.needs?.includes(special))!,
          board,
        )
      : movePins(ctx, board, needed, want);
  const parts = [...new Set(inputs.map((p) => partName(ctx, p.ref.part)))];
  const m = msgs(ctx);
  return {
    id: warningId(
      "pin-capability",
      [...inputs, io].map((p) => pinKey(p.ref)),
    ),
    rule: "pin-capability",
    severity: "problem",
    what: m.inputOnlyWhat(
      pinName(ctx, io),
      inputs.map((p) => pinName(ctx, p)),
    ),
    why: m.inputOnlyWhy(label, parts),
    fix,
    parts: partsOf([...inputs, io]),
    wires,
    estimate: false,
  };
}

/**
 * A digital signal on a pin that reaches only the ADC (the Nano's A6/A7):
 * parts' inputs, and outputs other than analog ones (the TCRT5000's AO). One
 * warning per pin, listing them all.
 */
function analogOnly(
  ctx: RuleContext,
  io: NetPin,
  pins: NetPin[],
  wires: string[],
): Warning | undefined {
  const digital = pins.filter(
    (p) =>
      p.def.kind === "input" || (p.def.kind === "output" && !p.def.analogOut),
  );
  if (!digital.length) return undefined;
  const label = pinLabel(ctx, io.def.label);
  const board = io.ref.part;
  // A pin that can drive a signal can read one too, so "out" finds the
  // board's digital pins (on the Nano, every pin but A6/A7).
  const needed = [
    ...new Set<Capability>([
      "out",
      ...digital.flatMap((p) => p.def.needs ?? []),
    ]),
  ];
  const many = digital.length > 1;
  // An I²C line goes to the board's fixed I²C pins, as for input-only pins.
  const special = needed.find((c) => c !== "out");
  const fix =
    special && isI2c(special)
      ? i2cFix(
          ctx,
          digital.find((p) => p.def.needs?.includes(special))!,
          board,
        )
      : movePins(ctx, board, needed, { kind: "digital", many });
  const m = msgs(ctx);
  return {
    id: warningId(
      "pin-capability",
      [io, ...digital].map((p) => pinKey(p.ref)),
    ),
    rule: "pin-capability",
    severity: "problem",
    what: m.analogWhat(label),
    why: m.analogWhy(
      partName(ctx, board),
      label,
      digital.map((p) => pinName(ctx, p)),
    ),
    fix,
    parts: partsOf([io, ...digital]),
    wires,
    estimate: false,
  };
}

/** What a board pin reads through switches, when nothing else sets its level. */
type SwitchRead = {
  /** The far side: ground first when switches go both ways (it has the simpler fix). */
  side: "ground" | "supply";
  /** The first supply a switch reaches, when one does. */
  supply?: NetPin;
  /** The contacts read, each once. */
  used: NetPin[];
  /** True while every switch read is a button's (not a relay contact's). */
  buttons: boolean;
  wires: string[];
};

/**
 * An io pin read through a switch whose far side is ground or a live supply,
 * with nothing else on the net setting the level: the pin's level while the
 * switch is open is whatever its own pulls give it. Undefined when something
 * else sets the level, when no switch reaches ground or a supply, and for a
 * switch rule 12 (switch-short) fires for.
 */
function switchRead(
  ctx: RuleContext,
  net: RuleContext["nets"][number],
  io: NetPin,
): SwitchRead | undefined {
  // Something else sets the level: a driver, a pulled-up line, a rail or ground.
  if (
    net.pins.some(
      (p) =>
        p.def.kind === "output" ||
        p.def.kind === "shifted" ||
        (p.def.kind === "input" && p.def.pullUp) ||
        p.def.kind === "ground" ||
        (p !== io && p.def.kind === "io"),
    ) ||
    ctx.power.netVolts.get(net.id)?.sources.length
  )
    return undefined;
  const contacts = net.pins.filter((p) => p.def.kind === "contact");
  let side: SwitchRead["side"] | undefined;
  let supply: NetPin | undefined;
  // A button's tied legs are both on the net and each reaches both far legs:
  // each contact counts once.
  const used = new Set<NetPin>();
  let buttons = true;
  const wires = new Set(net.wireIds);
  for (const c of contacts) {
    const placed = ctx.design.parts.find((p) => p.id === c.ref.part);
    const def = placed && getPart(placed.type);
    if (!def || shortsSupply(ctx, c.ref.part)) continue;
    for (const id of farContacts(def, c.ref.pin)) {
      const key = pinKey({ part: c.ref.part, pin: id });
      const far = ctx.nets.find((n) => n.pins.some((p) => pinKey(p.ref) === key));
      if (!far || far === net) continue;
      const live = ctx.power.netVolts.get(far.id);
      const kind = far.pins.some((p) => p.def.kind === "ground")
        ? "ground"
        : live?.sources.length
          ? "supply"
          : undefined;
      if (!kind) continue;
      if (side !== "ground") side = kind;
      if (kind === "supply" && live) supply ??= supplyOf(live);
      used.add(c);
      if (switchPairs(def).some((p) => p.when !== "pressed")) buttons = false;
      far.wireIds.forEach((w) => wires.add(w));
    }
  }
  if (!side) return undefined;
  return { side, supply, used: [...used], buttons, wires: [...wires] };
}

/**
 * An io pin with no internal pull-up or pull-down (`noInternalPull`), read
 * through a switch whose far side is ground or a live supply, with nothing
 * else on the net setting the level: it floats while the switch is open. The
 * fix depends on the far side: ground needs a pull-up, a supply a pull-down,
 * each worded for the board (pullAdvice: only the ESP32 has such pins today,
 * so the other boards' words are tested on the messages alone).
 *
 * The other GPIOs have both: "Most of the digital GPIOs can be configured as
 * internal pull-up or pull-down" (ESP32 datasheet v5.3, GPIO section), while
 * "GPIO pins 34-39 ... do not feature an output driver or internal
 * pull-up/pull-down circuitry" (Appendix A.1, Table 6-1 note 2).
 */
function floatingInput(
  ctx: RuleContext,
  net: RuleContext["nets"][number],
  io: NetPin,
): Warning | undefined {
  const read = switchRead(ctx, net, io);
  if (!read) return undefined;
  const { side, used, buttons, wires } = read;
  const m = msgs(ctx);
  const board = io.ref.part;
  const label = pinLabel(ctx, io.def.label);
  const { labels, more } = freePins(ctx, board, ["out"]);
  return {
    id: warningId(
      "pin-capability",
      [io, ...used].map((p) => pinKey(p.ref)),
    ),
    rule: "pin-capability",
    severity: "problem",
    // Each part once.
    what: m.floatWhat(
      pinName(ctx, io),
      partsOf(used).map((id) => partName(ctx, id)),
    ),
    why: m.floatWhy(label, buttons),
    fix: m.floatFix(side === "ground", label, labels, more, pullAdvice(ctx, io)),
    parts: partsOf([io, ...used]),
    wires,
    estimate: false,
  };
}

/**
 * An io pin with a pull-up but no usable pull-down (`noInternalPullDown`:
 * the Uno's and Nano's ATmega328P pins, the Pico 2's GPIOs), read through a
 * switch to a live supply with nothing else setting its level: it floats
 * while the switch is open. A to-finish note, not a problem: the wiring is
 * one resistor or one moved wire from working, and nothing is at risk. With
 * a switch to ground the pin's own pull-up does the job, so that is quiet.
 */
function noPullDown(
  ctx: RuleContext,
  net: RuleContext["nets"][number],
  io: NetPin,
): Warning | undefined {
  const read = switchRead(ctx, net, io);
  if (!read || read.side !== "supply" || !read.supply) return undefined;
  const { used, buttons, wires, supply } = read;
  const m = msgs(ctx);
  const board = io.ref.part;
  const label = pinLabel(ctx, io.def.label);
  // The Uno and Nano (Arduino code) name INPUT_PULLUP and take the usual
  // 10 kΩ resistor to GND. The Pico 2 names Pin.PULL_UP, and its resistor is
  // "8.2 kΩ or less": RP2350 erratum E9 says only that holds the pin low
  // (pullDownMaxKohm), which is also why its "why" says the pull-down is
  // weak rather than missing.
  const pull = pullAdvice(ctx, io);
  const supplyLabel = pinLabel(ctx, supply.def.label);
  // A pull-down resistor leaves the supply on the pin while the switch is
  // closed, so it is offered only when that supply is no higher than the
  // pin's own level (not a Pico 2 pin switched to VBUS); wiring the switch
  // to GND always works.
  const level = ctx.power.levels.get(pinKey(io.ref));
  const supplyVolts = sourceVolts(supply.def).nominal?.value;
  const resistor =
    level === undefined || supplyVolts === undefined || supplyVolts <= level;
  return {
    id: warningId(
      "pin-capability",
      [io, ...used].map((p) => pinKey(p.ref)),
    ),
    rule: "pin-capability",
    severity: "todo",
    what: m.noPullDownWhat(pinName(ctx, io), buttons),
    why: m.noPullDownWhy(
      partName(ctx, board),
      supplyLabel,
      label,
      buttons,
      pull.downMax !== null,
    ),
    fix: m.noPullDownFix(supplyLabel, label, pull, buttons, resistor),
    parts: partsOf([io, ...used]),
    wires,
    estimate: false,
  };
}

export const pinCapability: Rule = (ctx) => {
  const out: Warning[] = reservedPins(ctx);
  for (const net of ctx.nets) {
    for (const io of net.pins) {
      if (io.def.kind !== "io") continue;
      const w = io.def.noInternalPull
        ? floatingInput(ctx, net, io)
        : io.def.noInternalPullDown
          ? noPullDown(ctx, net, io)
          : undefined;
      if (w) out.push(w);
    }
    const inputs = net.pins.filter((p) => p.def.kind === "input");
    const allIos = net.pins.filter((p) => p.def.kind === "io");
    for (const io of allIos) {
      if (!io.def.analogOnly) continue;
      const w = analogOnly(ctx, io, net.pins, [...net.wireIds]);
      if (w) out.push(w);
    }
    // An analog-only pin's digital signals have the warning above.
    const ios = allIos.filter((p) => !p.def.analogOnly);
    // No version-1 output has needs, so version-1 designs are unchanged.
    for (const output of net.pins) {
      if (output.def.kind !== "output" || !output.def.needs?.length) continue;
      for (const io of ios) {
        const w = outputNeeds(ctx, output, io, [...net.wireIds]);
        if (w) out.push(w);
      }
    }
    // Inputs on an input-only pin, gathered per pin (A30).
    const inputOnly = new Map<NetPin, NetPin[]>();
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
        if (missing.includes("out")) {
          inputOnly.set(io, [...(inputOnly.get(io) ?? []), input]);
          continue;
        }

        const board = io.ref.part;
        const ioName = pinName(ctx, io);
        const inName = pinName(ctx, input);
        const part = partName(ctx, input.ref.part);
        const label = pinLabel(ctx, io.def.label);
        const special = missing.find((c) => c !== "out")!;
        const fix = isI2c(special)
          ? i2cFix(ctx, input, board)
          : movePins(ctx, board, needed, { kind: "cap", cap: special });

        const m = msgs(ctx);
        let what: string;
        let why: string;
        if (isI2c(special)) {
          what = m.notI2c(inName, ioName);
          why = m.i2cWhy(part);
        } else if (special === "pwm") {
          what = m.notCapPin(inName, ioName, "pwm");
          why = m.pwmWhy(part, pinLabel(ctx, input.def.label), label);
        } else {
          what = m.noCap(inName, ioName, special);
          why = m.needsWhy(part, special, pinLabel(ctx, input.def.label), label);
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
    for (const [io, ins] of inputOnly)
      out.push(inputOnlyWarning(ctx, io, ins, [...net.wireIds]));
  }
  return out;
};
