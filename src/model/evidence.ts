import { behaviorSemanticModel } from "../behavior/model";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { Assumption } from "./review";
import type { Project } from "./types";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, v]) => [key, canonical(v)]),
    );
  return value;
}
/** Conservative allocated design scope; unallocated evidence covers the whole design.
 * Cosmetic colors/materials/locks, project timestamps and other review confirmations do not stale evidence.
 * Hashes UTF-8 bytes, including every supplementary Unicode code point. */
export function evidenceFingerprint(
  project: Project,
  assumption: Assumption,
): string {
  const requirements = (project.review?.requirements ?? [])
    .filter((r) => assumption.requirementIds.includes(r.id))
    .map((r) => ({
      ...r,
      itemIds: [...r.itemIds].sort(),
      connectionIds: [...r.connectionIds].sort(),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const itemIds = new Set([
    ...assumption.itemIds,
    ...requirements.flatMap((r) => r.itemIds),
  ]);
  const edgeIds = new Set([
    ...assumption.connectionIds,
    ...requirements.flatMap((r) => r.connectionIds),
  ]);
  const unallocated = !itemIds.size && !edgeIds.size;
  const all = [...(project.vehicle ? [project.vehicle] : []), ...project.items];
  const adjacency = new Map<string, string[]>();
  for (const [a, b] of [
    ...project.connections.map((edge) => [edge.source, edge.target]),
    ...all.flatMap((item) =>
      item.kind === "component" && item.mount
        ? [[item.id, item.mount.hostId]]
        : [],
    ),
  ]) {
    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);
    adjacency.get(a)!.push(b);
    adjacency.get(b)!.push(a);
  }
  for (const edge of project.connections)
    if (edgeIds.has(edge.id)) {
      itemIds.add(edge.source);
      itemIds.add(edge.target);
    }
  const queue = [...itemIds];
  for (let index = 0; index < queue.length; index++) {
    for (const id of adjacency.get(queue[index]) ?? [])
      if (!itemIds.has(id)) {
        itemIds.add(id);
        queue.push(id);
      }
  }
  const edges = project.connections
    .filter(
      (edge) => unallocated || itemIds.has(edge.source) || edgeIds.has(edge.id),
    )
    .map(({ color: _color, ...edge }) => edge);
  const items = all
    .filter((i) => unallocated || itemIds.has(i.id))
    .map(({ color: _color, locked: _locked, groupId: _group, ...item }) => {
      if (item.kind === "note") return item;
      const { materials: _materials, ...design } = item;
      if (design.kind === "component") {
        const { partMaterials: _partMaterials, ...visualFree } = design;
        return visualFree;
      }
      return design;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  const { evidenceSnapshot: _snapshot, ...record } = assumption;
  const payload = {
    version: 1,
    assumption: {
      ...record,
      itemIds: [...record.itemIds].sort(),
      connectionIds: [...record.connectionIds].sort(),
      requirementIds: [...record.requirementIds].sort(),
    },
    brief: project.review?.brief,
    requirements,
    items,
    connections: [...edges].sort((a, b) => a.id.localeCompare(b.id)),
    advisories: project.advisories,
    budget: project.budget,
    motion: project.motion,
    behavior: project.behavior?.models
      .filter(
        (model) =>
          unallocated ||
          model.scenarios.some((scenario) =>
            scenario.assertions.some(
              (assertion) =>
                assertion.requirementId &&
                assumption.requirementIds.includes(assertion.requirementId),
            ),
          ),
      )
      .map(behaviorSemanticModel),
  };
  return bytesToHex(
    sha256(new TextEncoder().encode(JSON.stringify(canonical(payload)))),
  );
}
export function evidenceFreshness(
  project: Project,
  assumption: Assumption,
): "unrecorded" | "current" | "stale" {
  if (!assumption.evidenceSnapshot) return "unrecorded";
  return assumption.evidenceSnapshot ===
    evidenceFingerprint(project, assumption)
    ? "current"
    : "stale";
}
