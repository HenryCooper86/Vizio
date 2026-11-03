// The maker's build checklist: every wire, pin to pin. Derived from the design.

import { analyzePower, buildNets, pinKey } from "../checks/nets";
import { getPart } from "../parts/catalog";
import { cableTypeFor } from "../parts/ports";
import { resolvePins } from "../parts/types";
import type { PinDef } from "../parts/types";
import type { Design, PinRef, PlacedPart, PortRef, Wire } from "../design/types";

export type WireType = "power" | "ground" | "signal";
export type PinRow =
  | { wireId: string; kind: "wire"; from: string; to: string; type: WireType }
  | {
      wireId: string; // the cable's id
      kind: "cable";
      from: string;
      to: string;
      type: "cable";
      name: string; // the cable type's name, or "Cable" when none joins its ports
    };

function pinsOf(p: PlacedPart): PinDef[] {
  const def = getPart(p.type);
  return def ? resolvePins(def, p.settings) : [];
}

function pinOf(d: Design, ref: PinRef): PinDef | undefined {
  const p = d.parts.find((x) => x.id === ref.part);
  return p ? pinsOf(p).find((x) => x.id === ref.pin) : undefined;
}

const POWER_KINDS = new Set<PinDef["kind"] | undefined>([
  "power-out",
  "power-rail",
  "power-in",
  // Motor wires carry motor current, so they're drawn and listed as power.
  "motor-out",
  "motor-in",
]);

// Pin keys on nets that carry a live supply, worked out once per design
// (designs are immutable, so the object is the cache key).
const liveCache = new WeakMap<Design, Set<string>>();
function livePins(d: Design): Set<string> {
  let out = liveCache.get(d);
  if (!out) {
    out = new Set();
    const nets = buildNets(d);
    const { netVolts } = analyzePower(d, nets);
    for (const n of nets)
      if (netVolts.has(n.id)) for (const p of n.pins) out.add(pinKey(p.ref));
    liveCache.set(d, out);
  }
  return out;
}

/**
 * Ground first, then power (including motor wires), then signal. A ground
 * wire on a net with a live supply is a short and carries power, so it's
 * drawn as power.
 */
export function wireType(d: Design, w: Wire): WireType {
  const kinds = [pinOf(d, w.a)?.kind, pinOf(d, w.b)?.kind];
  if (kinds.includes("ground"))
    return livePins(d).has(pinKey(w.a)) ? "power" : "ground";
  if (kinds.some((k) => POWER_KINDS.has(k))) return "power";
  return "signal";
}

function isBoard(p: PlacedPart | undefined): boolean {
  return !!p && getPart(p.type)?.category === "Boards";
}

function label(d: Design, ref: PinRef): string {
  const p = d.parts.find((x) => x.id === ref.part);
  const pin = pinOf(d, ref);
  return `${p?.name ?? ref.part} · ${pin?.label ?? ref.pin}`;
}

function portOf(d: Design, ref: PortRef) {
  const p = d.parts.find((x) => x.id === ref.part);
  return p && getPart(p.type)?.ports?.find((x) => x.id === ref.port);
}

function portLabel(d: Design, ref: PortRef): string {
  const p = d.parts.find((x) => x.id === ref.part);
  return `${p?.name ?? ref.part} ${portOf(d, ref)?.label ?? ref.port}`;
}

/** The cable type's name, as the diagram labels the cable. */
function cableName(d: Design, a: PortRef, b: PortRef): string {
  const pa = portOf(d, a);
  const pb = portOf(d, b);
  return (pa && pb && cableTypeFor(pa.type, pb.type)?.name) || "Cable";
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function pinTable(d: Design): PinRow[] {
  type Item = {
    row: PinRow;
    board: number; // index in design.parts, or -1 when no board end
    pinIndex: number;
  };
  const items: Item[] = d.wires.map((w) => {
    const ia = d.parts.findIndex((p) => p.id === w.a.part);
    const ib = d.parts.findIndex((p) => p.id === w.b.part);
    const aBoard = isBoard(d.parts[ia]);
    const bBoard = isBoard(d.parts[ib]);
    let from = w.a;
    let to = w.b;
    let board = -1;
    if (aBoard && bBoard) {
      // First board in design order is the from end.
      if (ib < ia) [from, to] = [w.b, w.a];
      board = Math.min(ia, ib);
    } else if (bBoard) {
      [from, to] = [w.b, w.a];
      board = ib;
    } else if (aBoard) {
      board = ia;
    }
    const pinIndex =
      board >= 0
        ? pinsOf(d.parts[board]).findIndex((p) => p.id === from.pin)
        : -1;
    return {
      row: {
        wireId: w.id,
        kind: "wire",
        from: label(d, from),
        to: label(d, to),
        type: wireType(d, w),
      },
      board,
      pinIndex,
    };
  });
  const withBoard = items
    .filter((i) => i.board >= 0)
    .sort((x, y) => x.board - y.board || x.pinIndex - y.pinIndex || cmp(x.row.to, y.row.to));
  const others = items
    .filter((i) => i.board < 0)
    .sort((x, y) => cmp(x.row.from, y.row.from) || cmp(x.row.to, y.row.to));
  const cables = d.cables.map((c): PinRow => ({
    wireId: c.id,
    kind: "cable",
    from: portLabel(d, c.a),
    to: portLabel(d, c.b),
    type: "cable",
    name: cableName(d, c.a, c.b),
  }));
  return [...withBoard, ...others].map((i) => i.row).concat(cables);
}

export function freePins(d: Design): { part: string; pins: string[] }[] {
  const wired = new Set<string>();
  for (const w of d.wires) {
    wired.add(`${w.a.part}\0${w.a.pin}`);
    wired.add(`${w.b.part}\0${w.b.pin}`);
  }
  const out: { part: string; pins: string[] }[] = [];
  for (const p of d.parts) {
    if (!isBoard(p)) continue;
    const pins = pinsOf(p)
      .filter((x) => x.kind === "io" && !x.port && !wired.has(`${p.id}\0${x.id}`))
      .map((x) => x.label);
    out.push({ part: p.name, pins });
  }
  return out;
}
