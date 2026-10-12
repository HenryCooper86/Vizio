import { PORTS, type PortDefinition } from "../assets/interactions";
import type { ComponentItem, Connection } from "../model/types";

export type WiringIssue = {
  code: "direction" | "medium" | "unknown";
  side: "source" | "target";
  severity: "warning" | "info";
  message: string;
};

/** Document links are editable even when their declared hardware is implausible. */
export function assessWiring(
  edge: Connection,
  source?: ComponentItem,
  target?: ComponentItem,
) {
  const issues: WiringIssue[] = [];
  for (const [side, item, portId] of [
    ["source", source, edge.sourcePort],
    ["target", target, edge.targetPort],
  ] as const) {
    if (!item) continue;
    const ports = (PORTS[item.asset] ?? []).filter((p) => p.kind === edge.kind);
    const acceptsDirection = (p: PortDefinition) =>
      p.direction === "bus" ||
      p.direction === (side === "source" ? "out" : "in");
    const selected = portId
      ? ports.filter((p) => p.id === portId)
      : ports.filter(acceptsDirection);
    const label = `${item.label || item.asset}${portId ? ` · ${selected[0]?.label ?? portId}` : ""}`;
    if (
      (portId && (!selected.length || !selected.some(acceptsDirection))) ||
      (!portId && ports.length && !selected.length)
    ) {
      issues.push({
        code: "direction",
        side,
        severity: "warning",
        message: `${label} cannot ${side === "source" ? "send" : "receive"} this ${edge.kind} link with its declared port direction.`,
      });
      continue;
    }
    if (!edge.technology) continue;
    if (
      selected.length &&
      selected.every((p) => p.technologies !== undefined) &&
      !selected.some((p) => p.technologies?.includes(edge.technology!))
    ) {
      issues.push({
        code: "medium",
        side,
        severity: "warning",
        message: `${label} does not declare support for ${edge.technology}.`,
      });
    } else if (
      !selected.length ||
      selected.some((p) => p.technologies === undefined)
    ) {
      issues.push({
        code: "unknown",
        side,
        severity: "info",
        message: `${label}: ${edge.technology} compatibility is unknown; verify the hardware specifications.`,
      });
    }
  }
  return { issues, plausible: !issues.some((i) => i.severity === "warning") };
}
