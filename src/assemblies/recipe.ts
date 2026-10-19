import { portsOf, recomputeBindings } from "../assets/interactions";
import { modelMeta } from "../assets/modelStore";
import { clamp, contentBounds } from "../editor/geometry";
import { createId } from "../model/id";
import type { AssemblyReview, ReviewLinks } from "../model/review";
import type {
  AssemblyBoundaryPort,
  AssemblyInstance,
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
  /**
   * Boundary endpoints the recipe exposes. Each maps to an actual catalog
 * port of one of `items`; `itemId` references the recipe's item ids.
   */
  ports?: AssemblyBoundaryPort[];
  /** Review records allocated to the recipe's parts at capture time. */
  review?: AssemblyReview;
};

export type AssemblyDraft = Omit<
  AssemblyRecipe,
  "id" | "createdAt" | "updatedAt" | "name"
>;

export type CaptureFailure = { reason: "empty"; message: string };

/** One candidate boundary endpoint offered at capture, with its context. */
export type BoundaryPortCandidate = {
  port: AssemblyBoundaryPort;
  /** Kind and direction derive from the catalog port; never restated. */
  kind: string;
  direction: string;
  /** What the endpoint wired to outside the selection. */
  externalLabel: string;
};

/** What review capture carries, trims, and downgrades, for the UI notice. */
export type ReviewCaptureNotice = {
  requirements: number;
  assumptions: number;
  functions: number;
  decisions: number;
  /** Links to objects outside the selection that were left behind. */
  trimmedLinks: number;
  /** Verified assumptions that cannot stay verified in a copy. */
  downgraded: number;
};

export type CaptureResult =
  | {
      ok: true;
      draft: AssemblyDraft;
      /** Candidate endpoints (pre-selected in `draft.ports`) to confirm or drop. */
      candidates: BoundaryPortCandidate[];
      reviewNotice: ReviewCaptureNotice | null;
    }
  | { ok: false; failure: CaptureFailure };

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
  const candidates = boundaryCandidates(project, items, connections);
  const insideItemIds = new Set(items.map((i) => i.id));
  const insideComponentIds = new Set(
    items.filter((i): i is ComponentItem => i.kind === "component").map((i) => i.id),
  );
  const scoped = scopedReviewOf(
    project,
    insideItemIds,
    insideComponentIds,
    new Set(connections.map((e) => e.id)),
  );
  return {
    ok: true,
    draft: {
      items,
      connections,
      groups,
      modelIds: modelIdsOf(items),
      ...(candidates.length
        ? { ports: candidates.map((candidate) => candidate.port) }
        : {}),
      ...(scoped.review ? { review: scoped.review } : {}),
    },
    candidates,
    reviewNotice: scoped.notice,
  };
}

/** A default boundary label: the port's own, disambiguated when reused. */
export function nextBoundaryLabel(
  itemLabel: string,
  portLabel: string,
  taken: Set<string>,
): string {
  const clean = (text: string) => text.replace(/\s+/g, " ").trim();
  let label = clean(portLabel).slice(0, 100);
  if (taken.has(label)) {
    const base = clean(`${itemLabel} ${portLabel}`).slice(0, 90);
    label = base;
    for (let n = 2; taken.has(label); n++) label = `${base} ${n}`.slice(0, 100);
  }
  taken.add(label);
  return label;
}

/**
 * Candidate boundary endpoints: catalog ports of selected components that
 * wiring already connects to something outside the selection. Connections
 * without an explicit port offer nothing — a boundary never invents an
 * endpoint the hardware does not have.
 */
function boundaryCandidates(
  project: Project,
  items: (ComponentItem | NoteItem)[],
  connections: Connection[],
): BoundaryPortCandidate[] {
  const inside = new Set(items.map((i) => i.id));
  const internal = new Set(connections.map((e) => e.id));
  const itemById = new Map(items.map((i) => [i.id, i] as const));
  const outsideLabel = (id: string) =>
    project.items.find((i) => i.id === id)?.label ??
    (project.vehicle?.id === id
      ? project.vehicle.label
      : "hardware outside this selection");
  const candidates: BoundaryPortCandidate[] = [];
  const seenEndpoints = new Set<string>();
  const seenLabels = new Set<string>();
  for (const edge of project.connections) {
    const sourceIn = inside.has(edge.source);
    const targetIn = inside.has(edge.target);
    if (sourceIn === targetIn) continue; // internal or fully external wiring
    const itemId = sourceIn ? edge.source : edge.target;
    const portId = sourceIn ? edge.sourcePort : edge.targetPort;
    if (!portId) continue;
    const item = itemById.get(itemId);
    if (!item || item.kind !== "component") continue;
    const port = portsOf(item.asset).find((p) => p.id === portId);
    if (!port) continue;
    const key = `${itemId} ${portId}`;
    if (seenEndpoints.has(key)) continue;
    seenEndpoints.add(key);
    candidates.push({
      port: {
        id: createId(),
        label: nextBoundaryLabel(item.label, port.label, seenLabels),
        itemId,
        portId,
      },
      kind: port.kind,
      direction: port.direction,
      externalLabel: outsideLabel(sourceIn ? edge.target : edge.source),
    });
  }
  // `internal` documents which wiring stays inside; boundary candidates come
  // only from crossings, so it is not consulted further here.
  void internal;
  return candidates;
}

/**
 * The review slice a recipe may carry: only records allocated to the selected
 * hardware (plus the requirements those records depend on), with links to
 * anything outside the selection left behind. A copy never certifies new
 * hardware — verified assumptions downgrade to documented (when their
 * evidence text survives) or assumed, and evidence snapshots never travel.
 */
function scopedReviewOf(
  project: Project,
  insideItemIds: Set<string>,
  insideComponentIds: Set<string>,
  internalConnectionIds: Set<string>,
): { review: AssemblyReview | undefined; notice: ReviewCaptureNotice | null } {
  const source = project.review;
  if (!source) return { review: undefined, notice: null };
  let trimmedLinks = 0;
  let downgraded = 0;
  const allocated = (record: ReviewLinks) =>
    record.itemIds.some((id) => insideItemIds.has(id)) ||
    record.connectionIds.some((id) => internalConnectionIds.has(id));
  const keepItemLinks = (ids: string[], componentsOnly: boolean) => {
    const kept = ids.filter(
      (id) =>
        insideItemIds.has(id) &&
        (!componentsOnly || insideComponentIds.has(id)),
    );
    trimmedLinks += ids.length - kept.length;
    return kept;
  };
  const keepConnectionLinks = (ids: string[]) => {
    const kept = ids.filter((id) => internalConnectionIds.has(id));
    trimmedLinks += ids.length - kept.length;
    return kept;
  };
  const requirements = source.requirements.filter(allocated);
  const assumptions = source.assumptions.filter(allocated);
  const functions = (source.functions ?? []).filter(allocated);
  const decisions = (source.decisions ?? []).filter(allocated);
  // Requirement closure: what the carried records depend on travels too, even
  // when it was never allocated to this hardware directly.
  const requirementIdSet = new Set(requirements.map((r) => r.id));
  for (const record of [...assumptions, ...functions, ...decisions])
    for (const id of record.requirementIds) requirementIdSet.add(id);
  const carriedRequirements = source.requirements
    .filter((r) => requirementIdSet.has(r.id))
    .map((r) => ({
      ...structuredClone(r),
      itemIds: keepItemLinks(r.itemIds, false),
      connectionIds: keepConnectionLinks(r.connectionIds),
    }));
  const carriedRequirementIds = new Set(carriedRequirements.map((r) => r.id));
  const keepRequirementLinks = (ids: string[]) => {
    const kept = ids.filter((id) => carriedRequirementIds.has(id));
    trimmedLinks += ids.length - kept.length;
    return kept;
  };
  const carriedAssumptions = assumptions.map((assumption) => {
    const { evidenceSnapshot: _snapshot, ...rest } = structuredClone(assumption);
    const status =
      assumption.status === "verified"
        ? assumption.evidence.trim()
          ? "documented"
          : "assumed"
        : assumption.status;
    if (status !== assumption.status) downgraded++;
    return {
      ...rest,
      status,
      copiedFrom: {
        projectId: project.id,
        recordId: assumption.id,
        status: assumption.status,
      },
      itemIds: keepItemLinks(rest.itemIds, false),
      connectionIds: keepConnectionLinks(rest.connectionIds),
      requirementIds: keepRequirementLinks(rest.requirementIds),
    };
  });
  const carriedFunctions = functions.map((fn) => ({
    ...structuredClone(fn),
    // Functions allocate hardware, never notes, so note links never travel.
    itemIds: keepItemLinks(fn.itemIds, true),
    connectionIds: keepConnectionLinks(fn.connectionIds),
    requirementIds: keepRequirementLinks(fn.requirementIds),
  }));
  const carriedDecisions = decisions.map((decision) => ({
    ...structuredClone(decision),
    itemIds: keepItemLinks(decision.itemIds, false),
    connectionIds: keepConnectionLinks(decision.connectionIds),
    requirementIds: keepRequirementLinks(decision.requirementIds),
  }));
  const review: AssemblyReview = {
    requirements: carriedRequirements,
    assumptions: carriedAssumptions,
    ...(carriedFunctions.length ? { functions: carriedFunctions } : {}),
    ...(carriedDecisions.length ? { decisions: carriedDecisions } : {}),
  };
  if (
    !review.requirements.length &&
    !review.assumptions.length &&
    !review.functions?.length &&
    !review.decisions?.length
  )
    return { review: undefined, notice: null };
  return {
    review,
    notice: {
      requirements: review.requirements.length,
      assumptions: review.assumptions.length,
      functions: review.functions?.length ?? 0,
      decisions: review.decisions?.length ?? 0,
      trimmedLinks,
      downgraded,
    },
  };
}

/**
 * Every ID an inserted assembly must not alias: schema 5 enforces uniqueness
 * across items, groups, connections, review records (including decision
 * criteria and alternatives), assembly instances and their boundary ports,
 * presentation scenes, and motion scenarios/keyframes.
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
  for (const fn of project.review?.functions ?? []) taken.add(fn.id);
  for (const decision of project.review?.decisions ?? []) {
    taken.add(decision.id);
    for (const criterion of decision.criteria) taken.add(criterion.id);
    for (const alternative of decision.alternatives)
      taken.add(alternative.id);
  }
  for (const assembly of project.assemblies ?? []) {
    taken.add(assembly.id);
    for (const port of assembly.ports) taken.add(port.id);
  }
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
  /** The copy as one logical assembly boundary: members and ports remapped. */
  assembly: AssemblyInstance;
  /** Carried review records with every ID freshly minted, or undefined. */
  review: AssemblyReview | undefined;
};

export function planInsertion(
  recipe: Pick<AssemblyRecipe, "items" | "connections" | "groups"> &
    Partial<Pick<AssemblyRecipe, "name" | "ports" | "review">>,
  project: Project,
): InsertionPlan {
  const taken = reservedIds(project);
  const itemIds = new Map(
    recipe.items.map((item) => [item.id, freshId(taken)] as const),
  );
  const groupIds = new Map(
    recipe.groups.map((group) => [group.id, freshId(taken)] as const),
  );
  const connectionIds = new Map(
    recipe.connections.map((edge) => [edge.id, freshId(taken)] as const),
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
      id: connectionIds.get(edge.id)!,
      source: itemIds.get(edge.source) ?? "",
      target: itemIds.get(edge.target) ?? "",
    }))
    .filter((edge) => edge.source && edge.target);
  const groups = recipe.groups.map((group) => ({
    ...structuredClone(group),
    id: groupIds.get(group.id)!,
  }));
  // The inserted copy becomes one named boundary: every member is a fresh
  // item, ports follow their items, and each endpoint is exposed once.
  const exposed = new Set<string>();
  const carriedPorts = (recipe.ports ?? []).flatMap((port) => {
    const itemId = itemIds.get(port.itemId);
    if (!itemId) return []; // stale port: its item is not in this recipe
    const key = `${itemId} ${port.portId}`;
    if (exposed.has(key)) return [];
    exposed.add(key);
    return [
      {
        label:
          port.label.replace(/\s+/g, " ").trim().slice(0, 100) || port.portId,
        itemId,
        portId: port.portId,
      },
    ];
  });
  const assembly: AssemblyInstance = {
    id: freshId(taken),
    name: assemblyName(recipe.name ?? ""),
    itemIds: items.map((item) => item.id),
    ports: carriedPorts.slice(0, 64).map((port) => ({
      ...port,
      id: freshId(taken),
    })),
  };
  const review = remapReview(
    recipe.review,
    taken,
    itemIds,
    connectionIds,
  );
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
    assembly,
    review,
  };
}

/** Fresh IDs for every carried review record, with all links remapped. */
function remapReview(
  review: AssemblyReview | undefined,
  taken: Set<string>,
  itemIds: Map<string, string>,
  connectionIds: Map<string, string>,
): AssemblyReview | undefined {
  if (!review) return undefined;
  const requirementIds = new Map(
    review.requirements.map((r) => [r.id, freshId(taken)] as const),
  );
  const assumptionIds = new Map(
    review.assumptions.map((a) => [a.id, freshId(taken)] as const),
  );
  const functionIds = new Map(
    (review.functions ?? []).map((f) => [f.id, freshId(taken)] as const),
  );
  const decisionIds = new Map(
    (review.decisions ?? []).map((d) => [d.id, freshId(taken)] as const),
  );
  const mapIds = (ids: string[], mapping: Map<string, string>) =>
    ids
      .map((id) => mapping.get(id))
      .filter((id): id is string => !!id);
  const mapLinks = (record: ReviewLinks) => ({
    itemIds: mapIds(record.itemIds, itemIds),
    connectionIds: mapIds(record.connectionIds, connectionIds),
  });
  const requirements = review.requirements.map((r) => ({
    ...structuredClone(r),
    id: requirementIds.get(r.id)!,
    ...mapLinks(r),
  }));
  const assumptions = review.assumptions.map((assumption) => {
    const { evidenceSnapshot: _snapshot, ...rest } =
      structuredClone(assumption);
    // A copy never certifies new hardware, wherever the recipe came from:
    // verified work downgrades to documented when its evidence text
    // survives (assumed otherwise), snapshots never travel, and provenance
    // is kept only when the recipe truthfully records one — never invented.
    const status =
      assumption.status === "verified"
        ? assumption.evidence.trim()
          ? "documented"
          : "assumed"
        : assumption.status;
    return {
      ...rest,
      status,
      id: assumptionIds.get(assumption.id)!,
      ...mapLinks(assumption),
      requirementIds: mapIds(assumption.requirementIds, requirementIds),
    };
  });
  const functions = (review.functions ?? []).map((fn) => ({
    ...structuredClone(fn),
    id: functionIds.get(fn.id)!,
    ...mapLinks(fn),
    requirementIds: mapIds(fn.requirementIds, requirementIds),
  }));
  const decisions = (review.decisions ?? []).map((decision) => {
    const { selectedAlternativeId: _selected, ...rest } =
      structuredClone(decision);
    const criteriaIds = new Map(
      decision.criteria.map((c) => [c.id, freshId(taken)] as const),
    );
    const alternativeIds = new Map(
      decision.alternatives.map((a) => [a.id, freshId(taken)] as const),
    );
    const selectedAlternativeId = decision.selectedAlternativeId
      ? alternativeIds.get(decision.selectedAlternativeId)
      : undefined;
    return {
      ...rest,
      id: decisionIds.get(decision.id)!,
      ...mapLinks(decision),
      requirementIds: mapIds(decision.requirementIds, requirementIds),
      criteria: decision.criteria.map((criterion) => ({
        ...criterion,
        id: criteriaIds.get(criterion.id)!,
      })),
      alternatives: decision.alternatives.map((alternative) => ({
        ...alternative,
        id: alternativeIds.get(alternative.id)!,
        values: Object.fromEntries(
          Object.entries(alternative.values)
            .map(([key, value]) => [criteriaIds.get(key), value] as const)
            .filter((entry): entry is [string, string] => !!entry[0]),
        ),
      })),
      ...(selectedAlternativeId
        ? { selectedAlternativeId }
        : {}),
    };
  });
  const scoped: AssemblyReview = {
    requirements,
    assumptions,
    ...(functions.length ? { functions } : {}),
    ...(decisions.length ? { decisions } : {}),
  };
  if (
    !scoped.requirements.length &&
    !scoped.assumptions.length &&
    !scoped.functions?.length &&
    !scoped.decisions?.length
  )
    return undefined;
  return scoped;
}

export type InsertionOutcome = { ok: true } | { ok: false; error: string };

/**
 * Insert one copy of the recipe as a single atomic command (one undo), then
 * select the inserted items. The copy lands as one assembly boundary with its
 * carried review records; the command revalidates the whole merged concept,
 * so a rejected insert adds nothing — no items, no boundary, no records.
 */
export function insertAssemblyInto(
  editor: Editor,
  recipe: AssemblyRecipe,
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
    assemblies: [plan.assembly],
    ...(plan.review ? { review: plan.review } : {}),
  });
  if (!after || after === before)
    return {
      ok: false,
      error:
        "The assembly could not be inserted: this concept is at its item, wiring, group, assembly, or review record limit.",
    };
  if (plan.primaryId) editor.setSelection(plan.primaryId);
  for (const id of plan.selection)
    if (id !== plan.primaryId) editor.setSelection(id, true);
  return { ok: true };
}
