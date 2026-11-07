// Touch helpers for the diagram: what a finger is over, where each pin is drawn,
// the hint for a wire waiting by touch, and the pinch-zoom maths.

import type { Design, PinRef, PortRef } from "../design/types";
import { findPort } from "../design/ports";
import type { Lang } from "../i18n/lang";
import { partText, pinLabelText } from "../i18n/partText";
import type { UiMessages } from "../i18n/ui";
import { findPin } from "./SelectionCard";
import { CLEAR_MARGIN, TOUCH_RADIUS } from "./touchPick";
import { clampZoom, panBy, zoomTo, type Viewport } from "./viewport";

export type Point = { x: number; y: number };
/** One end of a connection being made: a pin (for a wire) or a port (for a cable). */
export type End = { kind: "pin"; ref: PinRef } | { kind: "port"; ref: PortRef };
/** What a touch tap acts on when the finger lifts. */
export type TapTarget =
  | { kind: "end"; end: End; label?: boolean } // label: the pin's text, not its circle
  | { kind: "part" | "wire" | "cable"; id: string }
  | { kind: "canvas" };
/** A finger that may be a tap: what it went down on, and where (client coordinates). */

export const ENDS = "[data-pin], [data-port]";

/** The hint for a wire waiting by touch: the part's own name and the catalog's label. */
export function hintFor(d: Design, e: End, ui: UiMessages, lang: Lang): string | null {
  if (e.kind === "pin") {
    const found = findPin(d, e.ref);
    return found && ui.diagram.waiting(found.part.name, pinLabelText(lang, found.pin.label), "pin");
  }
  const found = findPort(d, e.ref);
  return found && ui.diagram.waiting(found.part.name, partText(lang, found.part.type).port(found.port.id), "port");
}

type Box = { left: number; top: number; right: number; bottom: number };
const inside = (b: Box, p: Point) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;

/** What sits over the diagram and hides the pins under it. */
export const COVERS = ".wire-hint, .selection-card, .warn-badge, .warn-list, .tutorial-card";
/** Ends farther than this (screen px) from a tap can't change what it picks. */
const PICK_REACH = TOUCH_RADIUS + CLEAR_MARGIN;

/**
 * Where each pin and port is drawn, in client coordinates. A pin is measured
 * by its circles (all centred on the pin), not its group, whose label would
 * pull the centre to one side. `hidden`: the centre is outside the canvas or
 * the window, or under the hint strip, the selection card, the warnings or the
 * tutorial card. Where the browser can say what is on top at a point, an end
 * near the tap is also hidden unless it is itself on top at its centre, so
 * anything else drawn over it counts too. A hidden end still counts as near,
 * but is never picked.
 */
export function endCentres(
  svg: SVGSVGElement | null,
  tap: Point,
): { item: { end: End; hidden: boolean }; x: number; y: number }[] {
  if (!svg) return [];
  const topmost = typeof document.elementFromPoint === "function";
  const c = svg.getBoundingClientRect();
  const view: Box = {
    left: Math.max(c.left, 0),
    top: Math.max(c.top, 0),
    right: Math.min(c.right, window.innerWidth),
    bottom: Math.min(c.bottom, window.innerHeight),
  };
  const covers = [...document.querySelectorAll(COVERS)].map((el) => el.getBoundingClientRect());
  return [...svg.querySelectorAll(ENDS)].flatMap((el) => {
    const end = endOf(el);
    if (!end) return [];
    const r = (el.querySelector("circle, .port-pill") ?? el).getBoundingClientRect();
    const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    let hidden = !inside(view, at) || covers.some((b) => inside(b, at));
    if (!hidden && topmost && distance(at, tap) <= PICK_REACH) {
      const top = document.elementFromPoint(at.x, at.y);
      hidden = !top || !el.contains(top);
    }
    return [{ item: { end, hidden }, ...at }];
  });
}

/** The pin or port an element is, if any. */
export function endOf(el: Element | null | undefined): End | null {
  const pin = el?.getAttribute("data-pin");
  const v = pin ?? el?.getAttribute("data-port");
  const i = v ? v.indexOf(":") : -1;
  if (!v || i <= 0) return null;
  const part = v.slice(0, i);
  const id = v.slice(i + 1);
  return pin ? { kind: "pin", ref: { part, pin: id } } : { kind: "port", ref: { part, port: id } };
}

/** What a finger went down on, in the order a mouse press checks them. */
export function tapTargetOf(el: Element): TapTarget {
  const end = endOf(el.closest(ENDS));
  if (end) return { kind: "end", end, label: !!el.closest("text") };
  for (const kind of ["wire", "cable", "part"] as const) {
    const hit = el.closest(`[data-${kind}]`);
    if (hit) return { kind, id: hit.getAttribute(`data-${kind}`)! };
  }
  return { kind: "canvas" };
}

export const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The view for a pinch: zoomed by how far the fingers have spread, about where
 * their midpoint started, then panned by how far the midpoint has moved. The
 * canvas point that was under the starting midpoint stays under the midpoint.
 */
export function pinchView(view: Viewport, start: [Point, Point], now: [Point, Point]): Viewport {
  const d0 = distance(...start);
  const ratio = d0 > 0 ? distance(...now) / d0 : 1;
  const m0 = midpoint(...start);
  const m1 = midpoint(...now);
  return panBy(zoomTo(view, m0, clampZoom(view.zoom * ratio)), m1.x - m0.x, m1.y - m0.y);
}

