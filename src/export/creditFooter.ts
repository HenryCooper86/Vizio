// The credit footer under an exported diagram (R179): a thin rule, the
// design's name, "Made with Vizio" with the site address, and a QR code of the
// design's share link. Pure drawing; the encoding is in credit.ts. Always
// light: it uses the LIGHT palette, black modules on white, never the theme.
// Every word is a React text node, so a design's name shows as typed.

import { createElement as h, type ReactNode } from "react";
import { exportMessages } from "../i18n/export";
import type { Lang } from "../i18n/lang";
import { LIGHT } from "../ui/palette";

export const SITE_ADDRESS = "vizio.bionicloud.net";

/**
 * A QR code only goes in when the link fits version 30 at error correction L
 * (1732 bytes of link, 137 modules), drawn 2 units a module: the picture is
 * made at twice its size, so a module is 4 pixels in the PNG, the least that
 * scans well from a screen, and the code is never more than 290 units high,
 * about a third of an ordinary diagram and not the larger part of the
 * picture. A bigger version would need smaller modules or a code larger than
 * the drawing, so a longer link gets no code at all (never a code of
 * something else).
 */
export const QR_MAX_VERSION = 30;
export const QR_MODULE = 2;
/** The quiet zone the QR standard asks for, in modules, on every side. */
const QUIET = 4;

export type Credit = {
  /** The design's name. */
  name: string;
  /** The share link's modules (true is dark), or null when the link is too long for a scannable code. */
  qr: boolean[][] | null;
};

const MARGIN = 32;
const PAD = 16;
const NAME_SIZE = 15;
const SMALL_SIZE = 12;
const MIN_TEXT_WIDTH = 300;

/** Roughly how wide `s` is at `size`: wide characters (Chinese) a full em, the rest 0.58. */
function textWidth(s: string, size: number): number {
  let em = 0;
  for (const ch of s) em += (ch.codePointAt(0) ?? 0) > 0x2e80 ? 1 : 0.58;
  return em * size;
}

/** `s` cut with an ellipsis so it fits in `max` units. */
export function fitText(s: string, size: number, max: number): string {
  if (textWidth(s, size) <= max) return s;
  const chars = [...s];
  while (chars.length > 1 && textWidth(chars.join("") + "…", size) > max) chars.pop();
  return chars.join("") + "…";
}

/** Run-length path of the dark modules: one rectangle per run in a row. */
export function qrPath(qr: boolean[][]): string {
  let d = "";
  qr.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      if (!row[x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end]) end++;
      d += `M${x} ${y}h${end - x}v1h${x - end}z`;
      x = end;
    }
  });
  return d;
}

export type Footer = {
  /** The page's width, which may grow so the footer fits. */
  width: number;
  /** The height the footer adds. */
  height: number;
  /** Its parts, drawn in the page's own coordinates. */
  nodes: ReactNode[];
};

/** The footer for a page at (`vx`, `vy`) that is `w` wide and `ht` tall; it goes below. */
export function creditFooter(credit: Credit, lang: Lang, vx: number, vy: number, w: number, ht: number): Footer {
  const m = exportMessages[lang];
  const qr = credit.qr;
  const box = qr ? (qr.length + 2 * QUIET) * QR_MODULE : 0;
  const beside = box ? box + 2 * PAD : 0; // the code and the gap before it
  const width = Math.max(w, 2 * MARGIN + MIN_TEXT_WIDTH + beside);
  const content = Math.max(box, 3 * 20);
  const height = PAD + content + PAD;
  const top = vy + ht;
  const left = vx + MARGIN;
  const textMax = width - 2 * MARGIN - beside;
  const line = (n: number) => top + PAD + 14 + n * 20;
  const nodes: ReactNode[] = [
    h("line", { key: "credit-rule", x1: left, y1: top, x2: vx + width - MARGIN, y2: top, stroke: LIGHT.partBorder, strokeWidth: 1 }),
    h("g", { key: "credit-text", "data-layer": "credit" },
      credit.name
        ? h("text", { x: left, y: line(0), fontSize: NAME_SIZE, fontWeight: 600, fill: LIGHT.text }, fitText(credit.name, NAME_SIZE, textMax))
        : null,
      h("text", { x: left, y: line(1), fontSize: SMALL_SIZE, fill: LIGHT.sub }, fitText(m.creditMade(SITE_ADDRESS), SMALL_SIZE, textMax)),
      qr ? h("text", { x: left, y: line(2), fontSize: SMALL_SIZE, fill: LIGHT.sub }, fitText(m.creditScan, SMALL_SIZE, textMax)) : null,
    ),
  ];
  if (qr) {
    const x = vx + width - MARGIN - box;
    const y = top + PAD;
    nodes.push(
      h("g", { key: "credit-qr", "data-layer": "qr" },
        h("rect", { x, y, width: box, height: box, fill: "#FFFFFF" }),
        h("path", {
          d: qrPath(qr),
          fill: "#000000",
          shapeRendering: "crispEdges",
          transform: `translate(${x + QUIET * QR_MODULE} ${y + QUIET * QR_MODULE}) scale(${QR_MODULE})`,
        }),
      ),
    );
  }
  return { width, height, nodes };
}
