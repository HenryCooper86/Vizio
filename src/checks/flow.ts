// Which way power and one-way signals run along each wire, for the diagram's
// "Show flow" animation. Direction comes only from the design's own data: when
// anything is uncertain the wire is left out of the map and stays still, since
// a wrong direction misleads as badly as wrong pin data.

import type { Design, Wire } from "../design/types";
import { getPart } from "../parts/catalog";
import type { PinDef, PinKind } from "../parts/types";
import { analyzePower, buildNets, pinKey } from "./nets";
import type { Net, NetPin } from "./nets";
import { switchPairs } from "./switches";

/** "forward": from the wire's `a` end to its `b` end, the way its route is drawn. */
export type Flow = "forward" | "backward";

// Any of these on a net keeps the whole net still: ground returns, two-way
// level-shifter channels, pins not meant for wiring, and H-bridge outputs
// whose direction reverses. Switch contacts are handled by running the map
// with the switches open and closed (see `compute`).
const STILL_NET_KINDS = new Set<PinKind>([
  "ground",
  "shifted",
  "reserved",
  "motor-out",
  "motor-in",
]);
const POWER_KINDS = new Set<PinKind>(["power-out", "power-rail", "power-in"]);

// I²C lines are two-way, but a part's SDA/SCL are typed `input` (for the
// level and capability checks), so the io → input rule would make the board
// pin their driver. Any sign of an I²C line keeps the net still: a part's
// pull-up, a need for an I²C pin, or an I²C label (the GY-521's aux XDA/XCL
// carry no other flag).
const I2C_NEEDS = new Set(["i2c-sda", "i2c-scl"]);
const I2C_LABELS = new Set(["SDA", "SCL", "XDA", "XCL"]);
export function isI2cPin(pin: PinDef): boolean {
  return (
    pin.pullUp === true ||
    (pin.needs ?? []).some((c) => I2C_NEEDS.has(c)) ||
    I2C_LABELS.has(pin.label)
  );
}
function isI2c(p: NetPin): boolean {
  return isI2cPin(p.def);
}

/** The pins of one part, if every pin given belongs to the same part. */
function onePart(pins: NetPin[]): NetPin[] | undefined {
  if (!pins.length) return undefined;
  const part = pins[0].ref.part;
  return pins.every((p) => p.ref.part === part) ? pins : undefined;
}

/**
 * The pins the net's flow starts from, or undefined when it has none or more
 * than one. Power: the live source pins, all on one part, on a net with no
 * output pin. Signal (no live source, no power pins): the output pins of one
 * part; or, with no output and at least one input, the io pins of one part.
 */
function starts(net: Net, sources: NetPin[] | undefined): NetPin[] | undefined {
  const of = (k: PinKind) => net.pins.filter((p) => p.def.kind === k);
  // An output on a supply fights it (power-wrong-place warns): no one way.
  if (sources) return of("output").length ? undefined : onePart(sources);
  // An unpowered power net has no signal driver to speak of.
  if (net.pins.some((p) => POWER_KINDS.has(p.def.kind))) return undefined;
  const outputs = of("output");
  if (outputs.length) return onePart(outputs);
  if (!of("input").length) return undefined;
  return onePart(of("io"));
}

/**
 * Hops from the start pins to every pin of the net, walking its wires (one hop
 * each) and its parts' tie groups (no hop: tied pins are one conductor).
 */
function distances(
  net: Net,
  wires: Wire[],
  start: NetPin[],
): Map<string, number> {
  const inNet = new Set(net.pins.map((p) => pinKey(p.ref)));
  const edges = new Map<string, { to: string; w: number }[]>();
  const add = (from: string, to: string, w: number) => {
    const list = edges.get(from);
    if (list) list.push({ to, w });
    else edges.set(from, [{ to, w }]);
  };
  const link = (a: string, b: string, w: number) => {
    if (!inNet.has(a) || !inNet.has(b)) return;
    add(a, b, w);
    add(b, a, w);
  };
  for (const wire of wires) link(pinKey(wire.a), pinKey(wire.b), 1);
  const parts = new Map(net.pins.map((p) => [p.ref.part, p.partType]));
  for (const [part, type] of parts)
    for (const group of getPart(type)?.ties ?? []) {
      // Only the tied pins on this net: an idle port line is on none.
      const keys = group
        .map((pin) => pinKey({ part, pin }))
        .filter((k) => inNet.has(k));
      for (let i = 1; i < keys.length; i++) link(keys[0], keys[i], 0);
    }

  // 0-1 breadth-first search.
  const dist = new Map<string, number>();
  const queue: string[] = [];
  for (const p of start) {
    dist.set(pinKey(p.ref), 0);
    queue.push(pinKey(p.ref));
  }
  while (queue.length) {
    const at = queue.shift()!;
    const here = dist.get(at)!;
    for (const { to, w } of edges.get(at) ?? []) {
      const there = here + w;
      if (there >= (dist.get(to) ?? Infinity)) continue;
      dist.set(to, there);
      if (w === 0) queue.unshift(to);
      else queue.push(to);
    }
  }
  return dist;
}

/** The flow map of the design as its wires stand, every switch open. */
function flowOf(d: Design): Map<string, Flow> {
  const out = new Map<string, Flow>();
  const nets = buildNets(d);
  const { netVolts } = analyzePower(d, nets);
  const cableIds = new Set(d.cables.map((c) => c.id));
  const wireById = new Map(d.wires.map((w) => [w.id, w]));
  for (const net of nets) {
    // A cable's lines can't be followed wire by wire.
    if (net.wireIds.some((id) => cableIds.has(id))) continue;
    if (net.pins.some((p) => STILL_NET_KINDS.has(p.def.kind) || isI2c(p)))
      continue;
    const start = starts(net, netVolts.get(net.id)?.sources);
    if (!start) continue;
    // With no cable on the net, every id in wireIds is a wire.
    const wires = net.wireIds.map((id) => wireById.get(id)!);
    for (const [id, flow] of runsFrom(net, wires, start)) out.set(id, flow);
  }
  return out;
}

/**
 * Which way each of a net's wires runs away from the start pins, by hops.
 * Left out: a wire whose ends are equally far from the start (a loop's
 * middle), a wire an end of which the walk never reaches, and a switch's own
 * wires, since whether anything runs through them depends on a switch state.
 * Shared with the live wires (src/sim/liveWires.ts), which start a motor's
 * current at the H-bridge terminal that drives it.
 */
export function runsFrom(net: Net, wires: Wire[], start: NetPin[]): Map<string, Flow> {
  const out = new Map<string, Flow>();
  const dist = distances(net, wires, start);
  const contacts = new Set(
    net.pins
      .filter((p) => p.def.kind === "contact")
      .map((p) => pinKey(p.ref)),
  );
  for (const w of wires) {
    if (contacts.has(pinKey(w.a)) || contacts.has(pinKey(w.b))) continue;
    const da = dist.get(pinKey(w.a));
    const db = dist.get(pinKey(w.b));
    if (da === undefined || db === undefined || da === db) continue;
    out.set(w.id, da < db ? "forward" : "backward");
  }
  return out;
}

/**
 * The design with every switch closed: one extra wire per switch pair of each
 * part. A relay's COM then joins both NO and NC, which is no real state, but
 * it can only merge more nets, so it errs toward still. Undefined when the
 * design has no part with a switch.
 */
function closed(d: Design): Design | undefined {
  const taken = new Set([...d.wires, ...d.cables].map((w) => w.id));
  const extra: Wire[] = [];
  for (const part of d.parts) {
    const def = getPart(part.type);
    if (!def) continue;
    for (const { a, b } of switchPairs(def)) {
      let id = `switch:${part.id}:${a}:${b}`;
      while (taken.has(id)) id += "'";
      taken.add(id);
      // A minimal wire: if `Wire` gains a required field, add it here too.
      extra.push({
        id,
        a: { part: part.id, pin: a },
        b: { part: part.id, pin: b },
      });
    }
  }
  return extra.length ? { ...d, wires: [...d.wires, ...extra] } : undefined;
}

/**
 * A wire moves only if it runs the same way with every switch open and with
 * every switch closed. The closed run's extra wires end on contact pins (the
 * catalog test holds every switch pair to contacts), so they are never in its
 * map.
 */
function compute(d: Design): Map<string, Flow> {
  const open = flowOf(d);
  const shut = closed(d);
  if (!shut) return open;
  const both = flowOf(shut);
  const out = new Map<string, Flow>();
  for (const [id, flow] of open) if (both.get(id) === flow) out.set(id, flow);
  return out;
}

// Designs are immutable, so the object is the cache key. Keyed on the design
// object alone: a test that swaps test parts must build a fresh design.
const cache = new WeakMap<Design, Map<string, Flow>>();

/**
 * Wire id → which way the wire's power or one-way signal runs. Wires left
 * out stay still: ground, motor, level-shifter and I²C wires, two-way or
 * multi-driver signals, nets with two source parts or a cable, supplies with
 * an output pin on them, wires whose ends are equally far from the source
 * (a loop), wires on a switch contact, and wires whose direction would change
 * when a switch closes. Cables are never in the map.
 */
export function wireFlow(d: Design): Map<string, Flow> {
  let out = cache.get(d);
  if (!out) {
    out = compute(d);
    cache.set(d, out);
  }
  return out;
}
