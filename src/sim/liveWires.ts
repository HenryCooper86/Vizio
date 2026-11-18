// Live wires (R166): while the console runs, what each wire of the diagram
// carries now, from the simulated board's own pin states (the `board`
// visual): driven high or low, a PWM wave and its duty, a bus line, an
// analog level, an input nothing holds; and, around them, the live supply
// and ground nets. A net counts by the running board's pin on it, so every
// wire of that net shows the pin's state; a motor's net by the H-bridge OUT
// terminal on it. Pure; the nets are indexed once
// per design, the states read each tick.
//
// Direction: a wave marches only along a wire `wireFlow` (R68) gives a
// direction; any doubt leaves it in place, never a wrong way.

import { analyzePower, buildNets, pinKey, type Net } from "../checks/nets";
import { wireFlow, type Flow } from "../checks/flow";
import type { Design } from "../design/types";
import type { BoardPinState, SimVisual } from "./types";

export type LiveState = "high" | "low" | "pwm" | "bus" | "analog" | "float" | "power" | "ground";
/** `amount`: a PWM's duty or an analog level's share of the pin's logic level, 0..1. */
export type LiveWire = { state: LiveState; amount?: number; flow?: Flow };

type Index = {
  netOfWire: Map<string, Net>;
  /** Live supply or ground, by net id. */
  rail: Map<string, "power" | "ground">;
  /** A pin's logic level in volts, by pin key, for an analog level's share. */
  levels: Map<string, number>;
};

const cache = new WeakMap<Design, Index>();

function index(design: Design): Index {
  let idx = cache.get(design);
  if (idx) return idx;
  const nets = buildNets(design);
  const power = analyzePower(design, nets);
  const netOfWire = new Map<string, Net>();
  const rail = new Map<string, "power" | "ground">();
  for (const n of nets) {
    for (const w of n.wireIds) netOfWire.set(w, n);
    if (power.netVolts.has(n.id)) rail.set(n.id, "power");
    else if (n.pins.some((p) => p.def.kind === "ground")) rail.set(n.id, "ground");
  }
  idx = { netOfWire, rail, levels: power.levels };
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
  for (const w of design.wires) {
    const net = idx.netOfWire.get(w.id);
    if (!net) continue;
    let live: LiveWire | null = null;
    for (const p of net.pins) {
      const s = running.get(p.ref.part)?.[p.ref.pin];
      if (!s) continue;
      live = fromPin(s, idx.levels.get(pinKey(p.ref)) ?? 5);
      break;
    }
    if (!live)
      for (const p of net.pins) {
        const v = terminals.get(p.ref.part)?.[p.ref.pin];
        if (v === undefined) continue;
        live = v >= 1 ? { state: "high" } : v <= 0 ? { state: "low" } : { state: "pwm", amount: v };
        break;
      }
    const rail = idx.rail.get(net.id);
    if (!live && rail) live = { state: rail };
    if (!live) continue;
    const flow = flows.get(w.id);
    out.set(w.id, flow && live.state === "pwm" ? { ...live, flow } : live);
  }
  return out;
}
