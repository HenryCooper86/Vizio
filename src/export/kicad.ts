// The KiCad schematic export (.kicad_sch), so a maker can take a design on
// into KiCad and a circuit board. Pure: the same design (and date) gives the
// same file, byte for byte, because every UUID is a hash of the ids it
// stands for.
//
// Each placed part is a symbol defined in the file's own `lib_symbols` (no
// library is needed): a rectangle with one pin per pin of the part for its
// settings, and the pins of each port a cable plugs into. A pin's name is
// its label as Vizio prints it and its number is Vizio's pin id, never a
// physical pin or pad number: a footprint the maker assigns later must fail
// to match visibly rather than map a wrong pin. Pins are joined by net
// labels at their ends (KiCad joins same-named labels on a sheet), one per
// pin of every net `buildNets` gives, so the netlist KiCad makes joins
// exactly the pins Vizio joins (kicad.cli.test.ts holds every example to it).

import { analyzePower, buildNets, isIdleLine, pinKey, type Net, type PowerState } from "../checks/nets";
import { cableName, portLabel } from "../design/ports";
import type { Design, PinRef, PlacedPart } from "../design/types";
import { kicadMessages } from "../i18n/export";
import type { Lang } from "../i18n/lang";
import { partText, pinLabelText } from "../i18n/partText";
import { getPart } from "../parts/catalog";
import { resolvePins, type PartDef, type PinDef, type PinKind } from "../parts/types";
import { slugOf } from "./slug";

/**
 * KiCad 8's schematic file format, so KiCad 8, 9 and 10 all open the file
 * (a newer KiCad reads older formats; an older one refuses a newer file).
 * Every token written is one KiCad 8 already had. Checked against the
 * format's history:
 * - left out, added after KiCad 8: `(embedded_fonts no)` (KiCad 9), a
 *   property's `(hide yes)` (KiCad 9; KiCad 8 puts a bare `hide` inside
 *   `effects`, which is what is written), `body_style`, `in_pos_files`,
 *   `duplicate_pin_numbers_are_jumpers` and `jumper_pin_groups` (KiCad 9/10);
 * - kept, already in KiCad 8 (format 20231120): `generator_version`,
 *   `exclude_from_sim` on symbols, quoted UUIDs, the `Description`
 *   property, properties without an `(id …)`, and the `dnp`, `instances`
 *   and `sheet_instances` blocks (KiCad 7);
 * - unsure, so left out: `exclude_from_sim` on a text item (it is optional
 *   and defaults to no).
 * kicad.cli.test.ts reads every example with kicad-cli (KiCad 10 at the time
 * of writing); no test runs KiCad 8 itself.
 */
export const KICAD_SCH_VERSION = 20231120;
/** The library nickname of the symbols the file defines for itself. */
export const KICAD_LIB = "vizio";

export type KicadSymbol = {
  part: PlacedPart;
  def: PartDef;
  /** The reference designator, as U1, M2, BT1. */
  ref: string;
  /** Left column, then right column, each in the part's own pin order. */
  left: PinDef[];
  right: PinDef[];
  /** The `lib_symbols` entry it uses (shared by parts of one type with the same pins). */
  libName: string;
};
export type KicadNet = { name: string; pins: PinRef[] };
export type KicadPlan = {
  symbols: KicadSymbol[];
  /** Vizio's nets, in `buildNets` order, with the label name each gets. */
  nets: KicadNet[];
  /** Placed parts with no part data, left off the sheet. */
  leftOut: PlacedPart[];
};

// ---- what goes on the sheet

// Only where the kind says for certain what the pin does; everything else is
// passive, which KiCad's checks treat as "anything goes".
const PIN_TYPE: Record<PinKind, string> = {
  ground: "power_in",
  "power-in": "power_in",
  "power-out": "power_out",
  "power-rail": "passive", // gives power or takes it, depending on how the part is fed
  io: "bidirectional",
  input: "input",
  output: "output",
  shifted: "passive",
  "motor-out": "output",
  "motor-in": "passive",
  contact: "passive",
  reserved: "passive",
};

// A few part types have a designator of their own; the rest go by category.
const PREFIX_BY_TYPE: Record<string, string> = {
  "led-5mm": "D",
  "potentiometer-10k": "RV",
  "buzzer-ky006": "BZ",
};

function prefixOf(def: PartDef, pins: PinDef[]): string {
  const own = PREFIX_BY_TYPE[def.id];
  if (own) return own;
  if (def.switches?.length) return def.switches.some((s) => s.when === "on" || s.when === "off") ? "K" : "SW";
  switch (def.category) {
    case "Motors":
      return "M";
    case "Power":
      if (pins.some((p) => p.usableFraction)) return "BT";
      return def.alwaysPowered ? "PS" : "U";
    default:
      return "U";
  }
}

/** The part's pins on the sheet: every pin but the lines of a port with no cable. */
function sheetPins(d: Design, part: PlacedPart, def: PartDef): PinDef[] {
  return resolvePins(def, part.settings).filter((p) => !isIdleLine(d, part.id, p));
}

// Label text: ASCII letters, digits and + - . _ only, so nothing in it reads
// as KiCad markup, a bus, a sheet path or a text variable.
function labelSafe(s: string): string {
  return s
    .replace(/[−–—]/g, "-")
    .replace(/[^A-Za-z0-9_.+-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** 5 → "5V", 3.3 → "3V3", 7.4 → "7V4": KiCad's own way of naming a supply. */
export function voltName(v: number): string {
  const cents = Math.round(v * 100);
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  return frac ? `${whole}V${String(frac).padStart(2, "0").replace(/0+$/, "")}` : `${whole}V`;
}

/**
 * The supply's name where Vizio's data says what the net is: GND for a
 * ground net with no live supply on it, +5V for a net whose live sources all
 * give the same sourced voltage and no ground. Otherwise null.
 */
function powerName(net: Net, power: PowerState): string | null {
  const hasGround = net.pins.some((p) => p.def.kind === "ground");
  const v = power.netVolts.get(net.id);
  if (hasGround) return v ? null : "GND";
  if (!v || v.estimate) return null;
  const each = v.sources.map((s) => s.def.volts ?? s.def.maxVolts);
  if (each.some((f) => !f || f.estimate || f.value !== v.volts)) return null;
  return `+${voltName(v.volts)}`;
}

/** Everything the sheet holds, without its drawing. */
export function kicadPlan(d: Design): KicadPlan {
  const symbols: KicadSymbol[] = [];
  const leftOut: PlacedPart[] = [];
  const counts = new Map<string, number>();
  const libs = new Map<string, string>(); // pin signature → lib name
  const libNames = new Set<string>();
  for (const part of d.parts) {
    const def = getPart(part.type);
    if (!def) {
      leftOut.push(part);
      continue;
    }
    const pins = sheetPins(d, part, def);
    const prefix = prefixOf(def, pins);
    const n = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, n);
    const sig = `${def.id}\0${pins.map((p) => `${p.id}\u0001${p.label}\u0001${p.kind}\u0001${p.side}`).join("\0")}`;
    let libName = libs.get(sig);
    if (!libName) {
      const base = labelSafe(def.id) || "part";
      libName = base;
      for (let i = 2; libNames.has(libName); i++) libName = `${base}_v${i}`;
      libNames.add(libName);
      libs.set(sig, libName);
    }
    symbols.push({
      part,
      def,
      ref: `${prefix}${n}`,
      left: pins.filter((p) => p.side === "left" || p.side === "top"),
      right: pins.filter((p) => p.side === "right" || p.side === "bottom"),
      libName,
    });
  }

  const vizioNets = buildNets(d);
  const power = analyzePower(d, vizioNets);
  const byPart = new Map(symbols.map((s) => [s.part.id, s]));
  const used = new Set<string>(); // lower case: KiCad warns of labels that differ only in case
  const nets: KicadNet[] = vizioNets.map((net) => {
    const first = net.pins.find((p) => byPart.get(p.ref.part)?.def.category === "Boards") ?? net.pins[0];
    const ref = byPart.get(first.ref.part)?.ref ?? "X";
    const base = powerName(net, power) ?? `Net-${ref}-${labelSafe(first.def.label) || labelSafe(first.def.id)}`;
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base}_${i}`;
    used.add(name.toLowerCase());
    return { name, pins: net.pins.map((p) => p.ref) };
  });
  return { symbols, nets, leftOut };
}

// ---- s-expressions

type Node = { head: string; items: (string | Node)[] };
const node = (head: string, ...items: (string | Node | undefined | false)[]): Node => ({
  head,
  items: items.filter((x): x is string | Node => typeof x === "string" || (typeof x === "object" && !!x)),
});

// Control characters and the bidirectional overrides never reach the file.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f‪-‮⁦-⁩]/g;

/** A quoted string: backslashes, quotes and line breaks escaped as KiCad's reader takes them. */
export function quote(s: string): string {
  const body = s
    .replace(CONTROL, "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t");
  return `"${body}"`;
}

/**
 * Text KiCad shows as written: `~{`, `^{`, `_{` (overbar, superscript,
 * subscript) and `${` (a text variable) are broken apart, and a lone "~"
 * (KiCad's "no name") is kept visible.
 */
export function shownText(s: string): string {
  const t = s.replace(/([~^_$])\{/g, "$1 {");
  return t === "~" ? "~ " : t;
}

/** One line of shown text: line breaks and runs of spaces become one space. */
const oneLine = (s: string) => shownText(s.replace(CONTROL, "").replace(/\s+/g, " ").trim());

const num = (v: number): string => {
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) ? "0" : String(r);
};

function serialize(n: Node, indent = ""): string {
  const atoms = n.items.every((x) => typeof x === "string");
  if (atoms) return `${indent}(${[n.head, ...(n.items as string[])].join(" ")})`;
  const lead: string[] = [n.head];
  let i = 0;
  while (i < n.items.length && typeof n.items[i] === "string") lead.push(n.items[i++] as string);
  const lines = [`${indent}(${lead.join(" ")}`];
  for (; i < n.items.length; i++) {
    const x = n.items[i];
    lines.push(typeof x === "string" ? `${indent}\t${x}` : serialize(x, `${indent}\t`));
  }
  lines.push(`${indent})`);
  return lines.join("\n");
}

// ---- deterministic UUIDs

/** A UUID (version 8, RFC 9562's custom kind) hashed from the strings: the same ids give the same UUID. */
export function uuidOf(...parts: string[]): string {
  const s = parts.join("\u0000");
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  const hex = [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, "0")).join("");
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// ---- drawing

const G = 2.54; // KiCad's 100 mil grid: every pin end and label sits on it
const FONT = 1.27;
const NUMBER_FONT = 1.016; // pin numbers, smaller so a long Vizio pin id stays short
const NAME_OFFSET = 1.016;
const GAP = 2 * G;
const MARGIN = 8 * G;
const TITLE_BLOCK = 16 * G; // room left at the bottom for KiCad's title block
const LINE = 2.2; // a text line's height at FONT
const snapUp = (v: number) => Math.ceil(v / G - 1e-9) * G;

/** A generous width for text in KiCad's font at FONT size: wide characters count wider. */
function textWidth(s: string): number {
  let w = 0;
  for (const c of s) w += (c.codePointAt(0) ?? 0) > 0x2e7f ? 1.7 : 1.2;
  return w;
}

const font = (size = FONT) => node("effects", node("font", node("size", num(size), num(size))));
const fontJustified = (justify: string, hide?: boolean) =>
  node("effects", node("font", node("size", num(FONT), num(FONT))), node("justify", ...justify.split(" ")), hide && "hide");
const at = (x: number, y: number, angle = 0) => node("at", num(x), num(y), num(angle));

type Placed = KicadSymbol & {
  /** The body's top-left corner on the sheet. */
  x: number;
  y: number;
  width: number;
  /** Every pin's length: room for the longest pin number above its line. */
  pinLen: number;
  rows: number;
  names: Map<string, string>; // pin id → shown name
  showName: boolean;
};

type Box = { left: number; right: number; top: number; bottom: number };

function measure(s: KicadSymbol, lang: Lang, labelOf: Map<string, string>) {
  const names = new Map<string, string>();
  for (const p of [...s.left, ...s.right]) names.set(p.id, oneLine(pinLabelText(lang, p.label)));
  const widest = (pins: PinDef[]) => Math.max(0, ...pins.map((p) => textWidth(names.get(p.id)!)));
  const nameL = widest(s.left);
  const nameR = widest(s.right);
  const both = s.left.length > 0 && s.right.length > 0;
  const width = snapUp(Math.max(nameL + nameR + 2 * NAME_OFFSET + (both ? 2 * G : G), 4 * G));
  const rows = Math.max(s.left.length, s.right.length, 1);
  const pinLen = snapUp(Math.max(G, ...[...s.left, ...s.right].map((p) => textWidth(p.id) * (NUMBER_FONT / FONT) + FONT)));
  const labelW = (pins: PinDef[]) =>
    Math.max(0, ...pins.map((p) => labelOf.get(pinKey({ part: s.part.id, pin: p.id }))).map((l) => (l ? textWidth(l) + FONT : 0)));
  const showName = oneLine(s.part.name) !== oneLine(s.def.name);
  const heading = Math.max(textWidth(s.ref), textWidth(oneLine(s.def.name)), showName ? textWidth(oneLine(s.part.name)) : 0);
  const box: Box = {
    left: -pinLen - labelW(s.left),
    right: Math.max(width + pinLen + labelW(s.right), heading),
    top: -2 * G,
    bottom: (rows + 1) * G + (showName ? 2 * G : 0),
  };
  return { names, width, pinLen, rows, showName, box };
}

const PAPERS: [string, number, number][] = [
  ["A4", 297, 210],
  ["A3", 420, 297],
  ["A2", 594, 420],
  ["A1", 841, 594],
  ["A0", 1189, 841],
];

/**
 * Shelves, in design order, no symbol's box touching another's: rows as wide
 * as the smallest paper the whole drawing then fits on, or, past A0, as wide
 * as the design's area suggests on a paper of its own size.
 */
function layout(plan: KicadPlan, lang: Lang, labelOf: Map<string, string>, textW: number, textH: number) {
  const measured = plan.symbols.map((s) => ({ s, m: measure(s, lang, labelOf) }));
  const w = (b: Box) => b.right - b.left;
  const h = (b: Box) => b.bottom - b.top;
  const pack = (rowMax: number) => {
    const placed: Placed[] = [];
    let cursor = MARGIN;
    let rowTop = snapUp(MARGIN + textH + GAP);
    let rowBottom = rowTop;
    let right = MARGIN + textW;
    for (const { s, m } of measured) {
      if (cursor > MARGIN && cursor + w(m.box) > MARGIN + rowMax) {
        cursor = MARGIN;
        rowTop = snapUp(rowBottom + GAP);
      }
      const x = snapUp(cursor - m.box.left);
      const y = snapUp(rowTop - m.box.top);
      placed.push({ ...s, x, y, width: m.width, pinLen: m.pinLen, rows: m.rows, names: m.names, showName: m.showName });
      cursor = x + m.box.right + GAP;
      right = Math.max(right, x + m.box.right);
      rowBottom = Math.max(rowBottom, y + m.box.bottom);
    }
    return { placed, needW: right + MARGIN, needH: Math.max(rowBottom, MARGIN + textH) + TITLE_BLOCK };
  };
  for (const [name, pw, ph] of PAPERS) {
    const p = pack(pw - 2 * MARGIN);
    if (p.needW <= pw && p.needH <= ph) return { placed: p.placed, size: node("paper", quote(name)) };
  }
  const area = measured.reduce((a, { m }) => a + (w(m.box) + GAP) * (h(m.box) + GAP), 0);
  const p = pack(Math.max(textW, ...measured.map(({ m }) => w(m.box)), Math.sqrt(area * 2)));
  const round = (v: number) => Math.ceil(v / 10) * 10;
  return { placed: p.placed, size: node("paper", quote("User"), num(round(p.needW)), num(round(p.needH))) };
}

/**
 * A part's power outputs that a tie joins to an earlier one (the Pi's two 3V3 pins): one rail, so only
 * the first is drawn as a power output. KiCad's checks call two joined power outputs an error.
 */
function tiedPowerOuts(def: PartDef, pins: PinDef[]): Set<string> {
  const kindOf = new Map(pins.map((p) => [p.id, p.kind]));
  const later = new Set<string>();
  for (const tie of def.ties ?? []) tie.filter((id) => kindOf.get(id) === "power-out").slice(1).forEach((id) => later.add(id));
  return later;
}

function libSymbol(s: Placed): Node {
  const name = s.libName;
  const demoted = tiedPowerOuts(s.def, [...s.left, ...s.right]);
  const prop = (key: string, value: string, x: number, y: number, hide?: boolean) =>
    node("property", quote(key), quote(value), at(x, y), fontJustified("left", hide));
  const pin = (p: PinDef, side: "left" | "right", row: number) =>
    node(
      "pin",
      demoted.has(p.id) ? "passive" : PIN_TYPE[p.kind],
      "line",
      side === "left" ? at(-s.pinLen, -(row + 1) * G, 0) : at(s.width + s.pinLen, -(row + 1) * G, 180),
      node("length", num(s.pinLen)),
      node("name", quote(s.names.get(p.id)!), font()),
      node("number", quote(p.id), font(NUMBER_FONT)),
    );
  return node(
    "symbol",
    quote(`${KICAD_LIB}:${name}`),
    node("pin_names", node("offset", num(NAME_OFFSET))),
    node("exclude_from_sim", "no"),
    node("in_bom", "yes"),
    node("on_board", "yes"),
    prop("Reference", s.ref.replace(/\d+$/, ""), 0, 1.5 * G),
    prop("Value", oneLine(s.def.name), 0, 0.5 * G),
    prop("Footprint", "", 0, 0, true),
    prop("Datasheet", datasheetOf(s.def), 0, 0, true),
    node(
      "symbol",
      quote(`${name}_0_1`),
      node(
        "rectangle",
        node("start", "0", "0"),
        node("end", num(s.width), num(-(s.rows + 1) * G)),
        node("stroke", node("width", "0.254"), node("type", "default")),
        node("fill", node("type", "background")),
      ),
    ),
    node("symbol", quote(`${name}_1_1`), ...s.left.map((p, i) => pin(p, "left", i)), ...s.right.map((p, i) => pin(p, "right", i))),
  );
}

/** The part's first document, when it is a web address (an own part's figures have none). */
function datasheetOf(def: PartDef): string {
  return def.sources.find((u) => /^https?:\/\//.test(u)) ?? "";
}

function instance(s: Placed, d: Design, root: string, project: string, lang: Lang): Node {
  const id = (...k: string[]) => uuidOf(d.id, "symbol", s.part.id, ...k);
  const prop = (key: string, value: string, x: number, y: number, hide?: boolean) =>
    node("property", quote(key), quote(value), at(x, y), fontJustified("left", hide));
  const description = partText(lang, s.def.id).description;
  return node(
    "symbol",
    node("lib_id", quote(`${KICAD_LIB}:${s.libName}`)),
    at(s.x, s.y),
    node("unit", "1"),
    node("exclude_from_sim", "no"),
    node("in_bom", "yes"),
    node("on_board", "yes"),
    node("dnp", "no"),
    node("uuid", quote(id())),
    prop("Reference", s.ref, s.x, s.y - 1.5 * G),
    prop("Value", oneLine(s.def.name), s.x, s.y - 0.5 * G),
    prop("Footprint", "", s.x, s.y, true),
    prop("Datasheet", datasheetOf(s.def), s.x, s.y, true),
    prop("Description", oneLine(description), s.x, s.y, true),
    prop("Vizio name", oneLine(s.part.name), s.x, s.y + (s.rows + 1) * G + G, !s.showName),
    prop("Vizio part", s.def.id, s.x, s.y, true),
    prop("Vizio id", s.part.id, s.x, s.y, true),
    ...[...s.left, ...s.right].map((p) => node("pin", quote(p.id), node("uuid", quote(id("pin", p.id))))),
    node("instances", node("project", quote(project), node("path", quote(`/${root}`), node("reference", quote(s.ref)), node("unit", "1")))),
  );
}

export type KicadOptions = {
  /** The date written on the sheet, YYYY-MM-DD. Default: today. */
  date?: string;
};

const today = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
};

/** The sheet's note: the design's name, where it came from, what the pin numbers are, and the cables. */
function noteLines(d: Design, plan: KicadPlan, lang: Lang, date: string, joined: Set<string>): string[] {
  const m = kicadMessages[lang];
  const lines = [oneLine(d.name) || "Vizio", m.exported(date), m.pinNumbers, m.labels];
  if (d.cables.length) {
    lines.push(m.cablesHead);
    for (const c of d.cables)
      lines.push(
        `- ${oneLine(m.cable(cableName(d, c.a, c.b, lang), portLabel(d, c.a, lang), portLabel(d, c.b, lang)))}${joined.has(c.id) ? "" : m.cableNoPins}`,
      );
  }
  if (plan.leftOut.length) lines.push(oneLine(m.leftOut(plan.leftOut.map((p) => oneLine(p.name)))));
  return lines;
}

/** The design as a KiCad schematic file, its words in `lang`. */
export function kicadSchematic(d: Design, lang: Lang = "en", options: KicadOptions = {}): string {
  const date = options.date ?? today();
  const m = kicadMessages[lang];
  const plan = kicadPlan(d);
  const labelOf = new Map<string, string>();
  for (const n of plan.nets) for (const r of n.pins) labelOf.set(pinKey(r), n.name);
  const joined = new Set(buildNets(d).flatMap((n) => n.wireIds));
  const lines = noteLines(d, plan, lang, date, joined);
  const textW = Math.max(...lines.map(textWidth));
  const textH = lines.length * LINE;
  const { placed, size } = layout(plan, lang, labelOf, textW, textH);

  const root = uuidOf(d.id, "sheet");
  const project = slugOf(d.name);
  const libs: Node[] = [];
  const seen = new Set<string>();
  for (const s of placed)
    if (!seen.has(s.libName)) {
      seen.add(s.libName);
      libs.push(libSymbol(s));
    }

  const labels: Node[] = [];
  for (const s of placed) {
    const put = (pins: PinDef[], side: "left" | "right") =>
      pins.forEach((p, row) => {
        const name = labelOf.get(pinKey({ part: s.part.id, pin: p.id }));
        if (!name) return;
        const x = side === "left" ? s.x - s.pinLen : s.x + s.width + s.pinLen;
        const y = s.y + (row + 1) * G;
        labels.push(
          node(
            "label",
            quote(name),
            at(x, y, side === "left" ? 180 : 0),
            fontJustified(side === "left" ? "right bottom" : "left bottom"),
            node("uuid", quote(uuidOf(d.id, "label", s.part.id, p.id))),
          ),
        );
      });
    put(s.left, "left");
    put(s.right, "right");
  }

  const doc = node(
    "kicad_sch",
    node("version", String(KICAD_SCH_VERSION)),
    node("generator", quote("vizio")),
    node("generator_version", quote("1.0")),
    node("uuid", quote(root)),
    size,
    node(
      "title_block",
      node("title", quote(oneLine(d.name))),
      node("date", quote(date)),
      node("comment", "1", quote(m.titleComment)),
    ),
    node("lib_symbols", ...libs),
    node(
      "text",
      quote(lines.join("\n")),
      at(MARGIN, MARGIN),
      fontJustified("left top"),
      node("uuid", quote(uuidOf(d.id, "note"))),
    ),
    ...labels,
    ...placed.map((s) => instance(s, d, root, project, lang)),
    node("sheet_instances", node("path", quote("/"), node("page", quote("1")))),
  );
  return `${serialize(doc)}\n`;
}
