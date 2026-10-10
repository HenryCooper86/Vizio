import { assetDefinition, supportsCoverage } from "../assets/catalog";
import {
  PORTS,
  isCameraAsset,
  mountDefinition,
  resolveHost,
} from "../assets/interactions";
import type { ComponentItem, Project } from "../model/types";

export type CheckFinding = {
  id: string;
  severity: "warning" | "info";
  itemId?: string;
  connectionId?: string;
  message: string;
};

/**
 * Advisory rule families users can silence per device. Findings map to a pack
 * by id prefix; disabling a pack hides its findings everywhere they surface.
 */
export const CHECK_PACKS = [
  {
    id: "power",
    label: "Power integrity",
    description: "Unpowered electronics, mixed 12 V/48 V feeds, idle sources",
    prefixes: ["power:", "domain:", "source:"],
  },
  {
    id: "wiring",
    label: "Wiring mediums",
    description: "Shared connectors, non-camera GMSL2, long MIPI CSI-2 runs",
    prefixes: ["port:", "gmsl:", "mipi:"],
  },
  {
    id: "assembly",
    label: "Assembly & coverage",
    description: "Unconnected sensor outputs, unresolved mounts",
    prefixes: ["output:", "mount:"],
  },
] as const;

export type CheckPackId = (typeof CHECK_PACKS)[number]["id"];

export function packOf(finding: CheckFinding): CheckPackId | null {
  for (const pack of CHECK_PACKS)
    if (pack.prefixes.some((prefix) => finding.id.startsWith(prefix)))
      return pack.id;
  return null;
}

const PACK_STORAGE_KEY = "vizio.checks.disabled";

export function loadDisabledPacks(storage: Storage | undefined): Set<string> {
  if (!storage) return new Set();
  try {
    const raw = JSON.parse(storage.getItem(PACK_STORAGE_KEY) ?? "[]");
    const valid = new Set(CHECK_PACKS.map((p) => p.id as string));
    return new Set(Array.isArray(raw) ? raw.filter((id) => valid.has(id)) : []);
  } catch {
    return new Set();
  }
}

export function saveDisabledPacks(
  storage: Storage | undefined,
  disabled: Set<string>,
) {
  if (!storage) return;
  try {
    storage.setItem(PACK_STORAGE_KEY, JSON.stringify([...disabled]));
  } catch {
    // Preferences are best-effort; findings still render.
  }
}

/**
 * Advisory prototype findings derived from the document. Checks catch
 * omissions; they do not certify designs and never block editing or export.
 */
export function runChecks(project: Project): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const components = project.items.filter(
    (i): i is ComponentItem => i.kind === "component",
  );
  const byId = new Map(components.map((c) => [c.id, c]));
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
  const name = (item: ComponentItem) =>
    item.label || assetDefinition(item.asset).name;
  for (const item of components) {
    const ports = PORTS[item.asset] ?? [];
    if (
      ports.some((port) => port.kind === "power" && port.direction === "in") &&
      !powered.has(item.id)
    )
      findings.push({
        id: `power:${item.id}`,
        severity: "warning",
        itemId: item.id,
        message: `${name(item)} has no power connection.`,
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
        message: `${name(item)}'s sensor output is not connected.`,
      });
    if (item.mount) {
      const host = resolveHost(project, item.mount.hostId);
      const mount = host
        ? mountDefinition(host, item.mount.mountId)
        : null;
      if (!host || !mount)
        findings.push({
          id: `mount:${item.id}`,
          severity: "warning",
          itemId: item.id,
          message: `${name(item)}'s mount does not resolve.`,
        });
    }
  }
  // A physical connector serves one link; only bus ports may fan out.
  const portUses = new Map<string, number>();
  const claim = (itemId: string, portId: string) =>
    portUses.set(
      `${itemId}:${portId}`,
      (portUses.get(`${itemId}:${portId}`) ?? 0) + 1,
    );
  // One device should not straddle power domains (12 V, 48 V, USB PD).
  const feedDomains = new Map<string, Set<string>>();
  for (const edge of project.connections)
    if (edge.kind === "power" && edge.technology) {
      for (const itemId of [edge.source, edge.target]) {
        const domains = feedDomains.get(itemId) ?? new Set<string>();
        domains.add(edge.technology);
        feedDomains.set(itemId, domains);
      }
    }
  for (const [itemId, domains] of feedDomains) {
    if (domains.size < 2) continue;
    const item = byId.get(itemId);
    if (!item) continue;
    findings.push({
      id: `domain:${item.id}`,
      severity: "warning",
      itemId: item.id,
      message: `${name(item)} receives power from mixed domains: ${[...domains].join(" and ")}.`,
    });
  }
  // A power source that feeds nothing is usually an unfinished supply run.
  for (const item of components) {
    const feeds = PORTS[item.asset]?.some(
      (port) => port.kind === "power" && port.direction === "out",
    );
    if (!feeds) continue;
    const outgoing = project.connections.some(
      (edge) =>
        edge.kind === "power" &&
        edge.source === item.id &&
        edge.target !== item.id,
    );
    if (!outgoing)
      findings.push({
        id: `source:${item.id}`,
        severity: "info",
        itemId: item.id,
        message: `${name(item)} provides power but feeds nothing yet.`,
      });
  }
  for (const edge of project.connections) {
    if (edge.sourcePort) claim(edge.source, edge.sourcePort);
    if (edge.targetPort) claim(edge.target, edge.targetPort);
  }
  for (const [key, uses] of portUses) {
    if (uses < 2) continue;
    const [itemId, portId] = key.split(":");
    const item = byId.get(itemId);
    const port = item ? (PORTS[item.asset] ?? []).find((p) => p.id === portId) : null;
    if (!item || !port || port.direction === "bus") continue;
    findings.push({
      id: `port:${key}`,
      severity: "warning",
      itemId: item.id,
      message: `${uses} connections share the ${port.label} on ${name(item)}.`,
    });
  }
  for (const edge of project.connections) {
    if (edge.kind !== "data") continue;
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source) continue;
    if (edge.technology === "GMSL2" && !isCameraAsset(source.asset))
      findings.push({
        id: `gmsl:${edge.id}`,
        severity: "warning",
        connectionId: edge.id,
        itemId: source.id,
        message: `GMSL2 links originate from cameras — ${name(source)} is not a camera.`,
      });
    if (
      edge.technology === "MIPI CSI-2" &&
      target &&
      source.pose3d &&
      target.pose3d
    ) {
      const meters = Math.hypot(
        source.pose3d.x - target.pose3d.x,
        source.pose3d.y - target.pose3d.y,
        source.pose3d.z - target.pose3d.z,
      );
      if (meters > 1)
        findings.push({
          id: `mipi:${edge.id}`,
          severity: "info",
          connectionId: edge.id,
          itemId: target.id,
          message: `MIPI CSI-2 is short-range; ${name(source)} and ${name(target)} sit ${meters.toFixed(1)} m apart in 3D — consider GMSL2 or Ethernet.`,
        });
    }
  }
  return findings;
}
