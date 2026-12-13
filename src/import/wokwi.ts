// Open a Wokwi project in Vizio (R184): the text of a project's diagram.json
// in, a new design and a report out, so Vizio's twelve checks can read the
// wiring. Pure: no DOM, no storage, and it never throws; every way it can
// fail is a coded result. Wokwi runs the code; this only reads the circuit.
//
// What it reads of Wokwi's format: `parts` (type, id, top, left, attrs) and
// `connections` (["partId:pinName", "partId:pinName", colour, path]). Other
// keys are ignored; what is read must be the right type. Which Wokwi part is
// which Vizio part is `wokwiMap.ts`.

import { z } from "zod";
import { addPart, addWire, setSetting } from "../design/commands";
import { CodedError, type ErrorCode, type ErrorParams } from "../design/errors";
import { newDesign, parseDesign } from "../design/schema";
import { MAX_PARTS, MAX_WIRES, NAME_MAX, type Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { partBox } from "../ui/layout";
import { attrText, unmappedReason, wokwiPart, type LeftOutReason, type PartNote, type WokwiPart } from "./wokwiMap";

/** The most text an import reads. A real project's diagram.json is a few kilobytes. */
export const MAX_TEXT = 1_000_000;
/** The most parts and connections an import reads, before any is mapped. */
export const MAX_RAW_PARTS = 1000;
export const MAX_RAW_CONNECTIONS = 5000;

export type WireLeftOutReason =
  | "part-left-out" // one end is on a part that was left out
  | "no-such-part" // one end names a part the project does not have
  | "no-such-pin" // one end is a pin Vizio's part does not have
  | "same-pin" // both ends are the same Vizio pin
  | "unreadable"; // an end is not "part:pin"

export type NoteCode = PartNote | "led-bare";

export type WokwiReport = {
  /** Parts brought in. `name` is the Vizio part's name in the design. */
  parts: { id: string; wokwiType: string; part: string; name: string }[];
  /** Resistors folded into the built-in resistor of an LED. */
  folded: { resistor: string; led: string; ohms?: string }[];
  /** Parts left out, with why. */
  leftOut: { id: string; wokwiType: string; reason: LeftOutReason; size?: string }[];
  /** Wires left out, as Wokwi names their ends ("uno:13"). `part` is the Wokwi id of the part at fault. */
  wiresLeftOut: { a: string; b: string; reason: WireLeftOutReason; part?: string }[];
  /** Things a maker should know about a part brought in. */
  notes: { code: NoteCode; id: string }[];
  /** How many wires the design has. */
  wires: number;
};

export type WokwiResult =
  | { ok: true; design: Design; report: WokwiReport }
  | { ok: false; code: ErrorCode; params: ErrorParams; text: string; report?: WokwiReport };

const fail = (code: ErrorCode, text: string, params: ErrorParams = {}, report?: WokwiReport): WokwiResult => ({
  ok: false,
  code,
  params,
  text,
  ...(report ? { report } : {}),
});

const text100 = z.string().min(1).max(200);
const position = z.number().finite().optional();
const diagramSchema = z.object({
  parts: z.array(
    z.object({
      type: text100,
      id: text100,
      top: position,
      left: position,
      attrs: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
  connections: z.array(z.tuple([z.string().max(400), z.string().max(400)]).rest(z.unknown())).optional(),
});

type Ref = { part: string; pin: string };
const refOf = (s: string): Ref | null => {
  const at = s.indexOf(":");
  return at > 0 && at < s.length - 1 ? { part: s.slice(0, at), pin: s.slice(at + 1) } : null;
};
const refText = (r: Ref) => `${r.part}:${r.pin}`;
const key = (r: Ref) => `${r.part}\0${r.pin}`;

type Conn = { a: string; b: string; ra: Ref | null; rb: Ref | null };

/** Where Vizio's boxes would overlap, parts are pushed down below what is in the way. */
const GAP = 60; // the examples' own margin between parts
const SCALE = 1.6; // Wokwi's parts are drawn smaller than Vizio's boxes
const COORD_LIMIT = 100_000;
const clampCoord = (n: number) => Math.max(-COORD_LIMIT, Math.min(COORD_LIMIT, n));

type Settings = Record<string, boolean | number | string>;

function place(items: { id: string; type: string; top: number; left: number; settings: Settings }[]): Map<string, { x: number; y: number }> {
  const order = [...items].sort((p, q) => p.top - q.top || p.left - q.left || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
  const minLeft = Math.min(...items.map((p) => p.left));
  const minTop = Math.min(...items.map((p) => p.top));
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  const out = new Map<string, { x: number; y: number }>();
  for (const it of order) {
    const size = partBox({ id: it.id, type: it.type, name: it.id, x: 0, y: 0, settings: it.settings });
    const x = Math.round((it.left - minLeft) * SCALE) + 40;
    let y = Math.round((it.top - minTop) * SCALE) + 40;
    for (;;) {
      const hit = boxes.find((b) => x < b.x + b.w + GAP && b.x < x + size.width + GAP && y < b.y + b.h + GAP && b.y < y + size.height + GAP);
      if (!hit) break;
      y = hit.y + hit.h + GAP; // strictly further down each time, so this ends
    }
    boxes.push({ x, y, w: size.width, h: size.height });
    out.set(it.id, { x, y });
  }
  return out;
}

/**
 * Reads a Wokwi diagram.json. On success: a new design (already checked by
 * `parseDesign`) and what was and was not brought in.
 */
export function importWokwi(source: string, opts: { name?: string } = {}): WokwiResult {
  if (typeof source !== "string" || source.length > MAX_TEXT) {
    return fail("wokwi-too-large", `That file is too big to open (over ${MAX_TEXT / 1000} kB).`, { kb: String(MAX_TEXT / 1000) });
  }
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    return fail("wokwi-not-json", "That isn't a Wokwi project file: it isn't valid JSON.");
  }
  const parsed = diagramSchema.safeParse(json);
  if (!parsed.success) return fail("wokwi-not-diagram", "That isn't a Wokwi diagram.json: it has no list of parts, or they are not written as Wokwi writes them.");
  const { parts: rawParts } = parsed.data;
  const rawConns = parsed.data.connections ?? [];
  if (rawParts.length > MAX_RAW_PARTS || rawConns.length > MAX_RAW_CONNECTIONS) {
    return fail("wokwi-too-big", `That project is bigger than Vizio opens (${MAX_RAW_PARTS} parts and ${MAX_RAW_CONNECTIONS} connections at most).`, {
      parts: String(MAX_RAW_PARTS),
      connections: String(MAX_RAW_CONNECTIONS),
    });
  }

  const report: WokwiReport = { parts: [], folded: [], leftOut: [], wiresLeftOut: [], notes: [], wires: 0 };

  // 1. Which parts come in.
  type Chosen = { id: string; type: string; entry: WokwiPart; settings: { id: string; value: number }[]; note?: PartNote; top: number; left: number };
  const byId = new Map<string, (typeof rawParts)[number]>();
  const chosen = new Map<string, Chosen>();
  const out = new Map<string, LeftOutReason>();
  for (const p of rawParts) {
    if (byId.has(p.id)) return fail("wokwi-not-diagram", "That isn't a Wokwi diagram.json: two parts have the same id.");
    byId.set(p.id, p);
    const entry = wokwiPart(p.type);
    const attrs = p.attrs ?? {};
    if (!entry || !getPart(entry.part)) {
      out.set(p.id, unmappedReason(p.type));
      continue;
    }
    const verdict = entry.accept?.(attrs) ?? { ok: true as const };
    if (!verdict.ok) {
      out.set(p.id, verdict.reason);
      continue;
    }
    chosen.set(p.id, { id: p.id, type: p.type, entry, settings: verdict.settings ?? [], note: verdict.note, top: clampCoord(p.top ?? 0), left: clampCoord(p.left ?? 0) });
  }

  // 2. Connections, read.
  const conns: Conn[] = rawConns.map(([a, b]) => ({ a, b, ra: refOf(a), rb: refOf(b) }));

  // 3. A resistor in series with an LED folds into the LED's built-in one.
  const at = new Map<string, number[]>(); // endpoint -> connections on it
  conns.forEach((c, i) => {
    for (const r of [c.ra, c.rb]) if (r) at.set(key(r), [...(at.get(key(r)) ?? []), i]);
  });
  const isLed = (id: string) => chosen.get(id)?.type === "wokwi-led";
  const rewrite = new Map<string, Ref>();
  const consumed = new Set<number>();
  const foldedLegs = new Set<string>();
  for (const p of rawParts) {
    if (p.type !== "wokwi-resistor") continue;
    const sides = (["1", "2"] as const).flatMap((pin) => {
      const list = at.get(key({ part: p.id, pin })) ?? [];
      if (list.length !== 1) return [];
      const c = conns[list[0]];
      const other = c.ra && c.ra.part === p.id && c.ra.pin === pin ? c.rb : c.rb && c.rb.part === p.id && c.rb.pin === pin ? c.ra : null;
      if (!other || !isLed(other.part) || (other.pin !== "A" && other.pin !== "C")) return [];
      if ((at.get(key(other)) ?? []).length !== 1) return [];
      return [{ pin, conn: list[0], leg: other }];
    });
    if (sides.length !== 1) continue; // none touches an LED alone, or both do: it is not folded
    const { pin, conn, leg } = sides[0];
    const far = pin === "1" ? "2" : "1";
    consumed.add(conn);
    rewrite.set(key({ part: p.id, pin: far }), leg);
    foldedLegs.add(key(leg));
    const ohms = attrText(p.attrs ?? {}, "value");
    report.folded.push({ resistor: p.id, led: leg.part, ...(ohms ? { ohms } : {}) });
    chosen.delete(p.id);
    out.delete(p.id);
  }
  const folded = new Set(report.folded.map((f) => f.resistor));

  // 4. Brought in, left out.
  const comingIn = [...chosen.values()];
  if (comingIn.length > MAX_PARTS) {
    return fail("wokwi-limit-parts", `This project has more than the ${MAX_PARTS} parts a design can hold.`, { max: String(MAX_PARTS) });
  }
  for (const p of rawParts) {
    if (folded.has(p.id) || chosen.has(p.id)) continue;
    const reason = out.get(p.id) ?? "no-counterpart";
    const size = reason === "stepper-size" ? (attrText(p.attrs ?? {}, "size") ?? "23") : undefined;
    report.leftOut.push({ id: p.id, wokwiType: p.type, reason, ...(size ? { size } : {}) });
  }
  if (comingIn.length === 0) {
    return fail("wokwi-nothing", "Vizio has none of this project's parts, so there is nothing to open.", {}, report);
  }

  // 5. The design: parts first, then wires.
  const name = (opts.name ?? "").trim().slice(0, NAME_MAX) || "Wokwi project";
  let design = newDesign(name);
  const spots = place(
    comingIn.map((c) => {
      const def = getPart(c.entry.part)!;
      const settings: Settings = {};
      for (const s of def.settings ?? []) settings[s.id] = s.default;
      for (const s of c.settings) settings[s.id] = s.value;
      return { id: c.id, type: c.entry.part, top: c.top, left: c.left, settings };
    }),
  );
  const placedId = new Map<string, string>();
  for (const c of comingIn) {
    const spot = spots.get(c.id)!;
    const r = addPart(design, c.entry.part, spot);
    if (!r.partId) return fail("wokwi-limit-parts", `This project has more than the ${MAX_PARTS} parts a design can hold.`, { max: String(MAX_PARTS) });
    design = r.design;
    for (const s of c.settings) design = setSetting(design, r.partId, s.id, s.value);
    placedId.set(c.id, r.partId);
    const placed = design.parts.find((x) => x.id === r.partId)!;
    report.parts.push({ id: c.id, wokwiType: c.type, part: c.entry.part, name: placed.name });
    if (c.note) report.notes.push({ code: c.note, id: c.id });
  }
  // An LED with no resistor folded in: say so, since Vizio's LED has one built
  // in and the project's may not. Through a breadboard the resistor can't be
  // followed, so there the note is only for an LED whose two legs both go
  // straight to a part that came in: that one plainly has none.
  const hasBreadboard = report.leftOut.some((l) => l.reason === "breadboard");
  const direct = (led: string, pin: string) =>
    (at.get(key({ part: led, pin })) ?? []).some((i) => {
      const c = conns[i];
      const other = c.ra && c.ra.part === led && c.ra.pin === pin ? c.rb : c.ra;
      return !!other && other.part !== led && chosen.has(other.part);
    });
  for (const c of comingIn) {
    if (c.type !== "wokwi-led" || foldedLegs.has(key({ part: c.id, pin: "A" })) || foldedLegs.has(key({ part: c.id, pin: "C" }))) continue;
    if (!hasBreadboard || (direct(c.id, "A") && direct(c.id, "C"))) report.notes.push({ code: "led-bare", id: c.id });
  }

  let overLimit = false;
  conns.forEach((c, i) => {
    if (consumed.has(i) || overLimit) return;
    const ra = c.ra && (rewrite.get(key(c.ra)) ?? c.ra);
    const rb = c.rb && (rewrite.get(key(c.rb)) ?? c.rb);
    const a = ra ? refText(ra) : c.a;
    const b = rb ? refText(rb) : c.b;
    if (!ra || !rb) {
      report.wiresLeftOut.push({ a, b, reason: "unreadable" });
      return;
    }
    const ends: string[] = [];
    for (const r of [ra, rb]) {
      if (!byId.has(r.part)) {
        report.wiresLeftOut.push({ a, b, reason: "no-such-part", part: r.part });
        return;
      }
      const ch = chosen.get(r.part);
      if (!ch) {
        report.wiresLeftOut.push({ a, b, reason: "part-left-out", part: r.part });
        return;
      }
      const pin = Object.hasOwn(ch.entry.pins, r.pin) ? ch.entry.pins[r.pin] : undefined;
      if (!pin) {
        report.wiresLeftOut.push({ a, b, reason: "no-such-pin", part: r.part });
        return;
      }
      ends.push(pin);
    }
    const pa = { part: placedId.get(ra.part)!, pin: ends[0] };
    const pb = { part: placedId.get(rb.part)!, pin: ends[1] };
    if (pa.part === pb.part && pa.pin === pb.pin) {
      report.wiresLeftOut.push({ a, b, reason: "same-pin", part: ra.part });
      return;
    }
    const r = addWire(design, pa, pb);
    if (r.atLimit) {
      overLimit = true;
      return;
    }
    design = r.design; // a repeat of a wire already made changes nothing
  });
  if (overLimit) return fail("wokwi-limit-wires", `This project has more than the ${MAX_WIRES} wires a design can hold.`, { max: String(MAX_WIRES) });
  report.wires = design.wires.length;

  // 6. Whatever was built must be a design the app itself would open.
  try {
    design = parseDesign(JSON.parse(JSON.stringify(design)));
  } catch (e) {
    return e instanceof CodedError ? fail(e.code, e.message, e.params) : fail("design-damaged", "This design file is damaged or from a newer version of Vizio.");
  }
  return { ok: true, design, report };
}
