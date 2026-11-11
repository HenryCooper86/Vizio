// The area a design's drawing covers: its parts, its wires' routes, and its
// cables with their sag and labels. The export frames it; the screen's fit
// shows it, so a cable that hangs below the lowest part isn't cut off.

import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { cableLabelBox, cablePath, cableShape } from "./CableView";
import { designBounds } from "./layout";
import { LIGHT } from "./palette";
import { routeWires } from "./routing";

export type Extent = { x: number; y: number; w: number; h: number };

/** The drawing's bounding box on the canvas, or null for an empty design. */
export function diagramExtent(d: Design, lang: Lang = "en", routes = routeWires(d)): Extent | null {
  const b = designBounds(d);
  if (!b) return null;
  let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  const take = (p: { x: number; y: number }) => {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  };
  for (const pts of routes.values()) pts.forEach(take);
  // Cables sag below their sockets, and their labels sit on the sag, so both count too.
  for (const c of d.cables) {
    const shape = cableShape(d, c, lang, LIGHT);
    if (!shape) continue;
    cablePath(shape.from, shape.to).hull.forEach(take);
    const box = cableLabelBox(shape.from, shape.to, shape.name);
    take({ x: box.x, y: box.y });
    take({ x: box.x + box.w, y: box.y + box.h });
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
