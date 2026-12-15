// Live wires (R166, R195): while the console runs, what each wire of the
// diagram carries now, from the simulated board's own pin states (the `board`
// visual): driven high or low, a PWM wave and its duty, a bus line, an
// analog level, an input nothing holds; and, around them, the live supply
// and ground nets. A net counts by the running board's pin on it, so every
// wire of that net shows the pin's state; a motor's net by the H-bridge OUT
// terminal on it. Pure; the nets are indexed once per design, the states read
// each tick.
//
// Truth first (R195): a wire is shown carrying something only when it does.
// A motor's two wires carry current only while the bridge puts different
// levels on its two terminals; at rest (both off, both low, or braked with
// both high) they are `idle`. A switch passes a supply on only while the
// console has it closed.
//
// Direction: a wave marches only along a wire `wireFlow` (R68) gives a
// direction, and a motor's current only along a wire whose way from the
// driving terminal is certain; any doubt leaves it in place, never a wrong way.

import { analyzePower, buildNets, pinKey, type Net } from "../checks/nets";
import { runsFrom, wireFlow, type Flow } from "../checks/flow";
import { switchPairs } from "../checks/switches";
import type { Design, Wire } from "../design/types";
import { getPart } from "../parts/catalog";
import type { SwitchPair } from "../parts/types";
import { H_BRIDGES } from "./devices/hBridge";
import type { BoardPinState, SimVisual } from "./types";

export type LiveState = "high" | "low" | "pwm" | "bus" | "analog" | "float" | "power" | "ground";
/**
 * `amount`: a PWM's duty or an analog level's share of the pin's logic level, 0..1.
 * `flow`: the way a wave or a motor's current runs along the wire, where that is certain.
 * `drive`: on a motor's wire, the share of the motor supply across the motor (0..1), while current flows.
 * `idle`: the wire carries nothing now (a motor's wire while the bridge doesn't drive it).
 */
export type LiveWire = { state: LiveState; amount?: number; flow?: Flow; drive?: number; idle?: boolean };

/** The smallest difference between a bridge's two terminals that counts as driving the motor. */
const DRIVE_MIN = 0.005;

type Terminal = {
  /** The other terminal of the same bridge channel. */
  partner: string;
  /** Which way each wire of this terminal's net runs away from it, where certain. */
  runs: Map<string, Flow>;
};

type Index = {
  netOfWire: Map<string, Net>;
  netOfPin: Map<string, Net>;
  /** Live supply or ground, by net id. */
  rail: Map<string, "power" | "ground">;
  /** A pin's logic level in volts, by pin key, for an analog level's share. */
  levels: Map<string, number>;
  /** Every H-bridge OUT terminal, by pin key. */
  terminals: Map<string, Terminal>;
  /** Every switch's pairs, by part id. */
  switches: Map<string, SwitchPair[]>;
};

const cache = new WeakMap<Design, Index>();

const BRIDGE_TYPES = new Set(Object.keys(H_BRIDGES));

/**
 * The bridge terminals and which way a motor's current leaves each. A net is
 * followed only when it holds that one terminal, no other bridge terminal and
 * no cable, and some other part (the motor) has a pin on both its net and its
 * partner's: then current that leaves one terminal comes back by the other.
 */
function bridgeTerminals(design: Design, netOfPin: Map<string, Net>): Map<string, Terminal> {
  const out = new Map<string, Terminal>();
  const wireById = new Map<string, Wire>(design.wires.map((w) => [w.id, w]));
  const outPins = new Set<string>();
  for (const part of design.parts) {
    if (!BRIDGE_TYPES.has(part.type)) continue;
    for (const c of H_BRIDGES[part.type as keyof typeof H_BRIDGES].channels)
      for (const pin of [c.out1, c.out2]) outPins.add(pinKey({ part: part.id, pin }));
  }
  for (const part of design.parts) {
    if (!BRIDGE_TYPES.has(part.type)) continue;
    for (const c of H_BRIDGES[part.type as keyof typeof H_BRIDGES].channels) {
      for (const [pin, partner] of [
        [c.out1, c.out2],
        [c.out2, c.out1],
      ] as const) {
        const key = pinKey({ part: part.id, pin });
        const net = netOfPin.get(key);
        const other = netOfPin.get(pinKey({ part: part.id, pin: partner }));
        let runs = new Map<string, Flow>();
        const clean =
          net &&
          other &&
          net !== other &&
          net.wireIds.every((id) => wireById.has(id)) &&
          net.pins.filter((p) => outPins.has(pinKey(p.ref))).length === 1 &&
          net.pins.some((p) => p.ref.part !== part.id && other.pins.some((q) => q.ref.part === p.ref.part));
        if (clean) {
          const start = net.pins.filter((p) => pinKey(p.ref) === key);
          runs = runsFrom(net, net.wireIds.map((id) => wireById.get(id)!), start);
        }
        out.set(key, { partner, runs });
      }
    }
  }
  return out;
}

function index(design: Design): Index {
  let idx = cache.get(design);
  if (idx) return idx;
  const nets = buildNets(design);
  const power = analyzePower(design, nets);
  const netOfWire = new Map<string, Net>();
  const netOfPin = new Map<string, Net>();
  const rail = new Map<string, "power" | "ground">();
  for (const n of nets) {
    for (const w of n.wireIds) netOfWire.set(w, n);
    for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);
    if (power.netVolts.has(n.id)) rail.set(n.id, "power");
    else if (n.pins.some((p) => p.def.kind === "ground")) rail.set(n.id, "ground");
  }
  const switches = new Map<string, SwitchPair[]>();
  for (const part of design.parts) {
    const def = getPart(part.type);
    const pairs = def ? switchPairs(def) : [];
    if (pairs.length) switches.set(part.id, pairs);
  }
  idx = { netOfWire, netOfPin, rail, levels: power.levels, terminals: bridgeTerminals(design, netOfPin), switches };
  cache.set(design, idx);
  return idx;
}

function fromPin(s: BoardPinState, logic: number): LiveWire {
  switch (s.kind) {
    case "out":
      return { state: s.level ? "high" : "low" };
    case "pwm":
      return s.duty >= 1 ? { state: "high" } : s.duty <= 0 ? { state: "low" } : { state: "pwm", amount: s.duty };
    case "in":
      return { state: s.level === null ? "float" : s.level ? "high" : "low" };
    case "analog":
      return { state: "analog", amount: Math.max(0, Math.min(1, s.volts / logic)) };
    case "bus":
      return { state: "bus" };
  }
}

const level = (v: number): LiveWire => (v >= 1 ? { state: "high" } : v <= 0 ? { state: "low" } : { state: "pwm", amount: v });
const reverse = (f: Flow): Flow => (f === "forward" ? "backward" : "forward");

/**
 * The supply or ground each net reaches through the switches the console has
 * closed now: a relay's pairs by its coil, a button's or limit switch's by
 * whether it is pressed. Only nets with no rail of their own are given one.
 */
function throughSwitches(idx: Index, visuals: ReadonlyMap<string, SimVisual>): Map<string, "power" | "ground"> {
  const joined = new Map<string, Set<string>>();
  const join = (a: string, b: string) => {
    if (!joined.has(a)) joined.set(a, new Set());
    if (!joined.has(b)) joined.set(b, new Set());
    joined.get(a)!.add(b);
    joined.get(b)!.add(a);
  };
  for (const [part, pairs] of idx.switches) {
    const v = visuals.get(part);
    let now: SwitchPair["when"] | null = null;
    if (v?.kind === "relay") now = v.on ? "on" : "off";
    else if (v?.kind === "button") now = v.pressed ? "pressed" : "released";
    if (!now) continue;
    for (const pair of pairs) {
      if (pair.when !== now) continue;
      const a = idx.netOfPin.get(pinKey({ part, pin: pair.a }));
      const b = idx.netOfPin.get(pinKey({ part, pin: pair.b }));
      if (a && b && a !== b) join(a.id, b.id);
    }
  }
  const out = new Map<string, "power" | "ground">();
  const seen = new Set<string>();
  for (const start of joined.keys()) {
    if (seen.has(start)) continue;
    const group: string[] = [];
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const at = queue.pop()!;
      group.push(at);
      for (const n of joined.get(at) ?? []) if (!seen.has(n)) (seen.add(n), queue.push(n));
    }
    const rails = new Set(group.map((id) => idx.rail.get(id)).filter((r) => r !== undefined));
    // A switch that joins a supply to ground is rule 12's short: say nothing rather than pick one.
    if (rails.size !== 1) continue;
    const [rail] = rails;
    for (const id of group) if (!idx.rail.has(id)) out.set(id, rail!);
  }
  return out;
}

/** Every wire with a live state, by wire id; empty while nothing runs. */
export function liveWires(design: Design, visuals: ReadonlyMap<string, SimVisual> | null | undefined): Map<string, LiveWire> {
  const out = new Map<string, LiveWire>();
  if (!visuals) return out;
  const running = new Map<string, Record<string, BoardPinState>>();
  // An H-bridge's OUT terminals, by part: a motor's wires carry what the bridge puts out.
  const terminals = new Map<string, Record<string, number>>();
  for (const [id, v] of visuals) {
    if (v.kind === "board") running.set(id, v.pins);
    else if (v.kind === "driver" && v.outputs) terminals.set(id, v.outputs);
  }
  if (!running.size) return out;
  const idx = index(design);
  const flows = wireFlow(design);
  const switched = throughSwitches(idx, visuals);
  for (const w of design.wires) {
    const net = idx.netOfWire.get(w.id);
    if (!net) continue;
    let live: LiveWire | null = null;
    for (const p of net.pins) {
      const s = running.get(p.ref.part)?.[p.ref.pin];
      if (!s) continue;
      live = fromPin(s, idx.levels.get(pinKey(p.ref)) ?? 5);
      if (live.state === "pwm") {
        const flow = flows.get(w.id);
        if (flow) live.flow = flow;
      }
      break;
    }
    if (!live)
      for (const p of net.pins) {
        const outs = terminals.get(p.ref.part);
        const v = outs?.[p.ref.pin];
        if (v === undefined) continue;
        live = level(v);
        // A terminal of a driver this file doesn't know the channels of: its level, nothing more.
        const t = idx.terminals.get(pinKey(p.ref));
        if (!t) break;
        const across = v - (outs![t.partner] ?? 0);
        if (Math.abs(across) < DRIVE_MIN) live.idle = true;
        else {
          live.drive = Math.min(1, Math.abs(across));
          const away = t.runs.get(w.id);
          if (away) live.flow = across > 0 ? away : reverse(away);
        }
        break;
      }
    const rail = idx.rail.get(net.id) ?? switched.get(net.id);
    if (!live && rail) live = { state: rail };
    if (!live) continue;
    out.set(w.id, live);
  }
  return out;
}
