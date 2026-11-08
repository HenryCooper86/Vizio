// Electrical model of a design: which pins are joined (nets), which parts have
// power, what voltage each net carries and what logic level each pin sees.
// Every warning rule reads this.

import type { Design, PinRef } from "../design/types";
import { getPart } from "../parts/catalog";
import { takesPower } from "../parts/ports";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PartDef, PinDef, SettingValues } from "../parts/types";

export type NetPin = { ref: PinRef; def: PinDef; partType: string };
// wireIds: ids of the wires on the net, then the cables (wires first).
export type Net = { id: string; pins: NetPin[]; wireIds: string[] };
export type NetVolts = {
  volts: number;
  maxVolts: number;
  estimate: boolean;
  sources: NetPin[];
};
export type PowerState = {
  poweredParts: Set<string>; // placed-part ids
  netVolts: Map<string, NetVolts>; // by net id, only nets with a live source
  levels: Map<string, number>; // resolved logic level per pin key `${part}:${pin}`
};

/** A port's line pin with no cable in that port: it carries nothing. */
export function isIdleLine(d: Design, partId: string, pin: PinDef): boolean {
  const port = pin.port;
  if (!port) return false;
  return !d.cables.some((c) =>
    [c.a, c.b].some((e) => e.part === partId && e.port === port.id),
  );
}

export function pinKey(r: PinRef): string {
  return `${r.part}:${r.pin}`;
}

type PartInfo = {
  id: string;
  type: string;
  def: PartDef;
  settings: SettingValues;
  pins: PinDef[];
};

function partInfos(d: Design): PartInfo[] {
  const out: PartInfo[] = [];
  for (const p of d.parts) {
    const def = getPart(p.type);
    if (!def) continue;
    const settings = { ...defaultSettings(def), ...p.settings };
    out.push({
      id: p.id,
      type: p.type,
      def,
      settings,
      pins: resolvePins(def, settings),
    });
  }
  return out;
}

/**
 * Union-find over wires, cables and each part's tie groups. A net is every pin
 * joined to at least one wired pin; unwired, untied pins are in no net. A cable
 * joins the line pins with the same line name on its two ports; a line with no
 * partner stays unjoined. A cable between two ports that take power (two
 * boards' power sockets, or an S100's DC jack and its camera board's:
 * `takesPower`) joins only their ground lines: neither end gives power, so it
 * carries none (R19; plug-fit warns about it). Ends on missing parts or ports
 * are ignored. The lines of a port with no cable carry nothing, so they are
 * left out of ties and nets (a Pi 5 with an empty USB-C port has the same 5V
 * net as before it had one).
 */
export function buildNets(d: Design): Net[] {
  const infos = partInfos(d);
  const known = new Set<string>();
  for (const p of infos)
    for (const pin of p.pins) known.add(pinKey({ part: p.id, pin: pin.id }));

  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let root = k;
    while (parent.get(root) !== root) root = parent.get(root)!;
    // Path compression.
    let cur = k;
    while (cur !== root) {
      const next = parent.get(cur)!;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  for (const k of known) parent.set(k, k);

  const wired = new Set<string>();
  for (const w of d.wires) {
    const ends = [pinKey(w.a), pinKey(w.b)].filter((k) => known.has(k));
    for (const k of ends) wired.add(k);
    if (ends.length === 2) union(ends[0], ends[1]);
  }
  const byId = new Map(infos.map((p) => [p.id, p]));
  const lineDefs = (r: { part: string; port: string }) =>
    (byId.get(r.part)?.pins ?? []).filter((pin) => pin.port?.id === r.port);
  const portLines = (r: { part: string; port: string }) => {
    const lines = new Map<string, string>(); // line name → pin key
    for (const pin of lineDefs(r))
      lines.set(pin.port!.line, pinKey({ part: r.part, pin: pin.id }));
    return lines;
  };
  const cableEnds = new Map<string, string[]>(); // cable id → joined pin keys
  for (const c of d.cables) {
    const la = portLines(c.a);
    const lb = portLines(c.b);
    const da = lineDefs(c.a);
    const takes = (r: { part: string; port: string }) => {
      const p = byId.get(r.part);
      return !!p && takesPower(p.pins, p.def.ties, r.port);
    };
    const groundOnly = takes(c.a) && takes(c.b);
    const keys: string[] = [];
    for (const [line, ka] of la) {
      const kb = lb.get(line);
      if (!kb) continue;
      if (
        groundOnly &&
        da.find((p) => p.port!.line === line)?.kind !== "ground"
      )
        continue;
      wired.add(ka);
      wired.add(kb);
      union(ka, kb);
      keys.push(ka);
    }
    if (keys.length) cableEnds.set(c.id, keys);
  }
  const idle = new Set<string>(); // line pins of ports with no cable
  for (const p of infos)
    for (const pin of p.pins)
      if (isIdleLine(d, p.id, pin))
        idle.add(pinKey({ part: p.id, pin: pin.id }));

  for (const p of infos) {
    for (const group of p.def.ties ?? []) {
      const keys = group
        .map((pin) => pinKey({ part: p.id, pin }))
        .filter((k) => known.has(k) && !idle.has(k));
      for (let i = 1; i < keys.length; i++) union(keys[0], keys[i]);
    }
  }

  const liveRoots = new Set([...wired].map(find));
  // Pins in design order (part order, then the part's own pin order).
  const byRoot = new Map<string, Net>();
  for (const p of infos) {
    for (const def of p.pins) {
      const ref = { part: p.id, pin: def.id };
      if (idle.has(pinKey(ref))) continue;
      const root = find(pinKey(ref));
      if (!liveRoots.has(root)) continue;
      let net = byRoot.get(root);
      if (!net) {
        net = { id: `net:${pinKey(ref)}`, pins: [], wireIds: [] };
        byRoot.set(root, net);
      }
      net.pins.push({ ref, def, partType: p.type });
    }
  }
  for (const w of d.wires) {
    const end = [pinKey(w.a), pinKey(w.b)].find((k) => known.has(k));
    if (end) byRoot.get(find(end))!.wireIds.push(w.id);
  }
  for (const c of d.cables) {
    for (const root of new Set((cableEnds.get(c.id) ?? []).map(find)))
      byRoot.get(root)!.wireIds.push(c.id);
  }
  return [...byRoot.values()];
}

// L298N: the +5V terminal is a 78M05 output only with the 5V-EN jumper fitted
// and a +12V supply of 12 V or less (module docs). Hard-coded here by design;
// the part data has no field for "output only below an input voltage".
const L298N = "l298n";
const L298N_5V = "5v";
const L298N_VS = "vs";
const L298N_MAX_VS = 12;

/** Highest source wins; all live sources are kept for conflict checks. */
function netVoltsOf(sources: NetPin[]): NetVolts | undefined {
  let best: NetPin | undefined;
  let bestMax = -Infinity;
  let bestVolts = -Infinity;
  for (const s of sources) {
    const v = s.def.volts ?? s.def.maxVolts;
    const m = s.def.maxVolts ?? s.def.volts;
    if (!v || !m) continue;
    if (m.value > bestMax || (m.value === bestMax && v.value > bestVolts)) {
      best = s;
      bestMax = m.value;
      bestVolts = v.value;
    }
  }
  if (!best) return undefined;
  const v = (best.def.volts ?? best.def.maxVolts)!;
  const m = (best.def.maxVolts ?? best.def.volts)!;
  return {
    volts: v.value,
    maxVolts: m.value,
    estimate: Boolean(v.estimate || m.estimate),
    sources,
  };
}

/**
 * Fixed point over the set of live source pins, starting from none:
 *   powered(part) ← intrinsic reasons + feeding pins on a net with another live pin
 *   live(pin)     ← power-out on a powered part (unless its untilPlugged port
 *                   has a supply's cable, R4), or power-rail on a part powered
 *                   by a reason that can produce it (R19; else it's a sink)
 * The L298N +5V reads the +12V net's voltage from the previous pass. Stops when
 * the live set no longer changes, after at most parts.length + 1 passes.
 */
export function analyzePower(d: Design, nets: Net[]): PowerState {
  const infos = partInfos(d);
  const netOfPin = new Map<string, Net>();
  for (const n of nets) for (const p of n.pins) netOfPin.set(pinKey(p.ref), n);

  // Pins whose live net powers the part. Parts that mark none (regulators,
  // drivers, sensors) are powered through any power-in pin.
  const feeders = new Map<string, PinDef[]>();
  for (const p of infos) {
    const marked = p.pins.filter(
      (x) => x.powersPart && (x.kind === "power-in" || x.kind === "power-rail"),
    );
    feeders.set(
      p.id,
      marked.length ? marked : p.pins.filter((x) => x.kind === "power-in"),
    );
  }
  const infoById = new Map(infos.map((p) => [p.id, p]));
  // Ports with a cable from a port that gives power out (a supply's lead),
  // for lines that give power only until a supply is plugged in. A cable
  // from a port that only takes power (the S100's own DC jack) hands
  // nothing over.
  const supplied = new Set<string>();
  for (const c of d.cables)
    for (const [e, far] of [
      [c.a, c.b],
      [c.b, c.a],
    ])
      if (
        infoById
          .get(far.part)
          ?.pins.some((p) => p.port?.id === far.port && p.kind === "power-out")
      )
        supplied.add(`${e.part}\0${e.port}`);
  /** A power-out line whose `untilPlugged` port has a supply's cable: it gives nothing. */
  const handedOver = (np: NetPin) =>
    np.def.untilPlugged !== undefined &&
    supplied.has(`${np.ref.part}\0${np.def.untilPlugged}`);

  const voltsByNet = (live: Set<string>) => {
    const out = new Map<string, NetVolts>();
    for (const n of nets) {
      const sources = n.pins.filter((p) => live.has(pinKey(p.ref)));
      const v = sources.length ? netVoltsOf(sources) : undefined;
      if (v) out.set(n.id, v);
    }
    return out;
  };

  const poweredBy = (live: Set<string>) => {
    const reasons = new Map<string, Set<string>>();
    for (const p of infos) {
      const r = new Set<string>();
      if (p.def.alwaysPowered) r.add("@always");
      if (p.def.poweredBySetting && p.settings[p.def.poweredBySetting] === true)
        r.add("@setting");
      for (const f of feeders.get(p.id) ?? []) {
        const self = pinKey({ part: p.id, pin: f.id });
        const net = netOfPin.get(self);
        if (
          net?.pins.some(
            (x) => pinKey(x.ref) !== self && live.has(pinKey(x.ref)),
          )
        )
          r.add(f.id);
      }
      if (r.size) reasons.set(p.id, r);
    }
    return reasons;
  };

  // R19: a rail R is a live source only if one of its part's power reasons can
  // produce it: always/setting, a power-in feeder (e.g. Uno VIN), or another
  // rail fed from outside at R's voltage or more (ESP32 5V in makes 3V3 through
  // the onboard regulator, but 3.3 V in can't make 5V). Fed only by itself or
  // a lower rail, R is a sink. R67: a feeding rail passes on at most its own
  // rated voltage, so a higher supply on a lower rail still can't make R (5 V
  // on the Pico 2's VSYS doesn't reach VBUS back through the diode).
  const canProduce = (
    rail: NetPin,
    r: Set<string>,
    prev: Map<string, NetVolts>,
  ) => {
    const p = infoById.get(rail.ref.part)!;
    const need = rail.def.volts?.value ?? Infinity;
    const own = netOfPin.get(pinKey(rail.ref));
    for (const x of r) {
      if (x === "@always" || x === "@setting") return true;
      if (x === rail.def.id) continue;
      // A rail tied to it (the Pi's other 5V pin) shares its net, so it is
      // fed by the same thing and can't produce it either.
      if (netOfPin.get(pinKey({ part: p.id, pin: x })) === own) continue;
      const feeder = p.pins.find((pin) => pin.id === x);
      if (feeder?.kind === "power-in") return true;
      if (feeder?.kind === "power-rail") {
        const net = netOfPin.get(pinKey({ part: p.id, pin: x }));
        const v = net && prev.get(net.id);
        if (v && Math.min(v.volts, feeder.volts?.value ?? v.volts) >= need)
          return true;
      }
    }
    return false;
  };

  const liveFrom = (
    reasons: Map<string, Set<string>>,
    prev: Map<string, NetVolts>,
  ) => {
    const live = new Set<string>();
    for (const n of nets) {
      for (const np of n.pins) {
        const r = reasons.get(np.ref.part);
        let on = false;
        if (np.partType === L298N && np.def.id === L298N_5V) {
          const p = infoById.get(np.ref.part)!;
          const vs = netOfPin.get(pinKey({ part: np.ref.part, pin: L298N_VS }));
          const supply = vs && prev.get(vs.id);
          on =
            np.def.kind === "power-out" &&
            p.settings.reg5v === true &&
            !!supply &&
            supply.maxVolts <= L298N_MAX_VS;
        } else if (np.def.kind === "power-out") {
          on = !!r && !handedOver(np);
        } else if (np.def.kind === "power-rail") {
          on = !!r && canProduce(np, r, prev);
        }
        if (on) live.add(pinKey(np.ref));
      }
    }
    return live;
  };

  let live = new Set<string>();
  for (let pass = 0; pass < infos.length + 1; pass++) {
    const next = liveFrom(poweredBy(live), voltsByNet(live));
    const same = next.size === live.size && [...next].every((k) => live.has(k));
    live = next;
    if (same) break;
  }

  const reasons = poweredBy(live);
  const netVolts = voltsByNet(live);
  const levels = new Map<string, number>();
  for (const p of infos) {
    for (const pin of p.pins) {
      if (!pin.logic) continue;
      const key = pinKey({ part: p.id, pin: pin.id });
      if ("value" in pin.logic) {
        levels.set(key, pin.logic.value);
        continue;
      }
      const net = netOfPin.get(
        pinKey({ part: p.id, pin: pin.logic.followsPin }),
      );
      const v = net && netVolts.get(net.id);
      if (v) levels.set(key, v.volts);
    }
  }

  return { poweredParts: new Set(reasons.keys()), netVolts, levels };
}
