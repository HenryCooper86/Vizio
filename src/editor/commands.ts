import { pruneBehaviorRequirements } from "../behavior/model";
import {
  interfaceDeclarationSchema,
  type InterfaceDeclaration,
} from "../model/interfaces";
import { editRobotJoint, resetRobotPose } from "../robotics/state";
import { parseProject } from "../model/schema";
import {
  MAX_MATERIAL_REGIONS,
  MAX_PART_MATERIAL_REGIONS,
  isMaterialRegionKey,
  isRobotMaterialPart,
  materialOverrideSchema,
  mergeMaterialOverride,
  withMaterialRegion,
  type MaterialOverride,
  type PartMaterials,
} from "../model/materials";
import { emptyReview, pruneReviewLinks, type AssemblyReview } from "../model/review";
import { pruneAssemblyReferences } from "../model/assemblyInterfaces";
import { initializeSpatial } from "../spatial/layout";
import { createId } from "../model/id";
import { readArticulation } from "../robotics/state";
import { pruneMotionReferences } from "../model/motionReferences";
import {
  hardwareProfileSchema,
  physicalProfileSchema,
} from "../model/prototyping";
import type {
  HardwareProfile,
  PhysicalProfile,
  MotionScenario,
  SimulationFrame,
} from "../model/prototyping";
import type {
  BaseItem,
  ComponentItem,
  Connection,
  Coverage,
  Item,
  NoteItem,
  Project,
  Pose3D,
  VehicleItem,
  VehicleAsset,
  VehicleView,
  VisualStyle,
  PresentationScene,
} from "../model/types";
import type { AssemblyInstance } from "../model/types";
import { vehicleDefinition, vehicleDimensions } from "../assets/catalog";
import { modelMeta } from "../assets/modelStore";
import {
  CONNECTION_KINDS,
  MOUNTS,
  PORTS,
  TECHNOLOGIES,
  bindingAdjust2d,
  bindingAdjust3d,
  findCompatibleMounts,
  mountDefinition,
  recomputeBindings,
  type ConnectionKind,
} from "../assets/interactions";
import { makeVehicle } from "../model/projects";
import { clamp, renderedHeight } from "./geometry";
export type ItemPatch = Partial<BaseItem> & {
  text?: string;
  coverage?: Coverage;
};
export type Command =
  | {
      type: "setBehaviorModels";
      models: NonNullable<Project["behavior"]>["models"];
    }
  | {
      type: "setInterface";
      id: string;
      declaration: InterfaceDeclaration | undefined;
    }
  | {
      type: "setHardwareProfile";
      id: string;
      profile: HardwareProfile | undefined;
    }
  | {
      type: "setPhysicalProfile";
      id: string;
      profile: PhysicalProfile | undefined;
    }
  | {
      /** Saved visuals for one region across many assets; an undefined patch
       * removes the region and empty results normalize away. */
      type: "setMaterial";
      ids: string[];
      region: string;
      patch: Partial<MaterialOverride> | undefined;
    }
  | {
      /** Clears saved visuals only; layout color and physics stay. */
      type: "resetMaterials";
      ids: string[];
    }
  | {
      /** Saved visuals for one region of one robot part; an undefined patch
       * removes the region and empty results normalize away. Unset fields
       * keep inheriting the whole-asset materials. */
      type: "setPartMaterial";
      id: string;
      partId: string;
      region: string;
      patch: Partial<MaterialOverride> | undefined;
    }
  | {
      /** Restores whole-asset inheritance for one robot part only. */
      type: "resetPartMaterials";
      id: string;
      partId: string;
    }
  | { type: "setBudget"; durationHours: number }
  | { type: "setMotionScenarios"; scenarios: MotionScenario[] }
  | { type: "applySimulation"; frame: SimulationFrame }
  | {
      type: "insertAssembly";
      items: Project["items"];
      connections: Connection[];
      groups: Project["groups"];
      assemblies?: AssemblyInstance[];
      review?: AssemblyReview;
    }
  | { type: "setAssemblyInstances"; assemblies: AssemblyInstance[] }
  | { type: "setRobotJoint"; id: string; controlId: string; value: number }
  | { type: "resetRobotPose"; id: string; controlIds?: string[] }
  | {
      type: "setReview";
      review: Project["review"];
      projectId?: string;
      expectedReview?: string;
    }
  | { type: "setPresentationScenes"; scenes: PresentationScene[] }
  | { type: "restoreRevision"; project: Project }
  | { type: "setStyle"; style: VisualStyle }
  | { type: "initialize3d" }
  | { type: "group"; ids: string[]; name: string }
  | { type: "ungroup" | "deleteMany" | "duplicateMany"; ids: string[] }
  | { type: "moveMany"; ids: string[]; dx: number; dy: number }
  | {
      type: "align";
      ids: string[];
      axis: "x" | "y";
      edge: "start" | "center" | "end";
    }
  | { type: "spatial"; id: string; pose: Pose3D }
  | { type: "add"; item: ComponentItem | NoteItem }
  | { type: "patch"; id: string; patch: ItemPatch }
  | { type: "delete" | "duplicate"; id: string }
  | { type: "mount"; id: string; hostId: string; mountId: string }
  | { type: "detach"; id: string }
  | {
      type: "connect";
      source: string;
      target: string;
      kind?: ConnectionKind;
      technology?: string;
      sourcePort?: string;
      targetPort?: string;
    }
  | {
      type: "patchConnection";
      id: string;
      patch: Partial<
        Pick<
          Connection,
          | "label"
          | "arrow"
          | "color"
          | "kind"
          | "technology"
          | "sourcePort"
          | "targetPort"
          | "source"
          | "target"
        >
      >;
    }
  | { type: "reorder"; id: string; direction: 1 | -1 }
  | { type: "rename"; name: string }
  | {
      type: "setVehicle";
      asset: VehicleAsset;
      view: VehicleView;
      customModelId?: string;
    }
  | {
      /** Advisory check preferences; empty normalizes to absent. */
      type: "setAdvisories";
      advisories: Project["advisories"];
    };
export function allItems(p: Project): Item[] {
  return [...(p.vehicle ? [p.vehicle] : []), ...p.items];
}
function patchItem(item: Item, patch: ItemPatch): Item {
  const next = { ...item };
  if (item.locked && patch.locked === undefined) return item;
  if (patch.locked !== undefined) next.locked = patch.locked;
  if (item.locked) return next;
  for (const key of ["x", "y", "width", "height", "rotation"] as const) {
    const value = patch[key];
    if (value !== undefined) {
      if (!Number.isFinite(value)) return item;
      const [min, max] =
        key === "x" || key === "y"
          ? [-100000, 100000]
          : key === "rotation"
            ? [-360, 360]
            : [8, 10000];
      next[key] = clamp(value, min, max);
    }
  }
  if (patch.label !== undefined) next.label = patch.label.slice(0, 160);
  if (patch.color !== undefined && /^#[\da-f]{6}$/i.test(patch.color))
    next.color = patch.color;
  if (next.kind === "note" && patch.text !== undefined)
    next.text = patch.text.slice(0, 2000);
  if (next.kind === "note") next.height = clamp(renderedHeight(next), 8, 10000);
  if (next.kind === "component" && next.coverage && patch.coverage) {
    const c = patch.coverage;
    if (!Number.isFinite(c.radius) || !Number.isFinite(c.angle)) return item;
    next.coverage = {
      visible: !!c.visible,
      radius: clamp(c.radius, 10, 5000),
      angle: clamp(c.angle, 5, 360),
    };
  }
  return JSON.stringify(next) === JSON.stringify(item) ? item : next;
}
function stripMount(i: ComponentItem): ComponentItem {
  if (!i.mount) return i;
  const { mount: _mount, ...rest } = i;
  return rest as ComponentItem;
}
function hostOf(p: Project, hostId: string) {
  const host = allItems(p).find((i) => i.id === hostId);
  return host && (host.kind === "vehicle" || host.kind === "component")
    ? host
    : null;
}
/**
 * Patch one item. Geometry patches on a mounted component become clamped
 * binding adjustments so dragging fine-tunes the mount instead of fighting it;
 * every other field patches in place.
 */
function applyPatch(p: Project, item: Item, patch: ItemPatch): Project {
  if (item.locked && patch.locked === undefined) return p;
  if (
    item.kind === "component" &&
    item.mount &&
    ("x" in patch || "y" in patch || "rotation" in patch)
  ) {
    const host = hostOf(p, item.mount.hostId);
    const mount = host ? mountDefinition(host, item.mount.mountId) : null;
    if (host && mount) {
      const { x: _x, y: _y, rotation: _r, ...rest } = patch;
      const updated = patchItem(item, rest) as ComponentItem;
      const adjust2d = bindingAdjust2d(
        host,
        {
          width: patch.width ?? item.width,
          height: patch.height ?? item.height,
        },
        host.kind === "vehicle" ? host.view : "component",
        mount,
        {
          x: patch.x ?? item.x,
          y: patch.y ?? item.y,
          rotation: patch.rotation ?? item.rotation,
        },
      );
      const withMount: ComponentItem = {
        ...updated,
        mount: { ...item.mount, adjust2d },
      };
      return {
        ...p,
        items: p.items.map((i) => (i.id === item.id ? withMount : i)),
      };
    }
  }
  const updated = patchItem(item, patch);
  if (updated === item) return p;
  return item.kind === "vehicle"
    ? { ...p, vehicle: updated as typeof p.vehicle }
    : {
        ...p,
        items: p.items.map((i) =>
          i.id === item.id ? (updated as ComponentItem | NoteItem) : i,
        ),
      };
}

/** Saved part-region count across every part of one component. */
function partMaterialRegionCount(parts: PartMaterials | undefined): number {
  return Object.values(parts ?? {}).reduce(
    (count, materials) => count + Object.keys(materials ?? {}).length,
    0,
  );
}

/** Return the next per-part map with one part region set, removed, or left
 * untouched. Empty part and outer maps normalize away; an unchanged region
 * returns the original map so no-op edits keep item identity. */
function withPartMaterialRegion(
  parts: PartMaterials | undefined,
  partId: string,
  region: string,
  override: MaterialOverride | undefined,
): PartMaterials | undefined {
  const materials = withMaterialRegion(parts?.[partId], region, override);
  if (materials === parts?.[partId]) return parts;
  if (materials === undefined) {
    if (parts === undefined || !Object.hasOwn(parts, partId)) return parts;
    const { [partId]: _dropped, ...rest } = parts;
    return Object.keys(rest).length ? rest : undefined;
  }
  return { ...parts, [partId]: materials };
}
export function applyCommand(p: Project, c: Command): Project {
  let next: Project = p;
  const item = "id" in c ? allItems(p).find((i) => i.id === c.id) : undefined;
  switch (c.type) {
    case "setBehaviorModels": {
      next = parseProject({
        ...p,
        behavior: c.models.length ? { models: c.models } : undefined,
      });
      break;
    }
    case "setInterface": {
      const parsed =
        c.declaration === undefined
          ? undefined
          : interfaceDeclarationSchema.safeParse(c.declaration);
      if (parsed && !parsed.success) break;
      next = {
        ...p,
        connections: p.connections.map((edge) => {
          if (edge.id !== c.id) return edge;
          const { declaration: _, ...rest } = edge;
          return {
            ...rest,
            ...(parsed?.success ? { declaration: parsed.data } : {}),
          };
        }),
      };
      break;
    }
    case "setHardwareProfile": {
      if (item?.kind !== "component" || item.locked) break;
      const result =
        c.profile === undefined
          ? undefined
          : hardwareProfileSchema.safeParse(c.profile);
      if (result && !result.success) break;
      const { hardware: _, ...base } = item;
      const profile =
        result?.success &&
        Object.values(result.data).some(
          (value) => value !== undefined && value !== "",
        )
          ? result.data
          : undefined;
      next = {
        ...p,
        items: p.items.map((i) =>
          i.id === item.id
            ? { ...base, ...(profile ? { hardware: profile } : {}) }
            : i,
        ),
      };
      break;
    }
    case "setPhysicalProfile": {
      if (!item || item.kind === "note" || item.locked) break;
      const result =
        c.profile === undefined
          ? undefined
          : physicalProfileSchema.safeParse(c.profile);
      if (result && !result.success) break;
      const { physical: _, ...base } = item;
      const updated = {
        ...base,
        ...(result?.success ? { physical: result.data } : {}),
      };
      next =
        item.kind === "vehicle"
          ? { ...p, vehicle: updated as NonNullable<Project["vehicle"]> }
          : {
              ...p,
              items: p.items.map((i) =>
                i.id === item.id ? (updated as ComponentItem) : i,
              ),
            };
      break;
    }
    case "setMaterial": {
      // Regions come from the renderer's reported materials; keys and patches
      // are validated so unknown values never reach the document.
      if (!isMaterialRegionKey(c.region)) break;
      const parsed =
        c.patch === undefined
          ? undefined
          : materialOverrideSchema.safeParse(c.patch);
      if (parsed && !parsed.success) break;
      const region = c.region;
      const patch = c.patch;
      const ids = new Set(c.ids);
      // Notes and locked assets are skipped, not errors: bulk edits apply to
      // every selectable target in one atomic command.
      const apply = <T extends VehicleItem | ComponentItem>(item: T): T => {
        const override = mergeMaterialOverride(item.materials?.[region], patch);
        const materials = withMaterialRegion(item.materials, region, override);
        if (materials && Object.keys(materials).length > MAX_MATERIAL_REGIONS)
          return item;
        if (materials === item.materials) return item;
        const { materials: _materials, ...rest } = item;
        return (materials ? { ...rest, materials } : rest) as T;
      };
      next = {
        ...p,
        vehicle:
          p.vehicle && ids.has(p.vehicle.id) && !p.vehicle.locked
            ? apply(p.vehicle)
            : p.vehicle,
        items: p.items.map((i) =>
          i.kind === "component" && ids.has(i.id) && !i.locked ? apply(i) : i,
        ),
      };
      break;
    }
    case "resetMaterials": {
      const ids = new Set(c.ids);
      // A root reset clears its whole-asset visuals and every per-part
      // override; layout color, physics and robot poses always stay.
      const clear = <T extends VehicleItem | ComponentItem>(item: T): T => {
        if (item.kind === "component") {
          if (!item.materials && !item.partMaterials) return item;
          const {
            materials: _materials,
            partMaterials: _partMaterials,
            ...rest
          } = item;
          return rest as T;
        }
        if (!item.materials) return item;
        const { materials: _materials, ...rest } = item;
        return rest as T;
      };
      next = {
        ...p,
        vehicle:
          p.vehicle && ids.has(p.vehicle.id) && !p.vehicle.locked
            ? clear(p.vehicle)
            : p.vehicle,
        items: p.items.map((i) =>
          i.kind === "component" && ids.has(i.id) && !i.locked ? clear(i) : i,
        ),
      };
      break;
    }
    case "setPartMaterial": {
      // Part regions reuse the renderer's region keys and value schema, and
      // the target must be an authored part of this component's robot rig.
      if (item?.kind !== "component" || item.locked) break;
      if (!isRobotMaterialPart(item.asset, c.partId)) break;
      if (!isMaterialRegionKey(c.region)) break;
      const parsed =
        c.patch === undefined
          ? undefined
          : materialOverrideSchema.safeParse(c.patch);
      if (parsed && !parsed.success) break;
      const partMaterials = withPartMaterialRegion(
        item.partMaterials,
        c.partId,
        c.region,
        mergeMaterialOverride(
          item.partMaterials?.[c.partId]?.[c.region],
          c.patch,
        ),
      );
      if (partMaterials === item.partMaterials) break;
      // Each part keeps the per-asset region cap and one component keeps at
      // most MAX_PART_MATERIAL_REGIONS saved part regions in total; edits
      // and removals still land at capacity.
      const partRegions = partMaterials?.[c.partId];
      if (
        (partRegions && Object.keys(partRegions).length > MAX_MATERIAL_REGIONS) ||
        partMaterialRegionCount(partMaterials) > MAX_PART_MATERIAL_REGIONS
      )
        break;
      const { partMaterials: _partMaterials, ...rest } = item;
      next = {
        ...p,
        items: p.items.map((i) =>
          i.id === item.id
            ? ((partMaterials
                ? { ...rest, partMaterials }
                : rest) as ComponentItem)
            : i,
        ),
      };
      break;
    }
    case "resetPartMaterials": {
      // One part returns to whole-asset inheritance; other parts keep
      // their own overrides.
      if (item?.kind !== "component" || item.locked) break;
      if (!isRobotMaterialPart(item.asset, c.partId)) break;
      if (!item.partMaterials || !Object.hasOwn(item.partMaterials, c.partId))
        break;
      const { [c.partId]: _dropped, ...keptParts } = item.partMaterials;
      const partMaterials = Object.keys(keptParts).length
        ? keptParts
        : undefined;
      const { partMaterials: _partMaterials, ...rest } = item;
      next = {
        ...p,
        items: p.items.map((i) =>
          i.id === item.id
            ? ((partMaterials
                ? { ...rest, partMaterials }
                : rest) as ComponentItem)
            : i,
        ),
      };
      break;
    }
    case "setBudget":
      if (
        Number.isFinite(c.durationHours) &&
        c.durationHours >= 0 &&
        c.durationHours <= 876000
      )
        next = { ...p, budget: { durationHours: c.durationHours } };
      break;
    case "setMotionScenarios":
      try {
        next = parseProject({
          ...p,
          motion: c.scenarios.length ? { scenarios: c.scenarios } : undefined,
        });
      } catch {
        /* Keep the current scenario set if an edit would invalidate its references. */
      }
      break;
    case "insertAssembly":
      try {
        const review = c.review ? (p.review ?? emptyReview()) : p.review;
        next = parseProject({
          ...p,
          items: [...p.items, ...c.items],
          connections: [...p.connections, ...c.connections],
          groups: [...p.groups, ...c.groups],
          ...((p.assemblies?.length || c.assemblies?.length) ? {
            assemblies: [...(p.assemblies ?? []), ...(c.assemblies ?? [])],
          } : {}),
          ...(c.review && review ? { review: {
            ...review,
            requirements: [...review.requirements, ...c.review.requirements],
            assumptions: [
              ...review.assumptions,
              ...c.review.assumptions.map(({ evidenceSnapshot: _confirmation, ...assumption }) => ({
                ...assumption,
                status: assumption.status === "verified"
                  ? (assumption.evidence.trim() ? "documented" : "assumed")
                  : assumption.status,
              })),
            ],
            ...((review.functions?.length || c.review.functions?.length) ? {
              functions: [...(review.functions ?? []), ...(c.review.functions ?? [])],
            } : {}),
            ...((review.decisions?.length || c.review.decisions?.length) ? {
              decisions: [...(review.decisions ?? []), ...(c.review.decisions ?? [])],
            } : {}),
          } } : {}),
        });
      } catch {
        /* A recipe, its boundary ports and its review payload commit together or not at all. */
      }
      break;
    case "setAssemblyInstances":
      try {
        next = parseProject({ ...p, assemblies: c.assemblies.length ? c.assemblies : undefined });
      } catch {
        /* Stale boundaries cannot refer to missing or foreign ports. */
      }
      break;
    case "applySimulation": {
      const items = new Map(allItems(p).map((i) => [i.id, i]));
      const keys = ["x", "y", "z", "rx", "ry", "rz", "scale"] as const;
      if (
        Object.entries(c.frame.poses).some(
          ([id, pose]) =>
            !items.has(id) ||
            items.get(id)!.kind === "note" ||
            keys.some((key) => !Number.isFinite(pose[key])),
        )
      )
        break;
      const joints = new Map<string, ComponentItem["articulation"]>();
      try {
        for (const [id, state] of Object.entries(c.frame.joints)) {
          const target = items.get(id);
          if (target?.kind !== "component")
            throw Error("Invalid simulated robot");
          joints.set(id, readArticulation(target.asset, state));
        }
      } catch {
        break;
      }
      let changed = false;
      const updateItem = (i: Item): Item => {
        if (i.kind === "note" || i.locked) return i;
        const pose = Object.hasOwn(c.frame.poses, i.id)
          ? c.frame.poses[i.id]
          : undefined;
        const move = pose && !(i.kind === "component" && i.mount);
        const pose3d = move
          ? {
              x: clamp(pose.x, -10000, 10000),
              y: clamp(pose.y, -10000, 10000),
              z: clamp(pose.z, -10000, 10000),
              rx: clamp(pose.rx, -360, 360),
              ry: clamp(pose.ry, -360, 360),
              rz: clamp(pose.rz, -360, 360),
              scale: clamp(pose.scale, 0.05, 20),
            }
          : i.pose3d;
        const articulation =
          i.kind === "component" && joints.has(i.id)
            ? joints.get(i.id)
            : i.kind === "component"
              ? i.articulation
              : undefined;
        if (
          JSON.stringify(pose3d) === JSON.stringify(i.pose3d) &&
          (i.kind !== "component" ||
            JSON.stringify(articulation) === JSON.stringify(i.articulation))
        )
          return i;
        changed = true;
        return i.kind === "component"
          ? { ...i, pose3d, articulation }
          : { ...i, pose3d };
      };
      const vehicle = p.vehicle
        ? (updateItem(p.vehicle) as NonNullable<Project["vehicle"]>)
        : null;
      const nextItems = p.items.map(
        (i) => updateItem(i) as ComponentItem | NoteItem,
      );
      if (changed) next = { ...p, vehicle, items: nextItems };
      break;
    }
    case "setRobotJoint":
    case "resetRobotPose": {
      if (item?.kind !== "component") break;
      const updated =
        c.type === "setRobotJoint"
          ? editRobotJoint(item, c.controlId, c.value)
          : resetRobotPose(item, c.controlIds);
      if (updated !== item)
        next = {
          ...p,
          items: p.items.map((i) => (i.id === item.id ? updated : i)),
        };
      break;
    }
    case "setReview":
      if (c.projectId && c.projectId !== p.id) break;
      if (
        c.expectedReview !== undefined &&
        c.expectedReview !== JSON.stringify(p.review ?? null)
      )
        break;
      try {
        next = parseProject(
          pruneBehaviorRequirements({ ...p, review: c.review }),
        );
      } catch {
        /* Reject stale or malformed linked metadata without altering the document. */
      }
      break;
    case "setPresentationScenes":
      try {
        next = parseProject({ ...p, presentation: { scenes: c.scenes } });
      } catch {
        /* Invalid imported or stale presentation data does not change a concept. */
      }
      break;
    case "restoreRevision":
      if (c.project.id !== p.id) break;
      try {
        next = parseProject({ ...c.project, id: p.id, createdAt: p.createdAt });
      } catch {
        /* Corrupt snapshots leave the current concept intact. */
      }
      break;
    case "setStyle":
      if ((p.visualStyle ?? "realistic") !== c.style)
        next = { ...p, visualStyle: c.style };
      break;
    case "initialize3d":
      next = initializeSpatial(p);
      break;
    case "spatial": {
      const pose = c.pose;
      if (
        !item ||
        item.locked ||
        item.kind === "note" ||
        !Object.values(pose).every(Number.isFinite)
      )
        break;
      const pose3d: Pose3D = {
        x: clamp(pose.x, -10000, 10000),
        y: clamp(pose.y, -10000, 10000),
        z: clamp(pose.z, -10000, 10000),
        rx: clamp(pose.rx, -360, 360),
        ry: clamp(pose.ry, -360, 360),
        rz: clamp(pose.rz, -360, 360),
        scale: clamp(pose.scale, 0.05, 20),
      };
      if (item.kind === "component" && item.mount) {
        const host = hostOf(p, item.mount.hostId);
        const mount = host ? mountDefinition(host, item.mount.mountId) : null;
        if (host && mount && host.pose3d) {
          const adjust3d = bindingAdjust3d(host.pose3d, mount, pose3d, host);
          next = {
            ...p,
            items: p.items.map((i) =>
              i.id === item.id && i.kind === "component"
                ? {
                    ...i,
                    mount: { ...i.mount!, adjust3d },
                    ...(i.pose3d
                      ? { pose3d: { ...i.pose3d, scale: pose3d.scale } }
                      : {}),
                  }
                : i,
            ),
          };
          break;
        }
      }
      next =
        item.kind === "vehicle"
          ? { ...p, vehicle: { ...item, pose3d } }
          : {
              ...p,
              items: p.items.map((i) =>
                i.id === item.id ? { ...i, pose3d } : i,
              ),
            };
      break;
    }
    case "moveMany": {
      if (!Number.isFinite(c.dx) || !Number.isFinite(c.dy)) break;
      const ids = new Set(c.ids);
      next = p;
      for (const i of allItems(p)) {
        if (!ids.has(i.id)) continue;
        // A mounted child whose host also moves travels with the cascade.
        if (i.kind === "component" && i.mount) {
          const hostMoves =
            (p.vehicle?.id === i.mount.hostId && ids.has(p.vehicle.id)) ||
            ids.has(i.mount.hostId);
          if (hostMoves) continue;
        }
        next = applyPatch(next, i, { x: i.x + c.dx, y: i.y + c.dy });
      }
      break;
    }
    case "align": {
      const picked = allItems(p).filter(
        (i) => c.ids.includes(i.id) && !i.locked,
      );
      if (picked.length < 2) break;
      const start = Math.min(...picked.map((i) => i[c.axis]));
      const size = (i: Item) => (c.axis === "x" ? i.width : renderedHeight(i));
      const end = Math.max(...picked.map((i) => i[c.axis] + size(i)));
      next = picked.reduce(
        (result, i) =>
          applyCommand(result, {
            type: "patch",
            id: i.id,
            patch: {
              [c.axis]:
                c.edge === "start"
                  ? start
                  : c.edge === "end"
                    ? end - size(i)
                    : (start + end - size(i)) / 2,
            },
          }),
        p,
      );
      break;
    }
    case "group": {
      const ids = new Set(
        c.ids.filter((id) => p.items.some((i) => i.id === id && !i.locked)),
      );
      if (ids.size < 2 || p.groups.length >= 250) break;
      const group = {
        id: createId(),
        name: c.name.trim().slice(0, 80) || "Component group",
      };
      next = {
        ...p,
        groups: [...p.groups, group],
        items: p.items.map((i) =>
          ids.has(i.id) ? { ...i, groupId: group.id } : i,
        ),
      };
      break;
    }
    case "ungroup": {
      const groups = new Set(
        p.items
          .filter((i) => c.ids.includes(i.id) && !i.locked)
          .map((i) => i.groupId),
      );
      next = {
        ...p,
        items: p.items.map((i) => {
          if (i.locked || !i.groupId || !groups.has(i.groupId)) return i;
          const { groupId: _, ...rest } = i;
          return rest;
        }),
      };
      break;
    }
    case "deleteMany":
      next = c.ids.reduce(
        (result, id) => applyCommand(result, { type: "delete", id }),
        p,
      );
      break;
    case "duplicateMany": {
      const picked = p.items.filter((i) => c.ids.includes(i.id) && !i.locked);
      if (!picked.length || picked.length + p.items.length > 500) break;
      const ids = new Map(picked.map((i) => [i.id, createId()]));
      const grouped = p.groups.filter((g) =>
        picked.some((i) => i.groupId === g.id),
      );
      if (p.groups.length + grouped.length > 250) break;
      const groupIds = new Map(grouped.map((g) => [g.id, createId()]));
      const copies = picked.map((i) => {
        // Copies start free: a mount holds one component.
        const rest =
          structuredClone(i).kind === "component"
            ? stripMount(structuredClone(i) as ComponentItem)
            : structuredClone(i);
        return {
          ...rest,
          id: ids.get(i.id)!,
          x: clamp(i.x + 24, -100000, 100000),
          y: clamp(i.y + 24, -100000, 100000),
          ...(i.pose3d
            ? {
                pose3d: {
                  ...i.pose3d,
                  x: clamp(i.pose3d.x + 0.4, -10000, 10000),
                  z: clamp(i.pose3d.z + 0.4, -10000, 10000),
                },
              }
            : {}),
          ...(i.groupId ? { groupId: groupIds.get(i.groupId) } : {}),
        };
      });
      const edges = p.connections
        .filter((e) => ids.has(e.source) && ids.has(e.target))
        .map((e) => ({
          ...e,
          id: createId(),
          source: ids.get(e.source)!,
          target: ids.get(e.target)!,
        }));
      if (p.connections.length + edges.length > 1000) break;
      const assemblies = (p.assemblies ?? [])
        .filter((assembly) => assembly.itemIds.every((id) => ids.has(id)))
        .map((assembly) => ({
          ...assembly,
          id: createId(),
          name: `${assembly.name} copy`.slice(0, 80),
          itemIds: assembly.itemIds.map((id) => ids.get(id)!),
          ports: assembly.ports.map((port) => ({
            ...port, id: createId(), itemId: ids.get(port.itemId)!,
          })),
        }));
      if ((p.assemblies?.length ?? 0) + assemblies.length > 50) break;
      next = {
        ...p,
        items: [...p.items, ...copies],
        connections: [...p.connections, ...edges],
        groups: [
          ...p.groups,
          ...grouped.map((g) => ({
            ...g,
            id: groupIds.get(g.id)!,
            name: (g.name + " copy").slice(0, 80),
          })),
        ],
        ...(assemblies.length ? { assemblies: [...(p.assemblies ?? []), ...assemblies] } : {}),
      };
      break;
    }
    case "rename": {
      const name = c.name.trim().slice(0, 120) || "Untitled concept";
      if (name !== p.name) next = { ...p, name };
      break;
    }
    case "add":
      if (p.items.length < 500 && !allItems(p).some((i) => i.id === c.item.id))
        next = { ...p, items: [...p.items, c.item] };
      break;
    case "patch":
      if (item) next = applyPatch(p, item, c.patch);
      break;
    case "mount": {
      if (item && item.kind === "component" && !item.locked && !item.mount) {
        if (
          findCompatibleMounts(p, c.hostId, item.asset).some(
            (m) => m.id === c.mountId,
          )
        )
          next = {
            ...p,
            items: p.items.map((i) =>
              i.id === item.id
                ? { ...i, mount: { hostId: c.hostId, mountId: c.mountId } }
                : i,
            ),
          };
      }
      break;
    }
    case "detach":
      if (item && item.kind === "component" && item.mount && !item.locked)
        next = {
          ...p,
          items: p.items.map((i) =>
            i.id === item.id && i.kind === "component" ? stripMount(i) : i,
          ),
        };
      break;
    case "delete":
      if (item && !item.locked)
        next = {
          ...p,
          vehicle: p.vehicle?.id === c.id ? null : p.vehicle,
          items: p.items
            .filter((i) => i.id !== c.id)
            // Deleting a host detaches its bound items in place.
            .map((i) =>
              i.kind === "component" && i.mount?.hostId === c.id
                ? stripMount(i)
                : i,
            ),
          connections: p.connections.filter(
            (e) => e.source !== c.id && e.target !== c.id,
          ),
        };
      else if (!item && p.connections.some((e) => e.id === c.id))
        next = {
          ...p,
          connections: p.connections.filter((e) => e.id !== c.id),
        };
      break;
    case "duplicate":
      next = applyCommand(p, { type: "duplicateMany", ids: [c.id] });
      break;
    case "connect": {
      const kind: ConnectionKind = c.kind ?? "data";
      const assetOf = (id: string) =>
        p.items.find(
          (i): i is ComponentItem => i.id === id && i.kind === "component",
        )?.asset as string | undefined;
      const portValid = (itemId: string, portId?: string) =>
        portId === undefined ||
        (PORTS[assetOf(itemId) ?? ""] ?? []).some(
          (port) => port.id === portId && port.kind === kind,
        );
      if (
        c.source !== c.target &&
        p.connections.length < 1000 &&
        [c.source, c.target].every((id) =>
          p.items.some((i) => i.id === id && i.kind === "component"),
        ) &&
        !p.connections.some(
          (e) =>
            e.source === c.source &&
            e.target === c.target &&
            e.kind === kind &&
            e.sourcePort === c.sourcePort &&
            e.targetPort === c.targetPort &&
            e.technology === c.technology,
        ) &&
        (c.technology === undefined ||
          TECHNOLOGIES[kind].includes(c.technology)) &&
        portValid(c.source, c.sourcePort) &&
        portValid(c.target, c.targetPort)
      )
        next = {
          ...p,
          connections: [
            ...p.connections,
            {
              id: createId(),
              source: c.source,
              target: c.target,
              kind,
              ...(c.technology !== undefined
                ? { technology: c.technology }
                : {}),
              ...(c.sourcePort !== undefined
                ? { sourcePort: c.sourcePort }
                : {}),
              ...(c.targetPort !== undefined
                ? { targetPort: c.targetPort }
                : {}),
              label: "",
              arrow: true,
              color: "#8499AB",
            },
          ],
        };
      break;
    }
    case "patchConnection": {
      next = {
        ...p,
        connections: p.connections.map((e) => {
          if (e.id !== c.id) return e;
          const source = c.patch.source ?? e.source;
          const target = c.patch.target ?? e.target;
          if (
            source === target ||
            ![source, target].every((id) =>
              p.items.some(
                (item) => item.id === id && item.kind === "component",
              ),
            )
          )
            return e;
          const kind =
            c.patch.kind !== undefined &&
            (CONNECTION_KINDS as string[]).includes(c.patch.kind)
              ? c.patch.kind
              : e.kind;
          const assetOf = (id: string) =>
            p.items.find(
              (i): i is ComponentItem => i.id === id && i.kind === "component",
            )?.asset as string | undefined;
          const portFits = (itemId: string, portId: string | undefined) =>
            portId === undefined ||
            (PORTS[assetOf(itemId) ?? ""] ?? []).some(
              (port) => port.id === portId && port.kind === kind,
            );
          const technology =
            c.patch.technology !== undefined
              ? TECHNOLOGIES[kind].includes(c.patch.technology)
                ? c.patch.technology
                : e.technology
              : e.technology !== undefined &&
                  !TECHNOLOGIES[kind].includes(e.technology)
                ? undefined
                : e.technology;
          const sourcePort =
            c.patch.sourcePort === ""
              ? undefined
              : portFits(
                    source,
                    c.patch.sourcePort ??
                      (source === e.source ? e.sourcePort : undefined),
                  )
                ? (c.patch.sourcePort ??
                  (source === e.source ? e.sourcePort : undefined))
                : undefined;
          const targetPort =
            c.patch.targetPort === ""
              ? undefined
              : portFits(
                    target,
                    c.patch.targetPort ??
                      (target === e.target ? e.targetPort : undefined),
                  )
                ? (c.patch.targetPort ??
                  (target === e.target ? e.targetPort : undefined))
                : undefined;
          const updated: Connection = {
            ...e,
            source,
            target,
            kind,
            technology,
            sourcePort,
            targetPort,
            ...(e.declaration
              ? {
                  declaration: {
                    ...e.declaration,
                    source:
                      source !== e.source ||
                      sourcePort !== e.sourcePort ||
                      kind !== e.kind
                        ? {}
                        : e.declaration.source,
                    target:
                      target !== e.target ||
                      targetPort !== e.targetPort ||
                      kind !== e.kind
                        ? {}
                        : e.declaration.target,
                  },
                }
              : {}),
            ...(c.patch.label !== undefined
              ? { label: c.patch.label.slice(0, 160) }
              : {}),
            ...(c.patch.arrow !== undefined ? { arrow: c.patch.arrow } : {}),
            ...(c.patch.color && /^#[\da-f]{6}$/i.test(c.patch.color)
              ? { color: c.patch.color }
              : {}),
          };
          if (
            p.connections.some(
              (other) =>
                other.id !== e.id &&
                other.source === source &&
                other.target === target &&
                other.kind === kind &&
                other.sourcePort === sourcePort &&
                other.targetPort === targetPort &&
                other.technology === technology,
            )
          )
            return e;
          return updated;
        }),
      };
      break;
    }
    case "reorder": {
      const i = p.items.findIndex((i) => i.id === c.id),
        j = i + c.direction;
      if (i >= 0 && j >= 0 && j < p.items.length) {
        const items = [...p.items];
        [items[i], items[j]] = [items[j], items[i]];
        next = { ...p, items };
      }
      break;
    }
    case "setVehicle": {
      // Custom vehicles keep their upload across view switches and re-selection.
      const customModelId =
        c.asset === "custom"
          ? (c.customModelId ?? p.vehicle?.customModelId)
          : undefined;
      let vehicle = makeVehicle(c.asset, c.view, customModelId);
      if (p.vehicle) {
        const old = p.vehicle,
          from = vehicleDimensions(old.asset, old.view),
          to = vehicleDimensions(c.asset, c.view),
          width = clamp((old.width / from.width) * to.width, 8, 10000),
          height = clamp((old.height / from.height) * to.height, 8, 10000);
        const labelWasDefault =
          old.label === vehicleDefinition(old.asset).name ||
          old.label === modelMeta(old.customModelId)?.name;
        vehicle = {
          ...old,
          asset: c.asset,
          view: c.view,
          ...(customModelId ? { customModelId } : { customModelId: undefined }),
          width,
          height,
          x: clamp(old.x + (old.width - width) / 2, -100000, 100000),
          y: clamp(old.y + (old.height - height) / 2, -100000, 100000),
          label: labelWasDefault
            ? (modelMeta(customModelId)?.name ??
              vehicleDefinition(c.asset).name)
            : old.label,
        };
        if (
          old.materials &&
          (old.asset !== c.asset || old.customModelId !== customModelId)
        ) {
          // Traversal slots belong to one model, not the replacement platform.
          const semantic = Object.fromEntries(
            Object.entries(old.materials).filter(
              ([region]) => !region.startsWith("slot:"),
            ),
          );
          if (Object.keys(semantic).length) vehicle.materials = semantic;
          else delete vehicle.materials;
        }
      }
      if (
        !p.vehicle ||
        p.vehicle.asset !== c.asset ||
        p.vehicle.view !== c.view ||
        p.vehicle.customModelId !== vehicle.customModelId
      ) {
        // Switching platform type detaches bound components in place; a view
        // switch keeps bindings and the cascade repositions them.
        const detachAll = !!p.vehicle && p.vehicle.asset !== c.asset;
        next = {
          ...p,
          vehicle,
          items: detachAll
            ? p.items.map((i) =>
                i.kind === "component" && i.mount?.hostId === p.vehicle!.id
                  ? stripMount(i)
                  : i,
              )
            : p.items,
        };
      }
      break;
    }
    case "setAdvisories": {
      const advisories = c.advisories;
      const normalized =
        advisories &&
        ((advisories.disabledPacks?.length ?? 0) > 0 ||
          advisories.mipiMaxLength !== undefined)
          ? {
              ...(advisories.disabledPacks?.length
                ? { disabledPacks: advisories.disabledPacks }
                : {}),
              ...(advisories.mipiMaxLength !== undefined
                ? { mipiMaxLength: advisories.mipiMaxLength }
                : {}),
            }
          : undefined;
      if (normalized ?? p.advisories)
        next = {
          ...p,
          ...(normalized
            ? { advisories: normalized }
            : { advisories: undefined }),
        };
      break;
    }
  }
  if (
    next === p ||
    (c.type !== "applySimulation" && JSON.stringify(next) === JSON.stringify(p))
  )
    return p;
  next = pruneAssemblyReferences(pruneReviewLinks(recomputeBindings(next)));
  if (
    c.type === "delete" ||
    c.type === "deleteMany" ||
    c.type === "mount" ||
    c.type === "setVehicle"
  )
    next = pruneMotionReferences(next);
  next = {
    ...next,
    groups: next.groups.filter((g) =>
      next.items.some((i) => i.groupId === g.id),
    ),
  };
  return { ...next, updatedAt: new Date().toISOString() };
}
