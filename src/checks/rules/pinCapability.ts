// Rule 8: a part's input on a board pin that lacks what the input needs: PWM
// for a servo, the board's fixed I²C pins, an SPI line (MOSI, SCK; the fix
// names the board's pins for it, R150), or any output at all (ESP32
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
// for the board's language (src/checks/pullPhrase.ts, rulings R94). A part's
// TX and RX on two different serial ports of one board is one problem for
// the part (the Pi 5, rulings R163; the Pi 4 and the Mega's Serial1–Serial3,
// R177). On a Mega a part's TX must reach a pin that can receive: a hardware
// port's RX, or one of the pins SoftwareSerial can listen on (`noReceive`;
// D0/D1 are the USB's). And a board has only so many spare hardware ports
// for the serial parts that need one (the ESP32-C3: one): each part past
// that is a problem of its own (`serialCrowd`, R177).

// A part's bus line (SPI, I²C) never shares its board pin with another signal
// of the same part (`busPinShared`, R185).

import { pick } from "../../i18n/lang";
import {
  pinCapabilityMessages,
  type PinWant,
} from "../../i18n/checks/pinCapability";
import { getPart } from "../../parts/catalog";
import { serialPortOf, serialPortPin, softSerialRxPins, spareSerialPorts } from "../../parts/serialPorts";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Capability, PinDef } from "../../parts/types";
import type { NetPin } from "../nets";
import { pinKey } from "../nets";
import type { Rule, RuleContext, Warning } from "../types";
import { pullAdvice } from "../pullPhrase";
import { switchedOver, switchReads } from "./switchReads";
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
// SPI lines (MOSI, MISO, SCK): a board pin without the line gets the SPI
// "why"; the fix names the board's pins for that line (freePins, rulings R150).
const isSpi = (c: Capability) =>
  c === "spi-mosi" || c === "spi-miso" || c === "spi-sck";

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
        : isSpi(missing)
          ? m.spiWhy(part)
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
  const reads = switchReads(ctx, net, io);
  if (!reads?.length) return undefined;
  const wires = new Set(net.wireIds);
  for (const r of reads) r.net.wireIds.forEach((w) => wires.add(w));
  return {
    side: reads.some((r) => r.kind === "ground") ? "ground" : "supply",
    supply: reads.find((r) => r.supply)?.supply,
    // A button's tied legs are both on the net and each reaches both far
    // legs: each contact counts once.
    used: [...new Set(reads.map((r) => r.contact))],
    buttons: reads.every((r) => r.buttons),
    wires: [...wires],
  };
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
  // A switch that puts a supply above the pin's limit is rule 2's problem,
  // and its fix finishes this pin too (one mistake, one warning).
  if (switchedOver(ctx, net, io)) return undefined;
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
  if (switchedOver(ctx, net, io)) return undefined;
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

/**
 * A part's serial pins on two different serial ports of one board (the Pi
 * 5's UART0 and UART2–4, R163): one warning for the part. Only pins on a
 * board pin that can carry their line count: one that can't has its own
 * warning above (one mistake, one warning). The fix moves one wire to the
 * free other pin of the port the other wire is on.
 */
function serialSplit(ctx: RuleContext): Warning[] {
  type Side = { pin: NetPin; io: NetPin; port: number; line: "tx" | "rx"; name: string };
  const byPart = new Map<string, Side[]>();
  for (const net of ctx.nets)
    for (const pin of net.pins) {
      const line = pin.def.needs?.includes("uart-tx") ? "tx" : pin.def.needs?.includes("uart-rx") ? "rx" : null;
      if (!line || (pin.def.kind !== "input" && pin.def.kind !== "output")) continue;
      for (const io of net.pins) {
        if (io.def.kind !== "io") continue;
        const at = serialPortOf(io.partType, io.ref.pin);
        if (!at || at.line !== line) continue;
        byPart.set(pin.ref.part, [...(byPart.get(pin.ref.part) ?? []), { pin, io, port: at.port, line, name: at.name }]);
      }
    }
  const m = msgs(ctx);
  const out: Warning[] = [];
  const taken = (board: string, pinId: string) =>
    ctx.design.wires.some((w) => [w.a, w.b].some((e) => e.part === board && e.pin === pinId));
  for (const sides of byPart.values()) {
    const a = sides[0];
    const b = sides.find((x) => x.io.ref.part === a.io.ref.part && x.port !== a.port);
    if (!b) continue;
    const board = a.io.ref.part;
    const side = (x: Side) => ({ pin: pinLabel(ctx, x.pin.def.label), io: pinLabel(ctx, x.io.def.label), port: x.name });
    const label = (id: string | null) => {
      const def = id ? pinsOfPart(ctx, board).find((p) => p.id === id) : undefined;
      return def ? pinLabel(ctx, def.label) : null;
    };
    // Move `from` beside `stay`: the pin of `stay`'s port that carries `from`'s line.
    const move = (from: Side, stay: Side): string | null => {
      const to = serialPortPin(a.io.partType, stay.port, from.line);
      const toLabel = to && !taken(board, to) ? label(to) : null;
      return toLabel ? m.serialSplitFix(pinLabel(ctx, from.io.def.label), toLabel, stay.name) : null;
    };
    const pair = (line: "tx" | "rx") => label(serialPortPin(a.io.partType, a.port, line)) ?? "";
    const wires = ctx.design.wires
      .filter((w) => [a, b].some((x) => [w.a, w.b].some((e) => e.part === x.pin.ref.part && e.pin === x.pin.ref.pin)))
      .map((w) => w.id);
    out.push({
      id: warningId("pin-capability", [pinKey(a.pin.ref), pinKey(b.pin.ref), "serial-split"]),
      rule: "pin-capability",
      severity: "problem",
      what: m.serialSplitWhat(partName(ctx, a.pin.ref.part), partName(ctx, board), side(a), side(b)),
      why: m.serialSplitWhy(partName(ctx, a.pin.ref.part), partName(ctx, board)),
      fix: move(b, a) ?? move(a, b) ?? m.serialSplitFixBoth(a.name, pair("tx"), pair("rx")),
      parts: partsOf([a.pin, a.io]),
      wires,
      estimate: false,
    });
  }
  return out;
}

const SERIAL_TX_LABELS = new Set(["TX", "TXD"]);
const SERIAL_RX_LABELS = new Set(["RX", "RXD"]);
/** A part's serial line by its pin: "tx" for the pin it sends on, "rx" for the one it listens on (by `needs`, else by its printed label, as the pin setup code does). */
export function serialLine(def: PinDef): "tx" | "rx" | null {
  if (def.kind === "output" && (def.needs?.includes("uart-rx") || SERIAL_TX_LABELS.has(def.label.toUpperCase()))) return "tx";
  if (def.kind === "input" && (def.needs?.includes("uart-tx") || SERIAL_RX_LABELS.has(def.label.toUpperCase()))) return "rx";
  return null;
}

/** "D10–D13, D50–D53, A8–A15": runs of pins with one prefix and consecutive numbers, from their labels in order. */
function labelRuns(labels: string[]): string[] {
  const out: { prefix: string; from: number; to: number }[] = [];
  const plain: string[] = [];
  for (const label of labels) {
    const m = label.match(/^([A-Za-z]+)(\d+)$/);
    if (!m) {
      plain.push(label);
      continue;
    }
    const last = out.at(-1);
    if (last && last.prefix === m[1] && Number(m[2]) === last.to + 1) last.to = Number(m[2]);
    else out.push({ prefix: m[1], from: Number(m[2]), to: Number(m[2]) });
  }
  return [...out.map((r) => (r.from === r.to ? `${r.prefix}${r.from}` : `${r.prefix}${r.from}–${r.prefix}${r.to}`)), ...plain];
}

/**
 * A part that sends serial data to a board pin a sketch can't receive on
 * (rulings R177). Only where SoftwareSerial can't listen on every pin (the
 * Mega 2560, `softSerialRxPins`): the part's sending pin must be on the RX of
 * a hardware port other than the USB's, with its listening pin (when wired)
 * on that port's TX, or on a pin SoftwareSerial can listen on. A pin that
 * lacks a capability the part asks for, and a part on two hardware ports,
 * have their own warnings above (one mistake, one warning).
 */
function noReceive(ctx: RuleContext, split: ReadonlySet<string>): Warning[] {
  const m = msgs(ctx);
  const out: Warning[] = [];
  const wired = (board: string, pinId: string) =>
    ctx.design.wires.some((w) => [w.a, w.b].some((e) => e.part === board && e.pin === pinId));
  for (const net of ctx.nets)
    for (const output of net.pins) {
      if (serialLine(output.def) !== "tx" || split.has(output.ref.part)) continue;
      for (const io of net.pins) {
        if (io.def.kind !== "io") continue;
        const soft = softSerialRxPins(io.partType);
        if (!soft) continue;
        const board = io.ref.part;
        // The capability warning already covers a pin the part's own needs rule out.
        if ((output.def.needs ?? []).some((c) => !offers(io.def).includes(c))) continue;
        // Where the part listens: the board pin its own RX is wired to, if any.
        let heard: NetPin | undefined;
        let mine: NetPin | undefined;
        for (const n of ctx.nets) {
          const own = n.pins.find((p) => p.ref.part === output.ref.part && serialLine(p.def) === "rx");
          const there = own && n.pins.find((p) => p.ref.part === board && p.def.kind === "io");
          if (own && there) {
            mine = own;
            heard = there;
            break;
          }
        }
        const at = serialPortOf(io.partType, io.ref.pin);
        const port = at && at.line === "rx" && at.port !== 0 ? at : null;
        const portTx = port ? serialPortPin(io.partType, port.port, "tx") : null;
        if (port && (!heard || heard.ref.pin === portTx)) continue; // a hardware port's own pins
        if (!port && soft.includes(io.ref.pin)) continue; // SoftwareSerial listens here
        const boardPins = pinsOfPart(ctx, board);
        const labelOf = (id: string | null) => {
          const def = id ? boardPins.find((p) => p.id === id) : undefined;
          return def ? pinLabel(ctx, def.label) : "";
        };
        const wires = ctx.design.wires
          .filter((w) => [output, mine].some((x) => x && [w.a, w.b].some((e) => e.part === x.ref.part && e.pin === x.ref.pin)))
          .map((w) => w.id);
        const part = partName(ctx, output.ref.part);
        const ioLabel = pinLabel(ctx, io.def.label);
        if (port && heard && mine) {
          // On a hardware RX, the other wire somewhere else.
          const txLabel = labelOf(portTx);
          out.push({
            id: warningId("pin-capability", [pinKey(output.ref), pinKey(io.ref), "serial-pair"]),
            rule: "pin-capability",
            severity: "problem",
            what: m.serialPairWhat(
              part,
              { pin: pinLabel(ctx, output.def.label), io: ioLabel, port: port.name },
              { pin: pinLabel(ctx, mine.def.label), io: pinLabel(ctx, heard.def.label), port: port.name },
              txLabel,
            ),
            why: m.serialPairWhy(part, ioLabel, port.name),
            fix:
              portTx && !wired(board, portTx)
                ? m.serialSplitFix(pinLabel(ctx, heard.def.label), txLabel, port.name)
                : m.serialSplitFixBoth(port.name, txLabel, ioLabel),
            parts: partsOf([output, io]),
            wires,
            estimate: false,
          });
          continue;
        }
        // Where the wire can go: a free hardware RX whose TX suits the other wire, then the SoftwareSerial pins.
        const hardware = boardPins.filter((p) => {
          const x = serialPortOf(io.partType, p.id);
          return x?.line === "rx" && x.port !== 0;
        });
        const fitsPort = (id: string) => !heard || heard.ref.pin === serialPortPin(io.partType, serialPortOf(io.partType, id)!.port, "tx");
        const free = [...hardware.filter((p) => fitsPort(p.id)).map((p) => p.id), ...soft].filter((id) => !wired(board, id)).slice(0, 4);
        out.push({
          id: warningId("pin-capability", [pinKey(output.ref), pinKey(io.ref), "no-receive"]),
          rule: "pin-capability",
          severity: "problem",
          what: m.noReceiveWhat(pinName(ctx, output), pinName(ctx, io), partName(ctx, board)),
          why: m.noReceiveWhy(
            partName(ctx, board),
            ioLabel,
            at?.port === 0,
            hardware.map((p) => pinLabel(ctx, p.label)),
            labelRuns(soft.map((id) => labelOf(id))),
          ),
          fix: free.length ? m.noReceiveFix(ioLabel, free.map(labelOf)) : m.noReceiveFixNone(ioLabel, partName(ctx, board)),
          parts: partsOf([output, io]),
          wires: wires.filter((id) => ctx.design.wires.some((w) => w.id === id && [w.a, w.b].some((e) => e.part === output.ref.part && e.pin === output.ref.pin))),
          estimate: false,
        });
      }
    }
  return out;
}

/**
 * More serial parts on a board than it has serial ports for them (rulings
 * R177): an ESP32 board's sketch gives each serial part a hardware port, and
 * the chip has only so many after the USB port's (`spareSerialPorts`). One
 * warning for the board, on the parts past the count in the order they were
 * placed, so the ones that fit stay ready.
 */
function serialCrowd(ctx: RuleContext): Warning[] {
  const m = msgs(ctx);
  const out: Warning[] = [];
  for (const board of ctx.design.parts) {
    const ports = spareSerialPorts(board.type);
    if (ports === null) continue;
    const users = new Set<string>();
    const lines: NetPin[] = []; // every part's serial pin that reaches this board
    for (const net of ctx.nets) {
      if (!net.pins.some((p) => p.ref.part === board.id && p.def.kind === "io")) continue;
      for (const p of net.pins)
        if (p.ref.part !== board.id && serialLine(p.def)) {
          users.add(p.ref.part);
          lines.push(p);
        }
    }
    const order = ctx.design.parts.filter((p) => users.has(p.id)).map((p) => p.id);
    if (order.length <= ports) continue;
    const extra = order.slice(ports);
    const wires = ctx.design.wires
      .filter((w) => lines.some((p) => extra.includes(p.ref.part) && [w.a, w.b].some((e) => e.part === p.ref.part && e.pin === p.ref.pin)))
      .map((w) => w.id);
    out.push({
      id: warningId("pin-capability", [board.id, ...extra, "serial-crowd"]),
      rule: "pin-capability",
      severity: "problem",
      what: m.serialCrowdWhat(partName(ctx, board.id), ports, order.map((id) => partName(ctx, id))),
      why: m.serialCrowdWhy(partName(ctx, board.id), ports),
      fix: m.serialCrowdFix(extra.map((id) => partName(ctx, id))),
      parts: extra,
      wires,
      estimate: false,
    });
  }
  return out;
}

/**
 * A bus line (SPI, I²C) and another signal of the same part on one board pin
 * (rulings R185): the NRF24L01's MOSI and its CE on one GPIO. The bus switches
 * the pin all the time, so the other signal follows it and the part can't
 * work. Only within one part, where it is always a mistake: another part's
 * data or clock input may share the line by right, with a chip select of its
 * own (a MAX7219's DIN beside a radio's MOSI).
 */
function busPinShared(ctx: RuleContext, io: NetPin, pins: NetPin[], wires: string[]): Warning | undefined {
  const signals = pins.filter((p) => p.def.kind === "input" || p.def.kind === "output");
  const lineOf = (p: NetPin) => p.def.needs?.find((c) => isI2c(c) || isSpi(c));
  const beside = (bus: NetPin) =>
    signals.find((p) => p.ref.part === bus.ref.part && lineOf(p) !== lineOf(bus) && !(p.def.kind === "output" && bus.def.kind === "output"));
  const bus = signals.find((p) => lineOf(p) && beside(p));
  const line = bus && lineOf(bus);
  const other = bus && beside(bus);
  if (!line || !other || !offers(io.def).includes(line)) return undefined;
  // A pin that asks for something this one lacks has a warning of its own.
  if (other.def.needs?.some((c) => !offers(io.def).includes(c))) return undefined;
  const needed: Capability[] = [...new Set<Capability>([...(other.def.kind === "input" ? (["out"] as const) : []), ...(other.def.needs ?? [])])];
  const special = needed.find((c) => c !== "out");
  const m = msgs(ctx);
  return {
    id: warningId("pin-capability", [pinKey(io.ref), pinKey(bus.ref), pinKey(other.ref)]),
    rule: "pin-capability",
    severity: "problem",
    what: m.busSharedWhat(pinName(ctx, bus), pinName(ctx, other), pinName(ctx, io)),
    why: m.busSharedWhy(line, pinLabel(ctx, other.def.label)),
    fix:
      special && isI2c(special)
        ? i2cFix(ctx, other, io.ref.part)
        : m.busSharedFix(pinLabel(ctx, other.def.label), movePins(ctx, io.ref.part, needed, special ? { kind: "cap", cap: special } : { kind: "free" })),
    parts: partsOf([bus, other, io]),
    wires,
    estimate: false,
  };
}

export const pinCapability: Rule = (ctx) => {
  const split = serialSplit(ctx);
  const splitParts = new Set(split.flatMap((w) => w.parts));
  const out: Warning[] = [...reservedPins(ctx), ...split, ...noReceive(ctx, splitParts), ...serialCrowd(ctx)];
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
    for (const io of ios) {
      const w = busPinShared(ctx, io, net.pins, [...net.wireIds]);
      if (w) out.push(w);
    }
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
        } else if (isSpi(special)) {
          what = m.notCapPin(inName, ioName, special);
          why = m.spiWhy(part);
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
