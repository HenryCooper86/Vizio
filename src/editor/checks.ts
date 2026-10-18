import { assessInterface } from "../model/interfaces";
import { evidenceFreshness } from "../model/evidence";
import { assetDefinition, supportsCoverage } from "../assets/catalog";
import {
  PORTS,
  isCameraAsset,
  mountDefinition,
  resolveHost,
} from "../assets/interactions";
import type { ComponentItem, Project } from "../model/types";
import { assessWiring } from "./wiring";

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
    description:
      "Shared connectors, non-camera GMSL2, long MIPI CSI-2 runs, congested 2.4 GHz band",
    prefixes: ["port:", "gmsl:", "mipi:", "wireless:", "direction:", "medium:", "unknown:", "interface:"],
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

/** Default MIPI CSI-2 advisory limit in meters of 3D separation. */
export const DEFAULT_MIPI_MAX = 1;

/**
 * Advisory prototype findings derived from the document, honoring its
 * advisory settings: silenced packs disappear and the MIPI limit adapts.
 * Checks catch omissions; they do not certify designs and never block
 * editing or export.
 */
export function runChecks(project: Project): CheckFinding[] {
  const findings: CheckFinding[] = [];
  const silenced = new Set(project.advisories?.disabledPacks ?? []);
  const hidden = (finding: CheckFinding) =>
    silenced.has(packOf(finding) ?? "__none__");
  const push = (finding: CheckFinding) => {
    if (!hidden(finding)) findings.push(finding);
  };
  const components = project.items.filter(
    (i): i is ComponentItem => i.kind === "component",
  );
  const byId = new Map(components.map((c) => [c.id, c]));
  const powered = new Set<string>();
  const wired = new Set<string>();
  const plausible = new Set<string>();
  for (const edge of project.connections) {
    const assessment = assessWiring(edge, byId.get(edge.source), byId.get(edge.target));
    const declared = edge.declaration ? assessInterface(project, edge) : undefined;
    for (const [index, message] of (declared?.findings ?? []).entries())
      if (!assessment.issues.some((issue) => issue.message === message))
        push({ id: `interface:${edge.id}:${index}`, severity: "warning", connectionId: edge.id, message });
    for (const issue of assessment.issues)
      push({id:`${issue.code}:${edge.id}:${issue.side}`,severity:issue.severity,connectionId:edge.id,itemId:issue.side === "source" ? edge.source : edge.target,message:issue.message});
    if (!assessment.plausible || declared?.state === "failed") continue;
    plausible.add(edge.id);
    if (edge.kind === "power") {
      powered.add(edge.target);
    }
    if (edge.kind === "data") {
      wired.add(edge.source);
    }
  }
  for (const assumption of project.review?.assumptions ?? [])
    if (evidenceFreshness(project, assumption) === "stale")
      push({
        id: `evidence:${assumption.id}`,
        severity: "warning",
        itemId: assumption.itemIds[0],
        connectionId: assumption.connectionIds[0],
        message: `Evidence needs review: ${assumption.text || assumption.id}`,
      });
  const name = (item: ComponentItem) =>
    item.label || assetDefinition(item.asset).name;
  for (const item of components) {
    const ports = PORTS[item.asset] ?? [];
    if (
      ports.some((port) => port.kind === "power" && port.direction === "in" && !port.optional) &&
      !powered.has(item.id)
    )
      push({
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
      push({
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
        push({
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
      for (const itemId of [edge.target]) {
        const domains = feedDomains.get(itemId) ?? new Set<string>();
        domains.add(edge.technology);
        feedDomains.set(itemId, domains);
      }
    }
  for (const [itemId, domains] of feedDomains) {
    if (domains.size < 2) continue;
    const item = byId.get(itemId);
    if (!item) continue;
    push({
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
        plausible.has(edge.id) &&
        edge.source === item.id &&
        edge.target !== item.id,
    );
    if (!outgoing)
      push({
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
    push({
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
      push({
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
      if (meters > (project.advisories?.mipiMaxLength ?? DEFAULT_MIPI_MAX))
        push({
          id: `mipi:${edge.id}`,
          severity: "info",
          connectionId: edge.id,
          itemId: target.id,
          message: `MIPI CSI-2 is short-range; ${name(source)} and ${name(target)} sit ${meters.toFixed(1)} m apart in 3D — consider GMSL2 or Ethernet.`,
        });
    }
  }
  // Wi-Fi and Bluetooth/BLE share the 2.4 GHz band; dense concepts congest it.
  const sharedBand = project.connections.filter(
    (edge) =>
      edge.kind === "wireless" &&
      (edge.technology === "Wi-Fi" || edge.technology === "Bluetooth/BLE"),
  ).length;
  if (sharedBand > 3)
    push({
      id: "wireless:band",
      severity: "info",
      message: `${sharedBand} wireless links share the 2.4 GHz band (Wi-Fi + Bluetooth/BLE) — consider wired backhaul or fewer radios.`,
    });
  return findings;
}
