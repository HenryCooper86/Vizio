// "Connect it for me" (R180): the wires that would finish one placed part,
// found by trying places for each of its required pins and asking the twelve
// checks. Pure: a design in, a plan out; nothing here changes the open design.
//
// How it chooses. A pin's candidates come from the same ranking the to-finish
// notes name pins from (`rankedFreePins`), a supply's from the voltages the
// pin takes, a motor's from the driver channels in channels.ts. A wire is kept
// only when `runChecks` says nothing new with it in: any warning the design
// did not have before, other than the part's own "still needs…" note and the
// short-runtime note, turns that place down and the next is tried. So the
// plan can only be as right as the checks, and it never does what they would
// warn about. A pin with no place that passes is left to the maker, with the
// check that turned its best place down, in the check's own words.
//
// What it does not do: plug cables, add parts, move wires that are already
// there, or wire a switch's load side. Adding the part that is missing (a
// level shifter, a supply, a motor driver) is withParts.ts, over this (R185).

import { addWire } from "../design/commands";
import type { Design, PinRef } from "../design/types";
import { runChecks, type Warning } from "../checks";
import { analyzePower, buildNets, type Net } from "../checks/nets";
import { blocks } from "../checks/ready";
import { fits, pinsOfPart, rankedFreePins, warningId } from "../checks/rules/shared";
import { serialLine } from "../checks/rules/pinCapability";
import { addressClashId, addressClashes, type AddressFix } from "../checks/rules/sameAddress";
import { missingPins } from "../checks/rules/unfinished";
import { switchPairs } from "../checks/switches";
import type { RuleContext } from "../checks/types";
import type { Lang } from "../i18n/lang";
import { getPart } from "../parts/catalog";
import { serialPortOf, usbSerialPins } from "../parts/serialPorts";
import type { Capability, PinDef } from "../parts/types";
import { DRIVEN_FROM, DRIVER_CHANNELS, GROUND_WHEN_UNUSED, MCU_GROUP, MOTOR_WINDINGS, SOFT_SERIAL_BOARDS, WORTH_WIRING } from "./channels";

/** A wire of the plan: `from` is the part's own pin, except for a `bridge` and for the wires of a part the plan adds. */
export type PlannedWire = {
  id: string; // the wire's id in the plan's design
  from: PinRef;
  to: PinRef;
  /** A wire that joins a supply's ground to the board's, so the part's power has a way back. */
  bridge?: true;
};

/**
 * A required pin the plan leaves alone, and why:
 * - "check": the best place for it would raise `turnedDown`, a check's own warning;
 * - "no-supply": nothing in the design gives a voltage the pin takes;
 * - "load-supply": it feeds motors or servos, so only a battery or supply will do, and none here fits;
 * - "no-driver": a motor, and no driver here has a free channel for it;
 * - "no-pin": the board has no free pin that can do what this pin needs;
 * - "yours": wiring it depends on a choice only the maker can make.
 */
export type LeftPin = {
  pin: string;
  why: "check" | "no-supply" | "load-supply" | "no-driver" | "no-pin" | "yours";
  turnedDown: Warning | null;
};

export type ConnectPlan = {
  ok: true;
  part: string;
  board: string | null;
  wires: PlannedWire[];
  /** The parts the plan places, by id, in the order they were added: none unless it was made by `planWithParts`. */
  added: string[];
  left: LeftPin[];
  /** The part's signal pins it does not need and the plan does not wire (a joystick's axes, an interrupt line). */
  optional: string[];
  /** What the checks still say about the part with the wires in. */
  remaining: Warning[];
  /** Nothing is left: no pin, and no problem or to-finish note names the part. */
  complete: boolean;
  /** The design with the plan's wires added. */
  design: Design;
};

export type ConnectRefusal = {
  ok: false;
  reason:
    | "no-part" // no such part, or its definition is unknown
    | "board" // the part is a board: other parts are connected to it
    | "supply" // a battery or supply: what it feeds depends on the maker
    | "cables" // everything it needs is a cable
    | "between" // a level shifter: it sits between two parts, and which is the maker's to say
    | "no-board" // it has signal pins and the design has no board
    | "which-board" // more than one board, and it is wired to none of them
    | "done"; // nothing is missing and no check names it
  /** For "which-board": the boards to choose from. */
  boards?: string[];
};

export type ConnectResult = ConnectPlan | ConnectRefusal;

export type ConnectOptions = {
  board?: string;
  lang?: Lang;
  /** A supply (by part id) that a power pin (by pin id) must run from, in place of every other place for it. */
  feeds?: Readonly<Record<string, string>>;
};

/** How many places are tried for one pin, and how many supply choices for the part. */
const PLACES = 6;
const SUPPLY_CHOICES = 12;

const I2C: Capability[] = ["i2c-sda", "i2c-scl"];
const SHARED: Capability[] = [...I2C, "spi-mosi", "spi-miso", "spi-sck"];
export const isFeed = (p: PinDef) => p.kind === "power-in" || p.kind === "power-rail";
export const isSignal = (p: PinDef) => p.kind === "input" || p.kind === "output";
const isSource = (p: PinDef) => !p.port && (p.kind === "power-out" || p.kind === "power-rail");

export type State = { design: Design; warnings: Warning[]; ctx: RuleContext; wires: PlannedWire[]; left: LeftPin[] };

export function contextOf(design: Design, lang: Lang): RuleContext {
  const nets = buildNets(design);
  return { design, nets, power: analyzePower(design, nets), lang };
}

export const typeOf = (d: Design, partId: string) => d.parts.find((p) => p.id === partId)?.type ?? "";

export const netOf = (ctx: RuleContext, ref: PinRef): Net | undefined =>
  ctx.nets.find((n) => n.pins.some((p) => p.ref.part === ref.part && p.ref.pin === ref.pin));

/** A wire ends on this very pin. */
export const hasWire = (d: Design, ref: PinRef) =>
  d.wires.some((w) => [w.a, w.b].some((e) => e.part === ref.part && e.pin === ref.pin));

/** The board the part is already wired to, the only board, or the choice still to make. */
export function boardFor(d: Design, ctx: RuleContext, partId: string, asked?: string): { board: string | null; choose?: string[] } {
  const boards = d.parts.filter((p) => getPart(p.type)?.category === "Boards").map((p) => p.id);
  if (asked && boards.includes(asked)) return { board: asked };
  if (boards.length <= 1) return { board: boards[0] ?? null };
  const reached = boards.filter((b) =>
    ctx.nets.some(
      (n) =>
        n.pins.some((p) => p.ref.part === partId) &&
        // A shared ground says little; a signal or supply net says which board.
        n.pins.some((p) => p.ref.part === b && p.def.kind !== "ground"),
    ),
  );
  if (reached.length === 1) return { board: reached[0] };
  return { board: null, choose: boards };
}

/** The pins the plan sets out to wire: those the checks ask for, and those the part is of little use without. */
function wantedPins(ctx: RuleContext, partId: string): PinDef[] {
  const missing = missingPins(ctx, partId);
  const also = WORTH_WIRING[typeOf(ctx.design, partId)] ?? [];
  return [...missing, ...pinsOfPart(ctx, partId).filter((p) => also.includes(p.id) && !missing.includes(p) && !netOf(ctx, { part: partId, pin: p.id }))];
}

/** The level most of the board's pins work at. */
export function boardLevel(ctx: RuleContext, board: string): number | undefined {
  const count = new Map<number, number>();
  for (const p of pinsOfPart(ctx, board))
    if (p.kind === "io" && p.logic && "value" in p.logic) count.set(p.logic.value, (count.get(p.logic.value) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Supply pins that give a voltage this pin takes: the board's own rails first
 * (the one at the board's logic level before the others, so the part's signals
 * match the board's), then the design's batteries, converters and supplies.
 */
function supplyPlaces(ctx: RuleContext, partId: string, board: string | null, pin: PinDef): PinRef[] {
  const level = board ? boardLevel(ctx, board) : undefined;
  const forLoads = feedsLoads(ctx, partId, pin);
  const out: { ref: PinRef; rank: number }[] = [];
  ctx.design.parts.forEach((placed, order) => {
    if (placed.id === partId) return;
    const def = getPart(placed.type);
    if (!def) return;
    const own = placed.id === board;
    if (!own && def.category !== "Power") return;
    // Motors and servos are never run from a board's own rail by this plan.
    if (own && forLoads) return;
    // A gauge's Bat measures a cell: only a battery will do, never a rail that merely fits its range (R205).
    if (pin.cellOnly && !(def.alwaysPowered && !def.mains)) return;
    for (const p of pinsOfPart(ctx, placed.id)) {
      if (!isSource(p) || !fits(p, pin.minInVolts, pin.maxInVolts)) continue;
      const volts = p.volts?.value ?? p.maxVolts?.value ?? 0;
      const rank = own ? (level !== undefined ? Math.abs(volts - level) : 0) : 1000 + order;
      out.push({ ref: { part: placed.id, pin: p.id }, rank });
    }
  });
  return out.sort((a, b) => a.rank - b.rank).map((x) => x.ref);
}

/**
 * This power pin is what the part's motors or its servo sockets run from (a
 * driver's motor supply, the bus servo adapter's DC+): a driver output draws
 * from it, or it is tied to a socket's power line.
 */
export function feedsLoads(ctx: RuleContext, partId: string, pin: PinDef): boolean {
  const pins = pinsOfPart(ctx, partId);
  if (pins.some((q) => q.kind === "motor-out" && q.drawsFrom?.pins.includes(pin.id))) return true;
  const group = getPart(typeOf(ctx.design, partId))?.ties?.find((g) => g.includes(pin.id)) ?? [];
  return group.some((id) => pins.find((q) => q.id === id)?.port);
}

/** Ground pins to wire a ground to: the board's (a free one first), else the grounds of `others`. */
export function groundPlaces(ctx: RuleContext, board: string | null, others: string[]): PinRef[] {
  const of = (part: string) => {
    const pins = pinsOfPart(ctx, part).filter((p) => p.kind === "ground" && !p.port);
    const free = pins.filter((p) => !hasWire(ctx.design, { part, pin: p.id }));
    return [...free, ...pins.filter((p) => !free.includes(p))].map((p) => ({ part, pin: p.id }));
  };
  return (board ? of(board) : others.flatMap(of)).slice(0, PLACES);
}

/** The capabilities the board pin for this signal pin must have. */
function capsFor(pin: PinDef): Capability[] {
  const caps = [...(pin.needs ?? [])];
  // The board drives a part's input, so the pin must be able to.
  if (pin.kind === "input" && !caps.includes("out") && !caps.some((c) => SHARED.includes(c) || c === "uart-tx" || c === "uart-rx"))
    caps.push("out");
  if (pin.kind === "output" && pin.analogOut && !caps.includes("analog")) caps.push("analog");
  return caps;
}

/**
 * Board pins for a signal pin, best first. A bus line (I²C, SPI) may share a
 * pin that already carries it, so wired pins with the capability come first;
 * anything else takes a free pin in `rankedFreePins`' order. For I²C the
 * clock follows the data line's bus (the nth SCL pin with the nth SDA pin),
 * on the boards with more than one; `mateAt` says which board pin that line is
 * on when it reaches the board through a level shifter and shares no net with it.
 */
export function signalPlaces(ctx: RuleContext, partId: string, board: string, pin: PinDef, mateAt?: string): PinRef[] {
  const caps = capsFor(pin);
  const ranked = rankedFreePins(ctx, board, caps);
  let pins = ranked;
  const type = typeOf(ctx.design, board);
  const line = pin.needs?.length ? null : serialLine(pin);
  if (line && !SOFT_SERIAL_BOARDS.includes(type)) {
    // A port's two lines go together: once one is wired, its mate on the same port comes first.
    const port = pinsOfPart(ctx, partId)
      .filter((p) => p.id !== pin.id && serialLine(p))
      .flatMap((p) => netOf(ctx, { part: partId, pin: p.id })?.pins ?? [])
      .find((q) => q.ref.part === board);
    const at = port && serialPortOf(type, port.ref.pin)?.port;
    const apart = (p: PinDef) => Number(at !== undefined && serialPortOf(type, p.id)?.port !== at);
    pins = rankedFreePins(ctx, board, [line === "tx" ? "uart-rx" : "uart-tx"])
      .filter((p) => !usbSerialPins(type).includes(p.id))
      .sort((a, b) => apart(a) - apart(b));
  }
  if (caps.some((c) => SHARED.includes(c))) {
    // A pin with another signal on it (a chip select, an LED) is not the bus's to share.
    const other = (p: PinDef) =>
      netOf(ctx, { part: board, pin: p.id })?.pins.some((q) => isSignal(q.def) && !caps.some((c) => SHARED.includes(c) && q.def.needs?.includes(c)));
    const fixed = pinsOfPart(ctx, board).filter((p) => p.kind === "io" && caps.every((c) => p.caps?.includes(c)) && !other(p));
    pins = [...fixed, ...ranked.filter((p) => !fixed.includes(p))];
    const wire = caps.find((c) => I2C.includes(c));
    if (wire) {
      const other: Capability = wire === "i2c-sda" ? "i2c-scl" : "i2c-sda";
      const mate = pinsOfPart(ctx, partId).find((p) => p.needs?.includes(other));
      const mateNet = mate && netOf(ctx, { part: partId, pin: mate.id });
      const mates = pinsOfPart(ctx, board).filter((p) => p.kind === "io" && p.caps?.includes(other));
      const at = mates.findIndex((p) => p.id === mateAt || mateNet?.pins.some((q) => q.ref.part === board && q.ref.pin === p.id));
      if (at >= 0 && fixed[at]) pins = [fixed[at], ...pins.filter((p) => p !== fixed[at])];
    }
  }
  // A line that is only ever pulled low (a knob's or a stick's push switch, with no level of its own) needs the board
  // pin's own pull-up. An encoder motor's maker doesn't say what its outputs are, so they go where either kind works.
  if (pin.kind === "output" && !pin.analogOut && (!pin.logic || WORTH_WIRING[typeOf(ctx.design, partId)]?.includes(pin.id))) {
    const led = (p: PinDef) => Number(LED_PIN[type] === p.id);
    pins = pins.filter((p) => !p.noInternalPull).sort((a, b) => led(a) - led(b));
  }
  const from = DRIVEN_FROM[typeOf(ctx.design, partId)];
  const best = (from?.pin === pin.id && from.boards[type]) || [];
  return pins
    .filter((p) => p.group !== MCU_GROUP)
    .sort((a, b) => Number(best.includes(b.id)) - Number(best.includes(a.id)))
    .map((p) => ({ part: board, pin: p.id }));
}
/** The pin with the board's own LED on it, which a weak pull-up may not lift: last for a line that needs one. */
const LED_PIN: Readonly<Record<string, string>> = { "arduino-uno-r3": "d13", "arduino-nano": "d13", "arduino-mega-2560-r3": "d13" };

/**
 * Add one wire and ask the checks. Kept when they say nothing the design did
 * not have before, apart from the part's own to-finish note (it changes as
 * pins are wired) and the short-runtime note (a note, not a fault). A wire to
 * a supply's + (`halfway`) may also leave the way back to it open for the
 * moment (R217): `attempt` joins the grounds next, and takes both wires out
 * again if they can't be.
 */
const openReturn = (a: string, b: string) => [warningId("unfinished", [a]), warningId("unfinished", [b]), warningId("missing-ground", [a, b])];

function tryWire(s: State, partId: string, lang: Lang, from: PinRef, to: PinRef, bridge = false, halfway = false): { next: State } | { turnedDown: Warning | null } {
  const r = addWire(s.design, from, to);
  if (!r.wireId) return { turnedDown: null };
  const after = runChecks(r.design, lang);
  const had = new Set(s.warnings.map((w) => w.id));
  const own = warningId("unfinished", [partId]);
  const open = halfway ? openReturn(from.part, to.part) : [];
  const fresh = after.filter((w) => !had.has(w.id) && w.id !== own && !open.includes(w.id) && w.rule !== "short-runtime");
  if (fresh.length) return { turnedDown: fresh[0] };
  const wire: PlannedWire = bridge ? { id: r.wireId, from, to, bridge: true } : { id: r.wireId, from, to };
  return { next: { ...s, design: r.design, warnings: after, ctx: contextOf(r.design, lang), wires: [...s.wires, wire] } };
}

const leave = (s: State, pin: string, why: LeftPin["why"], turnedDown: Warning | null = null): State => ({
  ...s,
  left: [...s.left, { pin, why, turnedDown }],
});

/**
 * Wire `from` to the first place the checks accept; otherwise leave the pin,
 * with the check that turned its first (best) place down, or `none` when
 * there was no place to try. PLACES are tried, and the rest only while what
 * turns them down is what the board pin itself can do (a Mega's D22 can't
 * receive serial, its D10 can): a voltage or a current is the same on them all.
 */
function place(s: State, partId: string, lang: Lang, from: PinRef, places: PinRef[], none: LeftPin["why"], halfway = false): State {
  let reason: Warning | null = null;
  for (const [i, to] of places.entries()) {
    if (i >= PLACES && reason?.rule !== "pin-capability") break;
    const r = tryWire(s, partId, lang, from, to, false, halfway);
    if ("next" in r) return r.next;
    if (i === 0) reason = r.turnedDown;
  }
  return reason ? leave(s, from.pin, "check", reason) : leave(s, from.pin, none);
}

/**
 * A part's two I²C lines. When another part on the bus answers at the same
 * address (R218), the part's address pin is wired to free it, or it goes to
 * the board's other bus; when neither can be, both lines are left with the
 * check's own words, rather than one of them wired.
 */
function placeBus(s: State, partId: string, lang: Lang, board: string, a: PinDef, b: PinDef): State {
  const wireBoth = (from: State): State => {
    let st = from;
    for (const p of [a, b]) {
      st = place(st, partId, lang, { part: partId, pin: p.id }, signalPlaces(st.ctx, partId, board, p), "no-pin");
    }
    return st;
  };
  // What the two lines would say on the bus the part would share.
  const one = signalPlaces(s.ctx, partId, board, a)[0];
  const first = one && addWire(s.design, { part: partId, pin: a.id }, one);
  const firstCtx = first?.wireId ? contextOf(first.design, lang) : null;
  const two = firstCtx && signalPlaces(firstCtx, partId, board, b)[0];
  const both = first?.wireId && two ? addWire(first.design, { part: partId, pin: b.id }, two) : null;
  const clash = both?.wireId ? addressClashes(contextOf(both.design, lang)).find((c) => c.parts.includes(partId)) : undefined;
  if (!clash || !both) return wireBoth(s);
  const turned = runChecks(both.design, lang).find((w) => w.id === addressClashId(clash.parts)) ?? null;

  const x: AddressFix = clash.fix;
  if (x.part === partId && x.how === "pin") {
    const r = tryWire(s, partId, lang, { part: partId, pin: x.pin }, x.to);
    if ("next" in r) {
      const done = wireBoth(r.next);
      if (done.left.length === s.left.length) return done;
    }
  }
  if (x.part === partId && x.how === "hold") {
    for (const to of signalPlaces(s.ctx, partId, board, pinsOfPart(s.ctx, partId).find((p) => p.id === x.pin)!).slice(0, PLACES)) {
      const r = tryWire(s, partId, lang, { part: partId, pin: x.pin }, to);
      if (!("next" in r)) continue;
      const done = wireBoth(r.next);
      if (done.left.length === s.left.length) return done;
      break;
    }
  }
  if (x.part === partId && x.how === "bus") {
    const [sda, scl] = [a, b].map((p) => ({ part: board, pin: p.needs!.includes("i2c-sda") ? x.sda : x.scl }));
    const r = tryWire(s, partId, lang, { part: partId, pin: a.id }, sda);
    const t = "next" in r ? tryWire(r.next, partId, lang, { part: partId, pin: b.id }, scl) : r;
    if ("next" in t) return t.next;
  }
  return leave(leave(s, a.id, "check", turned), b.id, "check", turned);
}

/** After a supply is wired in: join its ground to the board's when they are not joined yet. */
function bridgeGround(s: State, partId: string, lang: Lang, supply: string, board: string | null): State {
  if (!board || supply === board) return s;
  const grounds = pinsOfPart(s.ctx, supply).filter((p) => p.kind === "ground" && !p.port);
  if (!grounds.length) return s;
  const joined = grounds.some((g) =>
    netOf(s.ctx, { part: supply, pin: g.id })?.pins.some((p) => p.ref.part === board && p.def.kind === "ground"),
  );
  if (joined) return s;
  // A cell on a TP4056: the module's protection sits between B− and OUT− (R202), so joining the cell's − to the
  // board's ground would bypass it. The board's ground comes from OUT−.
  if (grounds.some((g) => netOf(s.ctx, { part: supply, pin: g.id })?.pins.some((p) => p.partType === "tp4056-module" && p.def.id === "b_minus"))) return s;
  for (const to of groundPlaces(s.ctx, board, [])) {
    const r = tryWire(s, partId, lang, { part: supply, pin: grounds[0].id }, to, true);
    if ("next" in r) return r.next;
  }
  return s;
}

/** A motor's windings onto free channels of a driver that turns that kind of motor. */
function wireMotor(s: State, partId: string, lang: Lang): State {
  const motor = MOTOR_WINDINGS[typeOf(s.design, partId)];
  const terminals = pinsOfPart(s.ctx, partId).filter((p) => p.kind === "motor-in");
  if (!terminals.length) return s;
  const leaveAll = (why: LeftPin["why"]): State =>
    terminals.filter((t) => !hasWire(s.design, { part: partId, pin: t.id })).reduce((st, t) => leave(st, t.id, why), s);
  // A motor that is partly wired, or that this table does not know, is the maker's to finish.
  if (!motor || terminals.some((t) => hasWire(s.design, { part: partId, pin: t.id }))) return leaveAll("yours");
  for (const driver of s.design.parts) {
    const table = DRIVER_CHANNELS[driver.type];
    if (!table || table.drives !== motor.kind) continue;
    const free = table.channels.filter((ch) => ch.every((pin) => !hasWire(s.design, { part: driver.id, pin })));
    if (free.length < motor.windings.length) continue;
    let st: State | null = s;
    for (const [i, winding] of motor.windings.entries()) {
      for (const [j, terminal] of winding.entries()) {
        const r: { next: State } | { turnedDown: Warning | null } = tryWire(st!, partId, lang, { part: partId, pin: terminal }, { part: driver.id, pin: free[i][j] });
        st = "next" in r ? r.next : null;
        if (!st) break;
      }
      if (!st) break;
    }
    if (st) return st; // the whole motor, or none of it
  }
  return leaveAll("no-driver");
}

/** A push button or limit switch on its own: one side to a board pin, the far side to ground. */
function wireSwitch(s: State, partId: string, lang: Lang, board: string): State {
  const def = getPart(typeOf(s.design, partId));
  const pins = pinsOfPart(s.ctx, partId);
  if (!def || !pins.length || pins.some((p) => p.kind !== "contact")) return s;
  if (pins.some((p) => hasWire(s.design, { part: partId, pin: p.id }))) return s; // already begun: the maker's
  const pair = switchPairs(def).find((p) => p.when === "pressed");
  if (!pair) return s;
  // Both wires or neither: a board pin with no pull-up is only found out once
  // the far side is on ground (rule 8), so the pair is tried together.
  let reason: Warning | null = null;
  for (const [i, pin] of rankedFreePins(s.ctx, board, []).slice(0, PLACES).entries()) {
    const a = tryWire(s, partId, lang, { part: partId, pin: pair.a }, { part: board, pin: pin.id });
    if (!("next" in a)) {
      if (i === 0) reason = a.turnedDown;
      continue;
    }
    for (const ground of groundPlaces(a.next.ctx, board, [])) {
      const b = tryWire(a.next, partId, lang, { part: partId, pin: pair.b }, ground);
      if ("next" in b) return b.next;
      if (i === 0 && !reason) reason = b.turnedDown;
    }
  }
  return reason ? leave(s, pair.a, "check", reason) : leave(s, pair.a, "no-pin");
}

/** One whole try with the given supply for each power pin (by pin id). */
function attempt(start: State, partId: string, lang: Lang, board: string | null, feeds: PinDef[], choice: Map<string, PinRef>): State {
  let s = start;
  const done = new Set<string>();
  const missing = () => wantedPins(s.ctx, partId).filter((p) => !done.has(p.id));

  // Grounds first, so that no signal is ever wired before the grounds are common.
  if (board) for (const g of missing().filter((p) => p.kind === "ground")) {
    done.add(g.id);
    if (wantedPins(s.ctx, partId).some((p) => p.id === g.id)) s = place(s, partId, lang, { part: partId, pin: g.id }, groundPlaces(s.ctx, board, []), "no-pin");
  }

  // Power: the chosen supply for each pin, then its ground joined to the board's.
  const supplies: string[] = [];
  for (const f of feeds) {
    done.add(f.id);
    if (!wantedPins(s.ctx, partId).some((p) => p.id === f.id)) continue; // tied to a pin just wired
    const to = choice.get(f.id);
    if (!to) {
      s = leave(s, f.id, feedsLoads(s.ctx, partId, f) ? "load-supply" : "no-supply");
      continue;
    }
    const before = s;
    s = place(s, partId, lang, { part: partId, pin: f.id }, [to], "no-supply", true);
    if (s.wires.length > before.wires.length) {
      s = bridgeGround(s, partId, lang, to.part, board);
      const had = new Set(before.warnings.map((w) => w.id));
      // Without a board the part's own ground is wired to the supply's below, so only a board's design is judged here.
      const open = board ? s.warnings.find((w) => !had.has(w.id) && openReturn(partId, to.part).slice(1).includes(w.id)) : undefined;
      if (open) s = leave(before, f.id, "check", open);
      else supplies.push(to.part);
    }
  }

  // With no board, the part's grounds go to its supply's.
  if (!board) for (const g of missing().filter((p) => p.kind === "ground")) {
    done.add(g.id);
    if (wantedPins(s.ctx, partId).some((p) => p.id === g.id)) s = place(s, partId, lang, { part: partId, pin: g.id }, groundPlaces(s.ctx, null, supplies), "no-supply");
  }

  // Signals: the bus lines first, which only a few pins can carry, then the rest, each in the definition's order.
  const onBus = (p: PinDef) => Number(!p.needs?.some((c) => SHARED.includes(c)));
  for (const p of missing().filter(isSignal).sort((a, b) => onBus(a) - onBus(b))) {
    if (done.has(p.id)) continue; // a bus line placed with its mate
    done.add(p.id);
    if (!wantedPins(s.ctx, partId).some((q) => q.id === p.id)) continue;
    const places = !board ? [] : GROUND_WHEN_UNUSED[typeOf(s.design, partId)]?.includes(p.id) ? groundPlaces(s.ctx, board, []) : [...ownHigh(s.ctx, partId, p), ...signalPlaces(s.ctx, partId, board, p)];
    // The part's two bus lines are placed together, so that a clash of addresses never leaves half a bus (R218).
    if (board && p.needs?.some((c) => I2C.includes(c))) {
      const mate = missing().find((q) => q.needs?.some((c) => I2C.includes(c)));
      if (mate) {
        done.add(mate.id);
        s = placeBus(s, partId, lang, board, p, mate);
        continue;
      }
    }
    s = place(s, partId, lang, { part: partId, pin: p.id }, places, "no-pin");
  }

  s = wireMotor(s, partId, lang);
  if (board) s = wireSwitch(s, partId, lang, board);

  // Anything required that no step above takes (a level shifter's channels).
  const taken = new Set([...s.left.map((l) => l.pin), ...pinsOfPart(s.ctx, partId).filter((p) => p.kind === "motor-in").map((p) => p.id)]);
  for (const p of wantedPins(s.ctx, partId)) if (!taken.has(p.id)) s = leave(s, p.id, "yours");
  return s;
}

/**
 * For an input its maker lets sit on a supply (`tieHigh`), the part's own power output at or under that
 * figure, tried before any board pin: the ILI9341 breakout's IM1-IM3 on its 3Vo, as Adafruit wires them
 * (R202), rather than three board pins set high in code.
 */
function ownHigh(ctx: RuleContext, partId: string, p: PinDef): PinRef[] {
  const most = p.tieHigh?.maxVolts.value;
  if (most === undefined) return [];
  return pinsOfPart(ctx, partId)
    .filter((q) => q.kind === "power-out" && q.volts && q.volts.value <= most)
    .map((q) => ({ part: partId, pin: q.id }));
}

export const stillSaid = (s: State, partId: string) => s.warnings.filter((w) => blocks(w) && w.parts.includes(partId));

/** Every way to pick one supply per power pin, the most preferred first, at most SUPPLY_CHOICES. */
function supplyChoices(feeds: PinDef[], places: Map<string, PinRef[]>): Map<string, PinRef>[] {
  let all: Map<string, PinRef>[] = [new Map()];
  for (const f of feeds) {
    const options = places.get(f.id) ?? [];
    if (!options.length) continue;
    all = all.flatMap((m) => options.map((o) => new Map(m).set(f.id, o)));
  }
  return all.slice(0, SUPPLY_CHOICES);
}

/**
 * The plan for one placed part: the wires to add, what is left and why. The
 * words of any warning in it are in `lang`; the wires are the same in every
 * language.
 */
export function planConnection(design: Design, partId: string, options: ConnectOptions = {}): ConnectResult {
  const lang = options.lang ?? "en";
  const placed = design.parts.find((p) => p.id === partId);
  const def = placed && getPart(placed.type);
  if (!placed || !def) return { ok: false, reason: "no-part" };
  if (def.category === "Boards") return { ok: false, reason: "board" };
  if (def.category === "Power") return { ok: false, reason: "supply" };

  const ctx = contextOf(design, lang);
  if (pinsOfPart(ctx, partId).some((p) => p.kind === "shifted")) return { ok: false, reason: "between" };
  const warnings = runChecks(design, lang);
  const start: State = { design, warnings, ctx, wires: [], left: [] };
  const pins = pinsOfPart(ctx, partId).filter((p) => !p.port);
  const missing = wantedPins(ctx, partId);
  const contactsOnly = pins.length > 0 && pins.every((p) => p.kind === "contact");
  const openSwitch = contactsOnly && !pins.some((p) => hasWire(design, { part: partId, pin: p.id }));

  if (!missing.length && !openSwitch) {
    if (!pins.some((p) => p.required) && !contactsOnly) return { ok: false, reason: "cables" };
    return { ok: false, reason: "done" };
  }

  const needsBoard = openSwitch || missing.some(isSignal);
  const { board, choose } = boardFor(design, ctx, partId, options.board);
  if (needsBoard && !board) return choose ? { ok: false, reason: "which-board", boards: choose } : { ok: false, reason: "no-board" };

  const feeds = missing.filter(isFeed);
  const places = new Map(
    feeds.map((f) => {
      const from = options.feeds?.[f.id];
      return [f.id, supplyPlaces(ctx, partId, board, f).filter((p) => !from || p.part === from).slice(0, PLACES)];
    }),
  );

  let best: State | null = null;
  const score = (s: State) => [s.left.length, stillSaid(s, partId).length, -s.wires.length];
  const better = (a: State, b: State) => {
    const x = score(a), y = score(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i];
    return false;
  };
  for (const choice of supplyChoices(feeds, places)) {
    const s = attempt(start, partId, lang, board, feeds, choice);
    if (!best || better(s, best)) best = s;
    if (!s.left.length && !stillSaid(s, partId).length) break;
  }
  const end = best ?? start;
  const remaining = stillSaid(end, partId);
  const optional = pinsOfPart(end.ctx, partId)
    .filter((p) => isSignal(p) && !p.required && !p.port && !netOf(end.ctx, { part: partId, pin: p.id }))
    .map((p) => p.id);
  return {
    ok: true,
    part: partId,
    board,
    wires: end.wires,
    added: [],
    left: end.left,
    optional,
    remaining,
    complete: !end.left.length && !remaining.length,
    design: end.design,
  };
}

/** Whether the part's card should offer the button at all: cheap, no checks run. */
export function canConnect(design: Design, partId: string): boolean {
  const placed = design.parts.find((p) => p.id === partId);
  const def = placed && getPart(placed.type);
  if (!placed || !def || def.category === "Boards" || def.category === "Power") return false;
  const ctx = contextOf(design, "en");
  const pins = pinsOfPart(ctx, partId).filter((p) => !p.port);
  if (pins.some((p) => p.kind === "shifted")) return false;
  if (wantedPins(ctx, partId).length) return true;
  return pins.length > 0 && pins.every((p) => p.kind === "contact") && !pins.some((p) => hasWire(design, { part: partId, pin: p.id }));
}

