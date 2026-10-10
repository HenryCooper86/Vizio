import { assetDefinition, supportsCoverage } from "../assets/catalog";
import { PORTS, mountDefinition, resolveHost } from "../assets/interactions";
import type { ComponentItem, Project } from "../model/types";

export type CheckFinding = {
  id: string;
  severity: "warning" | "info";
  itemId?: string;
  connectionId?: string;
  message: string;
};

/**
 * Advisory prototype findings derived from the document. Checks catch
 * omissions; they do not certify designs and never block editing or export.
 */
export function runChecks(project: Project): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const components = project.items.filter(
    (i): i is ComponentItem => i.kind === "component",
  );
  const powered = new Set<string>();
  const wired = new Set<string>();
  for (const edge of project.connections) {
    if (edge.kind === "power") {
      powered.add(edge.source);
      powered.add(edge.target);
    }
    if (edge.kind === "data") {
      wired.add(edge.source);
      wired.add(edge.target);
    }
  }
  for (const item of components) {
    const ports = PORTS[item.asset] ?? [];
    const name = item.label || assetDefinition(item.asset).name;
    if (
      ports.some((port) => port.kind === "power" && port.direction === "in") &&
      !powered.has(item.id)
    )
      findings.push({
        id: `power:${item.id}`,
        severity: "warning",
        itemId: item.id,
        message: `${name} has no power connection.`,
      });
    if (
      supportsCoverage(item.asset) &&
      ports.some((port) => port.kind === "data" && port.direction === "out") &&
      !wired.has(item.id)
    )
      findings.push({
        id: `output:${item.id}`,
        severity: "info",
        itemId: item.id,
        message: `${name}'s sensor output is not connected.`,
      });
    if (item.mount) {
      const host = resolveHost(project, item.mount.hostId);
      const mount = host
        ? mountDefinition(host.asset, item.mount.mountId)
        : null;
      if (!host || !mount)
        findings.push({
          id: `mount:${item.id}`,
          severity: "warning",
          itemId: item.id,
          message: `${name}'s mount does not resolve.`,
        });
    }
  }
  return findings;
}
