// Pan and zoom as pure math. A canvas point c shows on screen at
//   screen = c * zoom + (x, y)
// where "screen" is relative to the diagram's top-left corner.

export type Viewport = { x: number; y: number; zoom: number }; // zoom 0.25–4
type Point = { x: number; y: number };

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
/** Fit never enlarges past 100%, so a single part doesn't fill the screen. */
const FIT_MAX_ZOOM = 1;
const DEFAULT: Viewport = { x: 0, y: 0, zoom: 1 };

/** How far a view zooms, and the closest a fit goes. The Picture view has its own (R186). */
export type ZoomLimits = { min: number; max: number; fit: number };
export const DIAGRAM_ZOOM: ZoomLimits = { min: MIN_ZOOM, max: MAX_ZOOM, fit: FIT_MAX_ZOOM };

export const clampZoom = (z: number, limits = DIAGRAM_ZOOM) => Math.min(limits.max, Math.max(limits.min, z));

export function screenToCanvas(v: Viewport, p: Point): Point {
  return { x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom };
}

export function canvasToScreen(v: Viewport, p: Point): Point {
  return { x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y };
}

/** Zoom by `factor`, keeping the canvas point under `screen` where it is. */
export function zoomAt(v: Viewport, screen: Point, factor: number, limits = DIAGRAM_ZOOM): Viewport {
  if (!Number.isFinite(factor) || factor <= 0) return v;
  return zoomTo(v, screen, v.zoom * factor, limits);
}

/** Zoom to exactly `level` (clamped), keeping the canvas point under `screen` where it is. */
export function zoomTo(v: Viewport, screen: Point, level: number, limits = DIAGRAM_ZOOM): Viewport {
  if (!Number.isFinite(level) || level <= 0) return v;
  const zoom = clampZoom(level, limits);
  if (zoom === v.zoom) return v;
  const c = screenToCanvas(v, screen);
  return { x: screen.x - c.x * zoom, y: screen.y - c.y * zoom, zoom };
}

export function panBy(v: Viewport, dx: number, dy: number): Viewport {
  return { ...v, x: v.x + dx, y: v.y + dy };
}

/** The margin a fit leaves around the drawing: 40 px, less in a narrow window, where 40 px a side
 *  is a fifth of a phone's width and the drawing is already small. */
export const fitMargin = (size: { w: number; h: number }): number => (size.w < 520 ? 16 : 40);

/** The viewport that shows `bounds` centered in `size`, leaving `margin` pixels around it. */
export function fitTo(
  bounds: { x: number; y: number; w: number; h: number },
  size: { w: number; h: number },
  margin = 40,
  limits = DIAGRAM_ZOOM,
): Viewport {
  if (!(size.w > 0 && size.h > 0)) return DEFAULT;
  const room = { w: Math.max(1, size.w - 2 * margin), h: Math.max(1, size.h - 2 * margin) };
  const fit =
    bounds.w > 0 || bounds.h > 0
      ? Math.min(bounds.w > 0 ? room.w / bounds.w : Infinity, bounds.h > 0 ? room.h / bounds.h : Infinity)
      : limits.fit;
  const zoom = clampZoom(Math.min(limits.fit, fit), limits);
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  return { x: size.w / 2 - cx * zoom, y: size.h / 2 - cy * zoom, zoom };
}
