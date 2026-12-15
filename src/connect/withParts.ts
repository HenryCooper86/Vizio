// "Connect it for me", with the parts the wiring needs (R185). Some parts
// can't be finished from the design as it is: a 5 V Echo needs a level shifter
// before a 3.3 V board, a servo needs a battery, a motor needs a driver. This
// places the missing part, wires it, and asks the checks about the whole.
//
// It is the same generate and test as plan.ts, one step up: each candidate is
// a set of parts to add, planned with `planConnection`, and kept only when
// `runChecks` says nothing about the finished design that it did not say about
// the maker's, and nothing at all about a part that was added. What it can add
// is a short list: one level shifter, one supply, one motor driver. When no
// candidate finishes the part, the plain plan stands, with its reasons.

import { addPart, addWire, setSetting } from "../design/commands";
import { MAX_PARTS, type Design, type PinRef } from "../design/types";
import { runChecks, type Warning } from "../checks";
import { blocks, readyParts } from "../checks/ready";
import { fits, pinsOfPart, warningId } from "../checks/rules/shared";
import type { RuleContext } from "../checks/types";
import type { Lang } from "../i18n/lang";
import type { PinDef } from "../parts/types";
import { spotFor } from "../ui/spot";
import { DRIVER_CHANNELS, MOTOR_WINDINGS } from "./channels";
import {
  boardLevel,
  contextOf,
  feedsLoads,
  groundPlaces,
  hasWire,
  isFeed,
  netOf,
  planConnection,
  signalPlaces,
  stillSaid,
  typeOf,
  type ConnectOptions,
  type ConnectPlan,
  type ConnectResult,
  type LeftPin,
  type PlannedWire,
} from "./plan";

const SHIFTER = "level-shifter-bss138";
const SHIFTER_CHANNELS = [1, 2, 3, 4];

type Supply = { type: string; settings?: Record<string, string> };
const NIMH = { cells: "nimh" };

/**
 * The supplies offered, the smallest first: what a maker is likeliest to have,
 * and the lowest voltage a motor can meet. A pack's cells are part of the
 * choice: four alkaline cells give 6 V and four NiMH cells 4.8 V.
 */
const BATTERIES: readonly Supply[] = [
  { type: "aa-pack-4" },
  { type: "aa-pack-4", settings: NIMH },
  { type: "aa-pack-6" },
  { type: "aa-pack-6", settings: NIMH },
  { type: "lipo-2s" },
  { type: "lipo-3s" },
  // Last: only a pin that nothing above fits is run from it (a fuel gauge's Bat, 2.5 V to 4.5 V; R205).
  { type: "lipo-1s" },
];
const TWELVE_VOLTS: Supply = { type: "power-supply-12v-5a" };

/** A stepper's driver and the bus servos run at 12 V, so they are offered that first; everything else a battery. */
function suppliesFor(type: string): readonly Supply[] {
  const at12 = type === "bus-servo-adapter" || DRIVER_CHANNELS[type]?.drives === "stepper";
  return at12 ? [TWELVE_VOLTS, ...BATTERIES] : [...BATTERIES, TWELVE_VOLTS];
}

/** Drivers in the order they are offered for a motor: the two for small motors at a few volts, then the L298N. */
const DRIVER_ORDER: Record<"dc" | "stepper", readonly string[]> = {
  dc: ["tb6612fng", "drv8833", "l298n"],
  stepper: ["a4988", "drv8825"],
};

/** Place a part clear of everything, beside `near`; null when the design is full. */
function placed(d: Design, type: string, near: string, settings: Record<string, string> = {}): { design: Design; id: string } | null {
  if (d.parts.length >= MAX_PARTS) return null;
  const r = addPart(d, type, spotFor(d, type, d.parts.find((p) => p.id === near)));
  if (!r.partId) return null;
  let design = r.design;
  for (const [key, value] of Object.entries(settings)) design = setSetting(design, r.partId, key, value);
  return { design, id: r.partId };
}

/** Warnings the design did not have before. The part's own to-finish note changes as pins are wired, so it is judged apart. */
const fresh = (after: Warning[], had: ReadonlySet<string>, partId: string) =>
  after.filter((w) => !had.has(w.id) && w.id !== warningId("unfinished", [partId]));

/** A power source pin of a part, and the volts it gives. */
type Rail = { ref: PinRef; volts: number };
function railsOf(ctx: RuleContext, part: string): Rail[] {
  return pinsOfPart(ctx, part).flatMap((p) => {
    const volts = p.volts?.value;
    return !p.port && volts !== undefined && (p.kind === "power-out" || p.kind === "power-rail") ? [{ ref: { part, pin: p.id }, volts }] : [];
  });
}

/** What a part's signal pin works at, and the supply pin that level comes from when the part runs from one. */
function signalLevel(ctx: RuleContext, partId: string, pin: PinDef): { volts: number; from: PinRef | null } | null {
  const fed = (id: string): Rail | null => {
    const net = netOf(ctx, { part: partId, pin: id });
    for (const p of net?.pins ?? []) {
      if (p.ref.part === partId) continue;
      const rail = railsOf(ctx, p.ref.part).find((r) => r.ref.pin === p.ref.pin);
      if (rail) return rail;
    }
    return null;
  };
  if (!pin.logic) return null;
  if ("followsPin" in pin.logic) {
    const rail = fed(pin.logic.followsPin);
    return rail && { volts: rail.volts, from: rail.ref };
  }
  const own = pinsOfPart(ctx, partId).filter(isFeed).map((p) => fed(p.id)).find((r) => r !== null) ?? null;
  return { volts: pin.logic.value, from: own && Math.abs(own.volts - pin.logic.value) <= 0.5 ? own.ref : null };
}

/**
 * Carry the signals a voltage check turned down through one level shifter:
 * each takes a channel, with the higher-voltage end on HV. HV and LV are
 * powered from the rails the two ends already work at. All of them or none.
 */
function shifted(plan: ConnectPlan, lang: Lang): Design | null {
  const { part: partId, board } = plan;
  const turned = plan.left.filter((l) => l.why === "check" && l.turnedDown?.rule === "voltage-mismatch");
  if (!board || !turned.length || turned.length > SHIFTER_CHANNELS.length) return null;
  const ctx = contextOf(plan.design, lang);
  const pins = turned.map((l) => pinsOfPart(ctx, partId).find((p) => p.id === l.pin));
  if (!pins.every((p): p is PinDef => p !== undefined && (p.kind === "input" || p.kind === "output"))) return null;

  const level = boardLevel(ctx, board);
  const ends = pins.map((p) => signalLevel(ctx, partId, p));
  const end = ends[0];
  if (level === undefined || !end || ends.some((e) => e?.volts !== end.volts) || end.volts === level) return null;
  const rail = (volts: number) => railsOf(ctx, board).find((r) => Math.abs(r.volts - volts) < 0.05)?.ref ?? null;
  const partRail = end.from ?? rail(end.volts);
  const boardRail = rail(level);
  if (!partRail || !boardRail) return null;

  const add = placed(plan.design, SHIFTER, board);
  if (!add) return null;
  const onHv = end.volts > level;
  const side = { part: onHv ? "hv" : "lv", board: onHv ? "lv" : "hv" };
  let d = add.design;
  const wire = (from: PinRef, to: PinRef): boolean => {
    const r = addWire(d, from, to);
    d = r.design;
    return r.wireId !== null;
  };
  const ground = groundPlaces(contextOf(d, lang), board, [])[0];
  if (!ground || !wire({ part: add.id, pin: "gnd1" }, ground)) return null;
  if (!wire({ part: add.id, pin: side.part }, partRail) || !wire({ part: add.id, pin: side.board }, boardRail)) return null;

  // What the checks say before any signal is through; the shifter's own note goes once a channel is used.
  const had = new Set(runChecks(d, lang).map((w) => w.id));
  const quiet = (after: Design) => fresh(runChecks(after, lang), had, partId).every((w) => w.id === warningId("unfinished", [add.id]));
  let bus: string | undefined; // the board pin an I²C line went to, so its mate follows it
  for (const [i, pin] of pins.entries()) {
    const n = SHIFTER_CHANNELS[i];
    if (!wire({ part: partId, pin: pin.id }, { part: add.id, pin: `${side.part}${n}` })) return null;
    const before = d;
    let to: PinRef | undefined;
    for (const place of signalPlaces(contextOf(before, lang), partId, board, pin, bus)) {
      d = before;
      if (wire({ part: add.id, pin: `${side.board}${n}` }, place) && quiet(d)) {
        to = place;
        break;
      }
    }
    if (!to) return null;
    if (pin.needs?.some((c) => c === "i2c-sda" || c === "i2c-scl")) bus = to.pin;
  }
  return d;
}

/** The plain plan for the part in `d`, and through a level shifter where a voltage turned a signal down. */
function finish(d: Design, partId: string, options: ConnectOptions, lang: Lang): Design | null {
  const plan = planConnection(d, partId, options);
  if (!plan.ok) return plan.reason === "done" ? d : null;
  return plan.complete ? plan.design : shifted(plan, lang);
}

/** The pins a supply can feed, each to run from it and nothing else; null when it fits none. */
function fedBy(ctx: RuleContext, supply: string, pins: PinDef[]): Record<string, string> | null {
  const gives = pinsOfPart(ctx, supply).filter((p) => p.kind === "power-out");
  const fed = pins.filter((pin) => gives.some((g) => fits(g, pin.minInVolts, pin.maxInVolts)));
  return fed.length ? Object.fromEntries(fed.map((pin) => [pin.id, supply])) : null;
}

/** The design with the part wired once each candidate's parts are in, the likeliest first. */
function* candidates(design: Design, plan: ConnectPlan, options: ConnectOptions, lang: Lang): Generator<Design | null> {
  const { part: partId } = plan;
  const ctx = contextOf(design, lang);
  const why = (is: (l: LeftPin) => boolean) => plan.left.filter(is);

  // Only the signals' voltage is in the way.
  yield shifted(plan, lang);

  // A power pin has nothing to run from here.
  const hungry = why((l) => l.why === "load-supply" || l.why === "no-supply" || l.turnedDown?.rule === "too-much-current")
    .map((l) => pinsOfPart(ctx, partId).find((p) => p.id === l.pin))
    .filter((p): p is PinDef => p !== undefined && isFeed(p));
  if (hungry.length)
    for (const supply of suppliesFor(typeOf(design, partId))) {
      const add = placed(design, supply.type, partId, supply.settings);
      if (!add) return;
      const feeds = fedBy(contextOf(add.design, lang), add.id, hungry);
      if (feeds) yield finish(add.design, partId, { ...options, feeds }, lang);
    }

  // A motor with no driver: the driver first, with a supply when it needs one, then the motor on its outputs.
  const kind = MOTOR_WINDINGS[typeOf(design, partId)]?.kind;
  if (kind && why((l) => l.why === "no-driver").length) {
    const board = options.board ?? design.parts.find((p) => pinsOfPart(ctx, p.id).some((x) => x.kind === "io"))?.id;
    for (const type of DRIVER_ORDER[kind]) {
      const add = placed(design, type, board ?? partId);
      if (!add) return;
      const alone = finish(add.design, add.id, options, lang);
      if (alone) yield finish(alone, partId, options, lang);
      for (const supply of suppliesFor(type)) {
        const fed = placed(add.design, supply.type, add.id, supply.settings);
        if (!fed) return;
        const here = contextOf(fed.design, lang);
        const feeds = fedBy(here, fed.id, pinsOfPart(here, add.id).filter((p) => isFeed(p) && feedsLoads(here, add.id, p)));
        if (!feeds) continue;
        const driven = finish(fed.design, add.id, { ...options, feeds }, lang);
        if (driven) yield finish(driven, partId, options, lang);
      }
    }
  }
}

/**
 * The plan for one placed part, adding the parts it needs when the design
 * alone can't finish it. `added` names them; it is empty when nothing was
 * needed, or when nothing on the list would finish the part (the plain plan
 * stands then, with its reasons).
 */
export function planWithParts(design: Design, partId: string, options: ConnectOptions = {}): ConnectResult {
  const lang = options.lang ?? "en";
  const plain = planConnection(design, partId, options);
  if (!plain.ok || plain.complete) return plain;
  const had = new Set(runChecks(design, lang).map((w) => w.id));
  const was = { parts: new Set(design.parts.map((p) => p.id)), wires: new Set(design.wires.map((w) => w.id)) };

  let spare: ConnectPlan | null = null; // right but for a short battery life: kept while a better one is looked for
  for (const d of candidates(design, plain, options, lang)) {
    if (!d) continue;
    const said = runChecks(d, lang);
    const added = d.parts.filter((p) => !was.parts.has(p.id)).map((p) => p.id);
    const ctx = contextOf(d, lang);
    const state = { design: d, warnings: said, ctx, wires: [], left: [] };
    const news = fresh(said, had, partId);
    if (news.some(blocks) || stillSaid(state, partId).length) continue;
    const ready = readyParts(d, said);
    // Every added part is in use and powered; a battery is a source, with nothing for `readyParts` to power.
    if (!added.every((id) => ready.has(id) && pinsOfPart(ctx, id).some((p) => hasWire(d, { part: id, pin: p.id })))) continue;
    const kindOf = (ref: PinRef) => pinsOfPart(ctx, ref.part).find((p) => p.id === ref.pin)?.kind;
    const wires = d.wires
      .filter((w) => !was.wires.has(w.id))
      .map((w): PlannedWire => {
        const joins = w.a.part !== partId && w.b.part !== partId && kindOf(w.a) === "ground" && kindOf(w.b) === "ground";
        return { id: w.id, from: w.a, to: w.b, ...(joins ? { bridge: true as const } : {}) };
      });
    const plan: ConnectPlan = { ...plain, wires, added, left: [], remaining: [], complete: true, design: d };
    if (!news.length) return plan;
    spare ??= plan;
  }
  return spare ?? plain;
}
