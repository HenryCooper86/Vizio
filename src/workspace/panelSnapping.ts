import { clampPanelRect, type Bounds, type PanelRect } from "./panels";

export type SnapGuide = { x1: number; y1: number; x2: number; y2: number };
export type PanelSnap = { rect: PanelRect; guides: SnapGuide[] };

const SNAP_DISTANCE = 14;
const PANEL_GAP = 10;
export const COLLAPSED_PANEL_HEIGHT = 48;

export function snapPanelRect(
  rect: PanelRect,
  bounds: Bounds,
  targets: readonly PanelRect[],
  collapsed = false,
): PanelSnap {
  const raw = clampPanelRect(rect, bounds);
  const height = collapsed ? COLLAPSED_PANEL_HEIGHT : raw.height;
  type Candidate = {
    rect: PanelRect;
    distance: number;
    axis: "x" | "y";
    target: PanelRect;
    before: boolean;
  };
  const candidates: Candidate[] = [];

  for (const target of targets) {
    for (const axis of ["x", "y"] as const) {
      const cross = axis === "x" ? "y" : "x";
      const size = axis === "x" ? raw.width : height;
      const crossSize = axis === "x" ? height : raw.width;
      const targetSize = axis === "x" ? target.width : target.height;
      const targetCrossSize = axis === "x" ? target.height : target.width;
      // Parallel edges must overlap: distant panels must not act as magnets.
      if (
        Math.min(raw[cross] + crossSize, target[cross] + targetCrossSize) <=
        Math.max(raw[cross], target[cross])
      )
        continue;

      for (const before of [true, false]) {
        const position = before
          ? target[axis] - PANEL_GAP - size
          : target[axis] + targetSize + PANEL_GAP;
        const distance = Math.abs(position - raw[axis]);
        if (distance > SNAP_DISTANCE) continue;
        let next = { ...raw, [axis]: position };
        const alignments = [
          target[cross],
          target[cross] + targetCrossSize - crossSize,
        ].sort((a, b) => Math.abs(a - raw[cross]) - Math.abs(b - raw[cross]));
        const alignment = alignments.find((value) => {
          if (Math.abs(value - raw[cross]) > SNAP_DISTANCE) return false;
          const bounded = clampPanelRect({ ...next, [cross]: value }, bounds);
          return bounded[axis] === position && bounded[cross] === value;
        });
        if (alignment !== undefined) next = { ...next, [cross]: alignment };
        const bounded = clampPanelRect(next, bounds);
        if (bounded.x !== next.x || bounded.y !== next.y) continue;

        candidates.push({ rect: next, distance, axis, target, before });
      }
    }
  }
  // Coordinate tie-breaks keep equally near targets stable regardless of z-order.
  candidates.sort(
    (a, b) =>
      a.distance - b.distance || a.rect.x - b.rect.x || a.rect.y - b.rect.y,
  );
  const chosen = candidates[0];
  if (!chosen) return { rect: raw, guides: [] };
  let next = chosen.rect;
  const overlaps = (candidate: Candidate, rect: PanelRect) => {
    const cross = candidate.axis === "x" ? "y" : "x";
    const size = cross === "x" ? rect.width : height;
    const targetSize =
      cross === "x" ? candidate.target.width : candidate.target.height;
    return (
      Math.min(rect[cross] + size, candidate.target[cross] + targetSize) >
      Math.max(rect[cross], candidate.target[cross])
    );
  };
  // A panel can stack below one neighbor while sitting beside another.
  const secondary = candidates.find((candidate) => {
    if (candidate.axis === chosen.axis) return false;
    const combined = {
      ...next,
      [candidate.axis]: candidate.rect[candidate.axis],
    };
    return overlaps(chosen, combined) && overlaps(candidate, combined);
  });
  if (secondary)
    next = { ...next, [secondary.axis]: secondary.rect[secondary.axis] };

  const guides: SnapGuide[] = [];
  for (const { axis, target, before } of secondary
    ? [chosen, secondary]
    : [chosen]) {
    const cross = axis === "x" ? "y" : "x";
    const size = axis === "x" ? next.width : height;
    const crossSize = axis === "x" ? height : next.width;
    const targetSize = axis === "x" ? target.width : target.height;
    const targetCrossSize = axis === "x" ? target.height : target.width;
    const seam = before
      ? next[axis] + size + PANEL_GAP / 2
      : next[axis] - PANEL_GAP / 2;
    const start = Math.min(next[cross], target[cross]);
    const end = Math.max(
      next[cross] + crossSize,
      target[cross] + targetCrossSize,
    );
    guides.push(
      axis === "x"
        ? { x1: seam, x2: seam, y1: start, y2: end }
        : { y1: seam, y2: seam, x1: start, x2: end },
    );
    const line =
      next[cross] === target[cross]
        ? next[cross]
        : next[cross] + crossSize === target[cross] + targetCrossSize
          ? next[cross] + crossSize
          : undefined;
    if (line !== undefined) {
      const from = Math.min(next[axis], target[axis]);
      const to = Math.max(next[axis] + size, target[axis] + targetSize);
      guides.push(
        axis === "x"
          ? { x1: from, x2: to, y1: line, y2: line }
          : { y1: from, y2: to, x1: line, x2: line },
      );
    }
  }
  return { rect: next, guides };
}
