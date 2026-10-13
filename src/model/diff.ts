import { robotPoseSummary } from "../robotics/state";
import type { Project } from "./types";

export type RevisionDiff = {
  addedComponents: string[];
  removedComponents: string[];
  renamedComponents: { from: string; to: string }[];
  mountChanges: number;
  poseChanges: { name: string; summary: string }[];
  connectionsAdded: number;
  connectionsRemoved: number;
  platformChanged: boolean;
};

/**
 * Human-readable delta between a revision and the current concept. Both sides
 * key items by id, so the diff survives the clone-on-import id rotation
 * because restore replays the same ids it snapshotted.
 */
export function revisionDiff(before: Project, after: Project): RevisionDiff {
  const componentsOf = (p: Project) =>
    new Map(
      p.items
        .filter((i) => i.kind === "component")
        .map((i) => [i.id, i as Extract<typeof i, { kind: "component" }>]),
    );
  const oldItems = componentsOf(before),
    newItems = componentsOf(after);
  const label = (item: { label: string; asset: string }) =>
    item.label || item.asset;
  const added: string[] = [],
    removed: string[] = [],
    renamed: { from: string; to: string }[] = [];
  const poseChanges: RevisionDiff["poseChanges"] = [];
  let mountChanges = 0;
  for (const [id, item] of newItems) {
    const old = oldItems.get(id);
    if (!old) {
      added.push(label(item));
      continue;
    }
    if (label(old) !== label(item))
      renamed.push({ from: label(old), to: label(item) });
    if (
      JSON.stringify(robotPoseSummary(old)) !==
      JSON.stringify(robotPoseSummary(item))
    ) {
      const pose = robotPoseSummary(item);
      poseChanges.push({
        name: label(item),
        summary: pose.length
          ? pose
              .map(
                (c) =>
                  `${c.label}: ${Number(c.value.toFixed(1))}${c.unit === "deg" ? "°" : " mm"}`,
              )
              .join("; ")
          : "Neutral pose",
      });
    }
    if (Boolean(old.mount) !== Boolean(item.mount)) mountChanges++;
  }
  for (const [id, item] of oldItems)
    if (!newItems.has(id)) removed.push(label(item));
  const oldEdges = new Set(before.connections.map((e) => e.id));
  const newEdges = new Set(after.connections.map((e) => e.id));
  let connectionsAdded = 0,
    connectionsRemoved = 0;
  for (const id of newEdges) if (!oldEdges.has(id)) connectionsAdded++;
  for (const id of oldEdges) if (!newEdges.has(id)) connectionsRemoved++;
  return {
    addedComponents: added,
    removedComponents: removed,
    renamedComponents: renamed,
    mountChanges,
    poseChanges,
    connectionsAdded,
    connectionsRemoved,
    platformChanged:
      (before.vehicle?.asset ?? null) !== (after.vehicle?.asset ?? null) ||
      before.vehicle?.customModelId !== after.vehicle?.customModelId,
  };
}
