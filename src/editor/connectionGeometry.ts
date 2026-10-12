import { portsOf, type PortDefinition } from "../assets/interactions";
import type { ComponentItem, Connection, Point, Project } from "../model/types";
import { center, connectionEndpoints, rotate } from "./geometry";

export function portAnchors(item: ComponentItem) {
  const ports = portsOf(item.asset);
  return ports.map((port) => {
    const left = port.direction === "in";
    const peers = ports.filter((p) => (p.direction === "in") === left);
    const local = {
      x: left ? 0 : item.width,
      y: (item.height * (peers.indexOf(port) + 1)) / (peers.length + 1),
    };
    const c = center(item);
    const rotated = rotate(
      { x: local.x - item.width / 2, y: local.y - item.height / 2 },
      item.rotation,
    );
    return {
      port,
      local,
      point: { x: c.x + rotated.x, y: c.y + rotated.y },
      normal: rotate({ x: left ? -1 : 1, y: 0 }, item.rotation),
    };
  });
}
export function sharedMedium(a: PortDefinition, b: PortDefinition) {
  if (!a.technologies || !b.technologies) return undefined;
  const common = a.technologies.filter((t) => b.technologies!.includes(t));
  return common.length === 1 ? common[0] : undefined;
}
/** Editor-only controls stay usable for tiny parts at any supported zoom. */
export function portControls(item: ComponentItem, zoom: number) {
  const anchors = portAnchors(item);
  return anchors.map((anchor) => {
    const left = anchor.port.direction === "in";
    const peers = anchors.filter((a) => (a.port.direction === "in") === left);
    const width = Math.max(item.width, 44 / zoom);
    const height = Math.max(item.height, ((peers.length + 1) * 28) / zoom);
    const offset = rotate(
      {
        x: ((left ? -1 : 1) * (width - item.width)) / 2,
        y:
          (height - item.height) *
          ((peers.indexOf(anchor) + 1) / (peers.length + 1) - 0.5),
      },
      item.rotation,
    );
    return {
      ...anchor,
      anchor: anchor.point,
      point: { x: anchor.point.x + offset.x, y: anchor.point.y + offset.y },
    };
  });
}
export function curveBetween(
  start: Point,
  end: Point,
  fromNormal?: Point,
  toNormal?: Point,
  offset = 0,
) {
  const dx = end.x - start.x,
    dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const normal = { x: -dy / length, y: dx / length };
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const from =
    fromNormal ??
    (horizontal
      ? { x: Math.sign(dx) || 1, y: 0 }
      : { x: 0, y: Math.sign(dy) || 1 });
  const to = toNormal ?? { x: -from.x, y: -from.y };
  const reach = Math.max(30, Math.min(180, length * 0.4));
  const c1 = {
    x: start.x + from.x * reach + normal.x * offset,
    y: start.y + from.y * reach + normal.y * offset,
  };
  const c2 = {
    x: end.x + to.x * reach + normal.x * offset,
    y: end.y + to.y * reach + normal.y * offset,
  };
  return {
    start,
    end,
    c1,
    c2,
    path: `M${start.x} ${start.y}C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${end.x} ${end.y}`,
    mid: {
      x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8,
      y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8,
    },
    normal,
  };
}
/** One geometry is shared by canvas hits, endpoint handles and SVG/PNG exports. */
export function connectionRoute(project: Project, edge: Connection) {
  const a = project.items.find(
    (i): i is ComponentItem => i.kind === "component" && i.id === edge.source,
  );
  const b = project.items.find(
    (i): i is ComponentItem => i.kind === "component" && i.id === edge.target,
  );
  if (!a || !b) return null;
  const fallback = connectionEndpoints(a, b);
  const from = portAnchors(a).find((p) => p.port.id === edge.sourcePort);
  const to = portAnchors(b).find((p) => p.port.id === edge.targetPort);
  const siblings = project.connections.filter(
    (e) =>
      (e.source === a.id && e.target === b.id) ||
      (e.source === b.id && e.target === a.id),
  );
  const lane = (siblings.indexOf(edge) - (siblings.length - 1) / 2) * 28;
  const offset =
    lane * (a.id < b.id ? 1 : -1) + (edge.kind === "wireless" ? 40 : 0);
  return curveBetween(
    from?.point ?? fallback.start,
    to?.point ?? fallback.end,
    from?.normal,
    to?.normal,
    offset,
  );
}
