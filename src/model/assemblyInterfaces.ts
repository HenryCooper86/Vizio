import { portsOf } from "../assets/interactions";
import type { Project } from "./types";

/** Keep logical boundaries attached only to surviving real member endpoints. */
export function pruneAssemblyReferences(project: Project): Project {
  if (!project.assemblies) return project;
  const items = new Map(project.items.map((item) => [item.id, item]));
  let changed = false;
  const assemblies = project.assemblies.flatMap((assembly) => {
    const itemIds = assembly.itemIds.filter((id) => items.has(id));
    const members = new Set(itemIds);
    const ports = assembly.ports.filter((port) => {
      const item = items.get(port.itemId);
      return members.has(port.itemId) && item?.kind === "component" &&
        portsOf(item.asset).some((candidate) => candidate.id === port.portId);
    });
    if (itemIds.length === assembly.itemIds.length && ports.length === assembly.ports.length)
      return [assembly];
    changed = true;
    return itemIds.length ? [{ ...assembly, itemIds, ports }] : [];
  });
  if (!changed) return project;
  const { assemblies: _assemblies, ...rest } = project;
  return assemblies.length ? { ...rest, assemblies } : rest;
}
