import { robotLocalBounds } from "../robotics/projection";
import type {
  ComponentItem,
  Item,
  NoteItem,
  Point,
  Project,
  Viewport,
} from "../model/types";
import { connectionRoute } from "./connectionGeometry";
export type Bounds = Point & { width: number; height: number };
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));
export function screenToWorld(p: Point, v: Viewport): Point {
  return { x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom };
}
export function zoomAt(v: Viewport, p: Point, requested: number): Viewport {
  const zoom = clamp(requested, 0.2, 3),
    world = screenToWorld(p, v);
  return { zoom, x: p.x - world.x * zoom, y: p.y - world.y * zoom };
}
export function wrapText(text: string, maxColumns: number): string[] {
  const limit = Math.max(1, Math.floor(maxColumns)),
    lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let rest = paragraph;
    while (rest.length > limit) {
      let end = rest.lastIndexOf(" ", limit);
      if (end < limit / 2) end = limit;
      lines.push(rest.slice(0, end));
      rest = rest.slice(end).replace(/^ /, "");
    }
    lines.push(rest);
  }
  return lines;
}
export function noteLayout(item: NoteItem) {
  const lines = wrapText(item.text, (item.width - 28) / 7.6);
  return { lines, height: Math.max(item.height, lines.length * 18 + 48) };
}
export function renderedHeight(item: Item): number {
  return item.kind === "note" ? noteLayout(item).height : item.height;
}
export function center(item: Item): Point {
  return { x: item.x + item.width / 2, y: item.y + renderedHeight(item) / 2 };
}
export function rotate(p: Point, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  return {
    x: p.x * Math.cos(a) - p.y * Math.sin(a),
    y: p.x * Math.sin(a) + p.y * Math.cos(a),
  };
}
function rotatedRect(item: Item, local: Bounds): Bounds {
  const c = center(item),
    h = renderedHeight(item);
  const points = [
    [local.x, local.y],
    [local.x + local.width, local.y],
    [local.x, local.y + local.height],
    [local.x + local.width, local.y + local.height],
  ].map(([x, y]) => {
    const r = rotate({ x: x - item.width / 2, y: y - h / 2 }, item.rotation);
    return { x: r.x + c.x, y: r.y + c.y };
  });
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}
export function itemLocalBounds(item: Item): Bounds {
  return (
    (item.kind === "component" ? robotLocalBounds(item) : undefined) ?? {
      x: 0,
      y: 0,
      width: item.width,
      height: renderedHeight(item),
    }
  );
}
export function itemBounds(item: Item): Bounds {
  return rotatedRect(item, itemLocalBounds(item));
}
export function connectionEndpoints(
  a: ComponentItem,
  b: ComponentItem,
): { start: Point; end: Point } {
  const ac = center(a),
    bc = center(b);
  function edge(item: ComponentItem, toward: Point, fallback: number): Point {
    const c = center(item);
    let d = rotate({ x: toward.x - c.x, y: toward.y - c.y }, -item.rotation);
    if (Math.abs(d.x) + Math.abs(d.y) < 0.0001) d = { x: fallback, y: 0 };
    const t = Math.min(
      d.x ? item.width / 2 / Math.abs(d.x) : Infinity,
      d.y ? item.height / 2 / Math.abs(d.y) : Infinity,
    );
    const r = rotate({ x: d.x * t, y: d.y * t }, item.rotation);
    return { x: c.x + r.x, y: c.y + r.y };
  }
  return { start: edge(a, bc, 1), end: edge(b, ac, -1) };
}
export function contentBounds(project: Project): Bounds {
  const items: Item[] = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items,
  ];
  if (!items.length) return { x: 0, y: 0, width: 800, height: 600 };
  const bounds: Bounds[] = [];
  for (const item of items) {
    bounds.push(itemBounds(item));
    if (item.label && item.kind !== "note")
      bounds.push(
        rotatedRect(item, {
          x: itemLocalBounds(item).x + itemLocalBounds(item).width / 2 - 90,
          y: itemLocalBounds(item).y + itemLocalBounds(item).height + 8,
          width: 180,
          height: wrapText(item.label, 22).length * 16 + 8,
        }),
      );
    if (item.kind === "component" && item.coverage?.visible) {
      const c = center(item),
        r = item.coverage.radius;
      bounds.push({ x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r });
    }
  }
  for (const edge of project.connections) {
    const route = connectionRoute(project, edge);
    if (route) {
      const points = [route.start, route.end, route.c1, route.c2];
      const x = Math.min(...points.map((p) => p.x)),
        y = Math.min(...points.map((p) => p.y));
      bounds.push({
        x,
        y,
        width: Math.max(...points.map((p) => p.x)) - x,
        height: Math.max(...points.map((p) => p.y)) - y,
      });
      if (!edge.label && !edge.technology) continue;
      bounds.push({
        x: route.mid.x - 90,
        y: route.mid.y - 26,
        width: 180,
        height: wrapText(edge.label, 22).length * 16 + 28,
      });
    }
  }
  const x = Math.min(...bounds.map((b) => b.x)) - 48,
    y = Math.min(...bounds.map((b) => b.y)) - 48;
  return {
    x,
    y,
    width: Math.max(...bounds.map((b) => b.x + b.width)) + 48 - x,
    height: Math.max(...bounds.map((b) => b.y + b.height)) + 48 - y,
  };
}
export function fitViewport(
  b: Bounds,
  width: number,
  height: number,
): Viewport {
  const zoom = clamp(
    Math.min((width - 96) / b.width, (height - 96) / b.height),
    0.2,
    3,
  );
  return {
    zoom,
    x: width / 2 - (b.x + b.width / 2) * zoom,
    y: height / 2 - (b.y + b.height / 2) * zoom,
  };
}
export { mountPlacement2d } from "../assets/interactions";
