// Which way power and one-way signals run along each wire, for the diagram's
// "Show flow" animation. Direction comes only from the design's own data: when
// anything is uncertain the wire is left out of the map and stays still, since
// a wrong direction misleads as badly as wrong pin data.

import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import type { PinKind } from "../parts/types";
import { analyzePower, buildNets, pinKey } from "./nets";
import type { Net, NetPin } from "./nets";

/** "forward": from the wire's `a` end to its `b` end, the way its route is drawn. */
export type Flow = "forward" | "backward";

// Any of these on a net keeps the whole net still: ground returns, two-way
// level-shifter channels, pins not meant for wiring, and H-bridge outputs
// whose direction reverses.
const STILL_NET_KINDS = new Set<PinKind>([
  "ground",
  "shifted",
  "reserved",
  "motor-out",
  "motor-in",
]);
const POWER_KINDS = new Set<PinKind>(["power-out", "power-rail", "power-in"]);

/** The pins of one part, if every pin given belongs to the same part. */
function onePart(pins: NetPin[]): NetPin[] | undefined {
  if (!pins.length) return undefined;
  const part = pins[0].ref.part;
  return pins.every((p) => p.ref.part === part) ? pins : undefined;
}

/**
 * The pins the net's flow starts from, or undefined when it has none or more
 * than one. Power: the live source pins, all on one part. Signal (no live
 * source, no power pins): the output pins of one part; or, with no output and
 * at least one input, the io pins of one part.
 */
function starts(net: Net, sources: NetPin[] | undefined): NetPin[] | undefined {
  if (sources) return onePart(sources);
  const of = (k: PinKind) => net.pins.filter((p) => p.def.kind === k);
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
  d: Design,
  net: Net,
  start: NetPin[],
  wireIds: Set<string>,
): Map<string, number> {
  const inNet = new Set(net.pins.map((p) => pinKey(p.ref)));
  const edges = new Map<string, { to: string; w: number }[]>();
  const link = (a: string, b: string, w: number) => {
    if (!inNet.has(a) || !inNet.has(b)) return;
    edges.set(a, [...(edges.get(a) ?? []), { to: b, w }]);
    edges.set(b, [...(edges.get(b) ?? []), { to: a, w }]);
  };
  for (const wire of d.wires)
    if (wireIds.has(wire.id)) link(pinKey(wire.a), pinKey(wire.b), 1);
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

function compute(d: Design): Map<string, Flow> {
  const out = new Map<string, Flow>();
  const nets = buildNets(d);
  const { netVolts } = analyzePower(d, nets);
  const cableIds = new Set(d.cables.map((c) => c.id));
  const wireById = new Map(d.wires.map((w) => [w.id, w]));
  for (const net of nets) {
    // A cable's lines can't be followed wire by wire.
    if (net.wireIds.some((id) => cableIds.has(id))) continue;
    if (net.pins.some((p) => STILL_NET_KINDS.has(p.def.kind))) continue;
    const start = starts(net, netVolts.get(net.id)?.sources);
    if (!start) continue;
    const wireIds = new Set(net.wireIds);
    const dist = distances(d, net, start, wireIds);
    for (const id of wireIds) {
      const w = wireById.get(id);
      const da = w && dist.get(pinKey(w.a));
      const db = w && dist.get(pinKey(w.b));
      if (da === undefined || db === undefined || da === db) continue;
      out.set(id, da < db ? "forward" : "backward");
    }
  }
  return out;
}

// Designs are immutable, so the object is the cache key.
const cache = new WeakMap<Design, Map<string, Flow>>();

/**
 * Wire id → which way the wire's power or one-way signal runs. Wires left
 * out stay still: ground, motor and level-shifter wires, two-way or
 * multi-driver signals, nets with two source parts or a cable, and wires
 * whose ends are equally far from the source (a loop). Cables are never in
 * the map.
 */
export function wireFlow(d: Design): Map<string, Flow> {
  let out = cache.get(d);
  if (!out) {
    out = compute(d);
    cache.set(d, out);
  }
  return out;
}
