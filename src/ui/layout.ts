// Single source of part-box geometry, shared by the screen and the exports.
// Pure: the same part always gives the same box. Pin positions are relative to
// the part's top-left corner.

import { getPart } from "../parts/catalog";
import { resolvePins, type PartDef, type PinDef, type SettingValues } from "../parts/types";
import type { Design, PinRef, PlacedPart, PortRef } from "../design/types";

export type PinPos = { pin: string; x: number; y: number; side: PinDef["side"] };

export const PIN_SPACING = 20;
export const HEADER_HEIGHT = 36;
export const BOARD_HEADER_HEIGHT = 48;
export const MIN_WIDTH = 168; // room for the icon tile plus a 120 px name
export const MIN_BOARD_WIDTH = 200;
export const PORT_STRIP = 34; // height of one row of port pills
export const PORT_PILL_H = 22;
export const PORT_GAP = 8;
export const PORT_PAD = 10;
const EDGE = 10; // gap between a side's first pin and the corner
export const SIDE_LABEL = 10; // font size of left/right pin labels and port pills
export const EDGE_LABEL = 9; // font size of top/bottom labels, which share 20 px columns
export const EDGE_LABEL_MAX = PIN_SPACING - 3; // room for one top/bottom label

const SIDE_LABEL_GAP = 14; // between a label and the middle, with pins on both sides
const ONE_SIDE_LABEL_GAP = 24; // with pins on one side: the pin inset and a margin

/** The room a left or right pin label has before it runs into the other side's labels or the box edge. */
export function sideLabelMax(width: number, bothSides: boolean): number {
  return bothSides ? width / 2 - SIDE_LABEL_GAP : width - ONE_SIDE_LABEL_GAP;
}

/** The room a port pill's label has inside the pill. */
export const pillLabelMax = (pillW: number) => pillW - 12;

/** A rough width for system-ui text, by character class; enough to decide when to squeeze or cut. */
export function textWidth(s: string, size: number, bold = false): number {
  let em = 0;
  for (const ch of s) {
    // Chinese characters and full-width punctuation are about 1 em wide.
    if (/[\u3000-\u9fff\uff00-\uffef]/.test(ch)) em += 1;
    else if (ch === " " || ch === "." || ch === "," || ch === ":" || ch === "|" || ch === "i" || ch === "l") em += 0.3;
    else if (/[A-Z0-9MW×−+%&@]/.test(ch)) em += /[MW@]/.test(ch) ? 0.85 : 0.68;
    else em += 0.54;
  }
  return em * size * (bold ? 1.06 : 1);
}

/** Where a port's socket is: its bottom centre (where cables attach) and the pill's width. */
export type PortPos = { port: string; x: number; y: number; w: number };

/** A pill's width: its label plus padding, never under 52, rounded up to even. */
export function pillWidth(label: string): number {
  const w = Math.max(52, label.length * 6.2 + 16);
  return Math.ceil(w / 2) * 2;
}

/**
 * Lay pills out left to right from PORT_PAD, starting a new row whenever the
 * next pill would pass `maxWidth` (a pill alone on a row may overflow).
 * Returns each pill's left edge and row.
 */
export function wrapPills(widths: number[], maxWidth: number): { x: number; row: number }[] {
  const out: { x: number; row: number }[] = [];
  let x = PORT_PAD;
  let row = 0;
  for (const w of widths) {
    if (x > PORT_PAD && x + w > maxWidth - PORT_PAD) {
      row++;
      x = PORT_PAD;
    }
    out.push({ x, row });
    x += w + PORT_GAP;
  }
  return out;
}

/** Every settings combination worth checking: booleans both ways, each choice option, numbers at their default. */
function settingsCombos(def: PartDef): SettingValues[] {
  let combos: SettingValues[] = [{}];
  for (const s of def.settings ?? []) {
    const values = s.type === "boolean" ? [true, false] : s.type === "choice" ? s.options.map((o) => o.value) : [s.default];
    combos = combos.flatMap((c) => values.map((v) => ({ ...c, [s.id]: v })));
  }
  return combos;
}

// Per definition, the narrowest width at which no left or right label is
// squeezed, in any setting: a label can change with a setting (the RDK S100's
// "(pin 35, off)"), and the box mustn't, or its right-side pins would move.
const labelWidths = new WeakMap<PartDef, number>();
function labelWidth(def: PartDef): number {
  let need = labelWidths.get(def);
  if (need !== undefined) return need;
  need = 0;
  for (const settings of settingsCombos(def)) {
    const pins = resolvePins(def, settings).filter((p) => !p.port);
    const left = pins.filter((p) => p.side === "left");
    const right = pins.filter((p) => p.side === "right");
    const longest = Math.max(0, ...[...left, ...right].map((p) => textWidth(p.label, SIDE_LABEL)));
    if (!longest) continue;
    // sideLabelMax(width) >= longest, rounded up to an even width.
    const w = left.length && right.length ? 2 * (longest + SIDE_LABEL_GAP) : longest + ONE_SIDE_LABEL_GAP;
    need = Math.max(need, Math.ceil(w / 2) * 2);
  }
  labelWidths.set(def, need);
  return need;
}

export function partBox(part: PlacedPart): { width: number; height: number; pins: PinPos[]; ports: PortPos[] } {
  const def = getPart(part.type);
  const isBoard = def?.category === "Boards";
  const header = isBoard ? BOARD_HEADER_HEIGHT : HEADER_HEIGHT;
  // Port line pins are not drawn or wired; only the port is.
  const defs = def ? resolvePins(def, part.settings).filter((p) => !p.port) : [];

  // Order by group (first appearance), then by the order in the definition.
  const groupOrder: string[] = [];
  for (const p of defs) if (!groupOrder.includes(p.group)) groupOrder.push(p.group);
  const ordered = defs
    .map((p, i) => ({ p, i }))
    .sort((a, b) => groupOrder.indexOf(a.p.group) - groupOrder.indexOf(b.p.group) || a.i - b.i)
    .map((x) => x.p);

  const bySide = (side: PinDef["side"]) => ordered.filter((p) => p.side === side);
  const left = bySide("left");
  const right = bySide("right");
  const top = bySide("top");
  const bottom = bySide("bottom");

  const span = (n: number) => (n ? n * PIN_SPACING + 2 * EDGE - PIN_SPACING : 0);
  const topH = top.length ? PIN_SPACING : 0;
  const bottomH = bottom.length ? PIN_SPACING : 0;

  // Wide enough for the longest left or right label, so it's never squeezed
  // (spec anti-goal: show fewer, not a smaller font). Version-1 parts' labels
  // all fit their old widths, so their boxes don't change. Widths come from
  // the raw (English) label, so in Chinese a label with a translated note can
  // be compressed slightly: the text is compressed, never clipped.
  let width = Math.max(
    isBoard ? MIN_BOARD_WIDTH : MIN_WIDTH,
    span(top.length),
    span(bottom.length),
    def ? labelWidth(def) : 0,
  );
  const bodyH = Math.max(span(left.length), span(right.length));
  const bodyEnd = topH + header + bodyH + bottomH; // where the box ends without ports

  // Ports: pills below the body. Right-side pins keep their x, so pills wrap
  // instead of widening the box; without right-side pins the box may widen.
  const portDefs = def?.ports ?? [];
  let pillW = portDefs.map((p) => pillWidth(p.label));
  if (portDefs.length && !right.length) {
    const need = pillW.reduce((a, w) => a + w, 0) + PORT_GAP * (pillW.length - 1) + 2 * PORT_PAD;
    width = Math.max(width, need);
  }
  pillW = pillW.map((w) => Math.min(w, width - 2 * PORT_PAD)); // the label squeezes to fit
  const laid = wrapPills(pillW, width);
  const rows = portDefs.length ? Math.max(...laid.map((l) => l.row)) + 1 : 0;
  const height = bodyEnd + rows * PORT_STRIP;
  const ports: PortPos[] = portDefs.map((p, i) => ({
    port: p.id,
    x: laid[i].x + pillW[i] / 2,
    y: bodyEnd + (laid[i].row + 1) * PORT_STRIP,
    w: pillW[i],
  }));

  const pins: PinPos[] = [];
  top.forEach((p, i) => pins.push({ pin: p.id, side: "top", x: EDGE + i * PIN_SPACING, y: 0 }));
  bottom.forEach((p, i) =>
    pins.push({ pin: p.id, side: "bottom", x: EDGE + i * PIN_SPACING, y: bodyEnd }),
  );
  left.forEach((p, i) =>
    pins.push({ pin: p.id, side: "left", x: 0, y: topH + header + EDGE + i * PIN_SPACING }),
  );
  right.forEach((p, i) =>
    pins.push({ pin: p.id, side: "right", x: width, y: topH + header + EDGE + i * PIN_SPACING }),
  );
  return { width, height, pins, ports };
}

/** A pin's position on the canvas, or null when the part or pin doesn't exist. */
export function pinPoint(d: Design, ref: PinRef): PinPos | null {
  const part = d.parts.find((p) => p.id === ref.part);
  const pin = part && partBox(part).pins.find((p) => p.pin === ref.pin);
  return part && pin ? { ...pin, x: part.x + pin.x, y: part.y + pin.y } : null;
}

/** Per part id, the ids of its ports that have a cable. */
export function usedPortsByPart(d: Design): Map<string, ReadonlySet<string>> {
  const m = new Map<string, Set<string>>();
  for (const c of d.cables)
    for (const end of [c.a, c.b]) {
      if (!m.has(end.part)) m.set(end.part, new Set());
      m.get(end.part)!.add(end.port);
    }
  return m;
}

/** A port's socket on the canvas, or null when the part or port doesn't exist. */
export function portPoint(d: Design, ref: PortRef): PortPos | null {
  const part = d.parts.find((p) => p.id === ref.part);
  const port = part && partBox(part).ports.find((p) => p.port === ref.port);
  return part && port ? { ...port, x: part.x + port.x, y: part.y + port.y } : null;
}

/** The area the parts cover on the canvas, or null for an empty design. */
export function designBounds(d: Design): { x: number; y: number; w: number; h: number } | null {
  if (!d.parts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of d.parts) {
    const { width, height } = partBox(p);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + width);
    y1 = Math.max(y1, p.y + height);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
