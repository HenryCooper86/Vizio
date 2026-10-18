import { recomputeBindings } from "../assets/interactions";
import { modelMeta } from "../assets/modelStore";
import { clamp, contentBounds } from "../editor/geometry";
import { createId } from "../model/id";
import type {
  ComponentItem,
  Connection,
  ItemGroup,
  NoteItem,
  Project,
} from "../model/types";
import type { Editor } from "../editor/useEditor";

/**
 * A reusable assembly is a device-local snapshot of a selection: components
 * and notes, their internal wiring, and the flat groups they belong to. It
 * never contains a vehicle platform, and items mounted on something outside
 * the selection detach at their resolved placement instead of pulling the
 * external host in.
 */
export type AssemblyRecipe = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  items: (ComponentItem | NoteItem)[];
  connections: Connection[];
  groups: ItemGroup[];
  /** Uploaded models the items reference; bytes stay in the model store. */
  modelIds: string[];
};

export type AssemblyDraft = Omit<
  AssemblyRecipe,
  "id" | "createdAt" | "updatedAt" | "name"
>;

export type CaptureFailure = { reason: "empty"; message: string };

export type CaptureResult =
  { ok: true; draft: AssemblyDraft } | { ok: false; failure: CaptureFailure };

const EMPTY_SELECTION: CaptureFailure = {
  reason: "empty",
  message:
    "Select one or more components or notes on the canvas to save as an assembly. " +
    "Vehicle platforms belong to a single concept, so they are not assemblies — " +
    "select the parts mounted on them instead; those detach in place.",
};

export function assemblyName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, 80);
  return name || "Untitled assembly";
}

/** A helpful default name derived from what the selection contains. */
export function defaultAssemblyName(draft: AssemblyDraft): string {
  const parts = draft.items.filter((i) => i.kind === "component").length;
  const notes = draft.items.length - parts;
  if (parts) return `${parts}-part assembly`;
  return notes === 1 ? "Saved note" : `${notes} notes`;
}

export function modelIdsOf(items: (ComponentItem | NoteItem)[]): string[] {
  return [
    ...new Set(
      items
        .filter(
          (i): i is ComponentItem =>
            i.kind === "component" && i.asset === "custom",
        )
        .map((i) => i.customModelId)
        .filter((id): id is string => !!id),
    ),
  ];
}

/** Uploaded models the recipe needs that are no longer on this device. */
export function missingModelIds(
  recipe: Pick<AssemblyRecipe, "items">,
): string[] {
  return modelIdsOf(recipe.items).filter((id) => !modelMeta(id));
}

export function captureSelection(
  project: Project,
  selectedIds: readonly string[],
): CaptureResult {
  const chosen = new Set(
    project.items.filter((i) => selectedIds.includes(i.id)).map((i) => i.id),
  );
  if (!chosen.size) return { ok: false, failure: EMPTY_SELECTION };
  // Selecting a host takes its mounted descendants, transitively.
  for (let grew = true; grew;) {
    grew = false;
    for (const item of project.items)
      if (
        item.kind === "component" &&
        item.mount &&
        chosen.has(item.mount.hostId) &&
        !chosen.has(item.id)
      ) {
        chosen.add(item.id);
        grew = true;
      }
  }
  // Bindings keep derived 2D/3D caches; recompute so detached items freeze at
  // their current resolved placement rather than a stale cache.
  const resolved = recomputeBindings(project);
  const items = resolved.items
    .filter((i) => chosen.has(i.id))
    .map((item) => {
      const clone = structuredClone(item);
      if (
        clone.kind === "component" &&
        clone.mount &&
        !chosen.has(clone.mount.hostId)
      )
        delete clone.mount; // external host stays in the source concept
      return clone;
    });
  const connections = project.connections
    .filter((e) => chosen.has(e.source) && chosen.has(e.target))
    .map((e) => structuredClone(e));
  const groupIds = new Set(
    items.map((i) => i.groupId).filter((g): g is string => !!g),
  );
  const groups = project.groups
    .filter((g) => groupIds.has(g.id))
    .map((g) => structuredClone(g));
  return {
    ok: true,
    draft: { items, connections, groups, modelIds: modelIdsOf(items) },
  };
}

/**
 * Every ID an inserted assembly must not alias: schema 5 enforces uniqueness
 * across items, groups, connections, review links, presentation scenes, and
 * motion scenarios/keyframes.
 */
export function reservedIds(project: Project): Set<string> {
  const taken = new Set<string>([project.id]);
  if (project.vehicle) taken.add(project.vehicle.id);
  for (const item of project.items) taken.add(item.id);
  for (const edge of project.connections) taken.add(edge.id);
  for (const group of project.groups) taken.add(group.id);
  for (const scene of project.presentation?.scenes ?? []) taken.add(scene.id);
  for (const scenario of project.motion?.scenarios ?? []) {
    taken.add(scenario.id);
    for (const frame of scenario.keyframes) taken.add(frame.id);
  }
  for (const r of project.review?.requirements ?? []) taken.add(r.id);
  for (const a of project.review?.assumptions ?? []) taken.add(a.id);
  for (const comment of project.review?.comments ?? []) taken.add(comment.id);
  return taken;
}

function freshId(taken: Set<string>): string {
  let id = createId();
  while (taken.has(id)) id = createId();
  taken.add(id);
  return id;
}

/**
 * Where a copy lands: to the right of the concept's current content, in one
 * piece (one shared delta constrained by both canvas and spatial positions).
 * Consecutive inserts grow the content bounds, so copies cascade instead of
 * stacking.
 */
export function insertionTranslation(
  items: (ComponentItem | NoteItem)[],
  project: Project,
): { dx: number; dy: number } {
  if (!items.length) return { dx: 0, dy: 0 };
  let minX = Infinity,
    minY = Infinity;
  let minDx = -Infinity,
    maxDx = Infinity,
    minDy = -Infinity,
    maxDy = Infinity;
  for (const item of items) {
    minX = Math.min(minX, item.x);
    minY = Math.min(minY, item.y);
    minDx = Math.max(minDx, -100000 - item.x);
    maxDx = Math.min(maxDx, 100000 - item.x);
    minDy = Math.max(minDy, -100000 - item.y);
    maxDy = Math.min(maxDy, 100000 - item.y);
    if (item.pose3d) {
      minDx = Math.max(minDx, (-10000 - item.pose3d.x) * 100);
      maxDx = Math.min(maxDx, (10000 - item.pose3d.x) * 100);
      minDy = Math.max(minDy, (-10000 - item.pose3d.z) * 100);
      maxDy = Math.min(maxDy, (10000 - item.pose3d.z) * 100);
    }
  }
  const content = contentBounds(project);
  const dx = clamp(content.x + content.width + 80 - minX, minDx, maxDx);
  const dy = clamp(content.y + 40 - minY, minDy, maxDy);
  return { dx, dy };
}

export type InsertionPlan = {
  items: (ComponentItem | NoteItem)[];
  connections: Connection[];
  groups: ItemGroup[];
  /** New ids of every inserted item, in recipe order. */
  selection: string[];
  primaryId: string | null;
};

export function planInsertion(
  recipe: Pick<AssemblyRecipe, "items" | "connections" | "groups">,
  project: Project,
): InsertionPlan {
  const taken = reservedIds(project);
  const itemIds = new Map(
    recipe.items.map((item) => [item.id, freshId(taken)] as const),
  );
  const groupIds = new Map(
    recipe.groups.map((group) => [group.id, freshId(taken)] as const),
  );
  const { dx, dy } = insertionTranslation(recipe.items, project);
  const items = recipe.items.map((item) => {
    const copy = structuredClone(item);
    copy.id = itemIds.get(item.id)!;
    copy.x = clamp(copy.x + dx, -100000, 100000);
    copy.y = clamp(copy.y + dy, -100000, 100000);
    if (copy.pose3d)
      copy.pose3d = {
        ...copy.pose3d,
        // 3D ground coordinates follow the 2D canvas at the shared 100 px/m scale.
        x: clamp(copy.pose3d.x + dx / 100, -10000, 10000),
        z: clamp(copy.pose3d.z + dy / 100, -10000, 10000),
      };
    if (copy.groupId !== undefined) {
      const groupId = groupIds.get(copy.groupId);
      if (groupId) copy.groupId = groupId;
      else delete copy.groupId;
    }
    if (copy.kind === "component" && copy.mount) {
      const hostId = itemIds.get(copy.mount.hostId);
      if (hostId) copy.mount = { ...copy.mount, hostId };
      else delete copy.mount;
    }
    return copy;
  });
  const connections = recipe.connections
    .map((edge) => ({
      ...structuredClone(edge),
      id: freshId(taken),
      source: itemIds.get(edge.source) ?? "",
      target: itemIds.get(edge.target) ?? "",
    }))
    .filter((edge) => edge.source && edge.target);
  const groups = recipe.groups.map((group) => ({
    ...structuredClone(group),
    id: groupIds.get(group.id)!,
  }));
  const selection = items.map((item) => item.id);
  const primary =
    recipe.items.find((item) => item.kind === "component")?.id ??
    recipe.items[0]?.id;
  return {
    items,
    connections,
    groups,
    selection,
    primaryId: primary ? (itemIds.get(primary) ?? null) : null,
  };
}

export type InsertionOutcome = { ok: true } | { ok: false; error: string };

/**
 * Insert one copy of the recipe as a single atomic command (one undo), then
 * select the inserted items. The command revalidates the whole merged concept,
 * so a rejected insert adds nothing.
 */
export function insertAssemblyInto(
  editor: Editor,
  recipe: Pick<AssemblyRecipe, "name" | "items" | "connections" | "groups">,
): InsertionOutcome {
  if (editor.isGesturing)
    return {
      ok: false,
      error:
        "An edit or preview is still in progress. Finish it before inserting an assembly.",
    };
  const missing = missingModelIds(recipe);
  if (missing.length) {
    const what =
      missing.length === 1
        ? "an uploaded model that is"
        : `${missing.length} uploaded models that are`;
    const them = missing.length === 1 ? "it" : "them";
    return {
      ok: false,
      error: `This assembly needs ${what} no longer on this device. Re-import its exported file to restore ${them}, then insert again.`,
    };
  }
  const plan = planInsertion(recipe, editor.project);
  if (!plan.items.length)
    return { ok: false, error: "This assembly is empty." };
  const before = editor.project;
  const after = editor.dispatch({
    type: "insertAssembly",
    items: plan.items,
    connections: plan.connections,
    groups: plan.groups,
  });
  if (!after || after === before)
    return {
      ok: false,
      error:
        "The assembly could not be inserted: this concept is at its item, wiring, or group limit.",
    };
  if (plan.primaryId) editor.setSelection(plan.primaryId);
  for (const id of plan.selection)
    if (id !== plan.primaryId) editor.setSelection(id, true);
  return { ok: true };
}
