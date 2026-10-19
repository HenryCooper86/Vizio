import { robotPoseSummary } from "../robotics/state";
import type { ComponentItem, Item, Project } from "./types";
import { emptyReview } from "./review";
import { poseFor } from "../spatial/layout";

export type RevisionChange = {
  id: string;
  category: "design" | "layout" | "review" | "presentation";
  kind: "added" | "removed" | "changed";
  text: string;
};

export type RevisionDiff = {
  addedComponents: string[];
  removedComponents: string[];
  renamedComponents: { from: string; to: string }[];
  mountChanges: number;
  poseChanges: { name: string; summary: string }[];
  connectionsAdded: number;
  connectionsRemoved: number;
  platformChanged: boolean;
  changes: RevisionChange[];
};

// Property order is not a document edit. Arrays retain their order unless the
// caller explicitly treats them as an allocation set.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const sorted = (ids: string[]) => [...ids].sort();
function mountValue(item: ComponentItem) {
  const m = item.mount;
  return m
    ? [
        m.hostId,
        m.mountId,
        m.adjust2d?.dx ?? 0,
        m.adjust2d?.dy ?? 0,
        m.adjust2d?.rotation ?? 0,
        m.adjust3d?.x ?? 0,
        m.adjust3d?.y ?? 0,
        m.adjust3d?.z ?? 0,
        m.adjust3d?.rx ?? 0,
        m.adjust3d?.ry ?? 0,
        m.adjust3d?.rz ?? 0,
      ]
    : null;
}

function robotPoseChange(before: ComponentItem, after: ComponentItem) {
  const pose = robotPoseSummary(after);
  if (same(robotPoseSummary(before), pose)) return null;
  return pose.length
    ? pose
        .map(
          (c) =>
            `${c.label}: ${Number(c.value.toFixed(1))}${c.unit === "deg" ? "°" : " mm"}`,
        )
        .join("; ")
    : "Neutral pose";
}

function describeChanges(before: Project, after: Project): RevisionChange[] {
  const changes: RevisionChange[] = [];
  const add = (
    id: string,
    category: RevisionChange["category"],
    text: string,
    kind: RevisionChange["kind"] = "changed",
  ) => changes.push({ id, category, kind, text });
  const valueChange = (
    id: string,
    category: RevisionChange["category"],
    label: string,
    a: unknown,
    b: unknown,
  ) => {
    if (!same(a, b))
      add(
        id,
        category,
        `${label} changed from ${a || "unspecified"} to ${b || "unspecified"}.`,
      );
  };
  const allItems = (p: Project): Item[] => [
    ...(p.vehicle ? [p.vehicle] : []),
    ...p.items,
  ];
  const oldItems = new Map(allItems(before).map((i) => [i.id, i]));
  const newItems = new Map(allItems(after).map((i) => [i.id, i]));
  const baseName = (i: Item) =>
    i.label || (i.kind === "note" ? "Note" : i.asset);
  // Use the same disambiguator on both sides, even when rows are reordered or
  // one of the identically named parts is removed. Only expose IDs as needed.
  const names = new Map<string, Set<string>>();
  for (const item of [...oldItems.values(), ...newItems.values()]) {
    const label = baseName(item);
    if (!names.has(label)) names.set(label, new Set());
    names.get(label)!.add(item.id);
  }
  const namesById = new Map<string, Map<string, string>>();
  for (const [label, identities] of names) {
    const ids = [...identities];
    namesById.set(
      label,
      new Map(
        ids.map((id) => {
          let length = Math.min(8, id.length);
          while (
            length < id.length &&
            ids.some(
              (other) => other !== id && other.startsWith(id.slice(0, length)),
            )
          )
            length++;
          return [
            id,
            ids.length > 1 ? `${label} [${id.slice(0, length)}]` : label,
          ];
        }),
      ),
    );
  }
  const name = (i: Item) => namesById.get(baseName(i))!.get(i.id)!;
  const itemName = (id: string, items: Map<string, Item>) => {
    const item = items.get(id);
    return item ? name(item) : id;
  };
  const mountName = (i: ComponentItem, items: Map<string, Item>) =>
    i.mount
      ? `${itemName(i.mount.hostId, items)} / ${i.mount.mountId}`
      : "free placement";

  valueChange("name", "design", "Concept name", before.name, after.name);
  valueChange(
    "style",
    "presentation",
    "Visual style",
    before.visualStyle ?? "realistic",
    after.visualStyle ?? "realistic",
  );
  if (
    !same(
      [
        sorted(before.advisories?.disabledPacks ?? []),
        before.advisories?.mipiMaxLength ?? 1,
      ],
      [
        sorted(after.advisories?.disabledPacks ?? []),
        after.advisories?.mipiMaxLength ?? 1,
      ],
    )
  )
    add("advisories", "review", "Advisory settings changed.");
  if (
    (before.budget?.durationHours ?? 1) !== (after.budget?.durationHours ?? 1)
  )
    add(
      "budget-window",
      "review",
      `Budget study duration changed from ${before.budget?.durationHours ?? 1} h to ${after.budget?.durationHours ?? 1} h.`,
    );

  for (const [id, item] of newItems) {
    const old = oldItems.get(id);
    const category = item.kind === "note" ? "review" : "design";
    if (!old) {
      add(`item:${id}`, category, `Added ${name(item)}.`, "added");
      continue;
    }
    valueChange(
      `label:${id}`,
      category,
      `${name(item)}: label`,
      old.label,
      item.label,
    );
    if (old.kind !== item.kind)
      add(`kind:${id}`, "design", `${name(item)}: item type changed.`);
    if (old.kind !== "note" && item.kind !== "note") {
      if (
        !same(old.materials ?? {}, item.materials ?? {}) ||
        !same(
          old.kind === "component" ? (old.partMaterials ?? {}) : {},
          item.kind === "component" ? (item.partMaterials ?? {}) : {},
        )
      )
        add(
          `materials:${id}`,
          "presentation",
          `${name(item)}: visual materials changed.`,
        );
      if (!same(old.physical, item.physical))
        add(
          `physical-profile:${id}`,
          "design",
          `${name(item)}: physical profile changed.`,
        );
      if (
        !same([old.asset, old.customModelId], [item.asset, item.customModelId])
      )
        add(
          `hardware:${id}`,
          "design",
          `${name(item)}: hardware changed from ${old.customModelId ?? old.asset} to ${item.customModelId ?? item.asset}.`,
        );
      if (!!old.pose3d !== !!item.pose3d)
        add(
          `pose-state:${id}`,
          "layout",
          `${name(item)}: 3D pose ${item.pose3d ? "saved" : "reset to canvas placement"}.`,
        );
      if (!same(poseFor(old, before), poseFor(item, after)))
        add(`pose:${id}`, "layout", `${name(item)}: 3D pose changed.`);
    }
    if (old.kind === "vehicle" && item.kind === "vehicle")
      valueChange(
        `view:${id}`,
        "layout",
        `${name(item)}: platform view`,
        old.view,
        item.view,
      );
    if (old.kind === "component" && item.kind === "component") {
      if (!same(old.hardware, item.hardware))
        add(
          `hardware-profile:${id}`,
          "design",
          `${name(item)}: power, data or storage profile changed.`,
        );
      const robotPose = robotPoseChange(old, item);
      if (robotPose !== null)
        add(`robot-pose:${id}`, "layout", `${name(item)}: ${robotPose}.`);
      if (!same(mountValue(old), mountValue(item))) {
        const bindingChanged = !same(
          [old.mount?.hostId, old.mount?.mountId],
          [item.mount?.hostId, item.mount?.mountId],
        );
        add(
          `mount:${id}`,
          "design",
          bindingChanged
            ? `${name(item)}: mount changed from ${mountName(old, oldItems)} to ${mountName(item, newItems)}.`
            : `${name(item)}: mount offset changed.`,
        );
      }
      if (!same(old.coverage, item.coverage))
        add(
          `coverage:${id}`,
          "design",
          `${name(item)}: sensor coverage changed.`,
        );
    }
    if (old.kind === "note" && item.kind === "note" && old.text !== item.text)
      add(`note:${id}`, "review", `${name(item)}: note text changed.`);
    if (
      !same(
        [old.x, old.y, old.width, old.height, old.rotation],
        [item.x, item.y, item.width, item.height, item.rotation],
      )
    )
      add(`layout:${id}`, "layout", `${name(item)}: 2D placement changed.`);
    if (old.color !== item.color)
      add(`color:${id}`, "presentation", `${name(item)}: color changed.`);
    if (old.locked !== item.locked)
      add(
        `lock:${id}`,
        "layout",
        `${name(item)}: ${item.locked ? "locked" : "unlocked"}.`,
      );
    if (old.groupId !== item.groupId)
      add(`group:${id}`, "layout", `${name(item)}: group membership changed.`);
  }
  for (const [id, item] of oldItems)
    if (!newItems.has(id))
      add(
        `item:${id}`,
        item.kind === "note" ? "review" : "design",
        `Removed ${name(item)}.`,
        "removed",
      );

  const oldEdges = new Map(before.connections.map((e) => [e.id, e]));
  const newEdges = new Map(after.connections.map((e) => [e.id, e]));
  for (const [id, edge] of newEdges) {
    const old = oldEdges.get(id);
    const label =
      edge.label ||
      `${itemName(edge.source, newItems)} → ${itemName(edge.target, newItems)}`;
    if (!old) {
      add(`edge:${id}`, "design", `Added connection ${label}.`, "added");
      continue;
    }
    if (!same([old.source, old.target], [edge.source, edge.target]))
      add(
        `ends:${id}`,
        "design",
        `${label}: endpoints changed from ${itemName(old.source, oldItems)} → ${itemName(old.target, oldItems)} to ${itemName(edge.source, newItems)} → ${itemName(edge.target, newItems)}.`,
      );
    if (
      !same(
        [old.sourcePort, old.targetPort],
        [edge.sourcePort, edge.targetPort],
      )
    )
      add(
        `ports:${id}`,
        "design",
        `${label}: ports changed from ${old.sourcePort ?? "unspecified"} → ${old.targetPort ?? "unspecified"} to ${edge.sourcePort ?? "unspecified"} → ${edge.targetPort ?? "unspecified"}.`,
      );
    valueChange(
      `medium:${id}`,
      "design",
      `${label}: medium`,
      old.technology,
      edge.technology,
    );
    valueChange(
      `edge-kind:${id}`,
      "design",
      `${label}: connection kind`,
      old.kind,
      edge.kind,
    );
    valueChange(
      `edge-label:${id}`,
      "design",
      `${label}: connection label`,
      old.label,
      edge.label,
    );
    if (!same(old.declaration, edge.declaration))
      add(
        `interface:${id}`,
        "design",
        `${label}: interface declarations changed.`,
      );
    if (old.arrow !== edge.arrow)
      add(
        `arrow:${id}`,
        "design",
        `${label}: arrow ${edge.arrow ? "enabled" : "disabled"}.`,
      );
    if (old.color !== edge.color)
      add(
        `edge-color:${id}`,
        "presentation",
        `${label}: connection color changed.`,
      );
  }
  for (const [id, edge] of oldEdges)
    if (!newEdges.has(id))
      add(
        `edge:${id}`,
        "design",
        `Removed connection ${edge.label || `${itemName(edge.source, oldItems)} → ${itemName(edge.target, oldItems)}`}.`,
        "removed",
      );

  function records<T extends { id: string }>(
    a: T[],
    b: T[],
    prefix: string,
    category: RevisionChange["category"],
    label: (record: T) => string,
    fields: [keyof T, string][],
    setFields: (keyof T)[] = [],
  ) {
    const previous = new Map(a.map((r) => [r.id, r]));
    const current = new Set(b.map((r) => r.id));
    for (const record of b) {
      const old = previous.get(record.id),
        title = `${prefix} ${label(record)}`;
      if (!old) {
        add(`${prefix}:${record.id}`, category, `Added ${title}.`, "added");
        continue;
      }
      const changed = fields
        .filter(([key]) => {
          const normalize = (value: unknown) =>
            setFields.includes(key) && Array.isArray(value)
              ? [...value].sort()
              : value;
          return !same(normalize(old[key]), normalize(record[key]));
        })
        .map(([, title]) => title);
      if (changed.length)
        add(
          `${prefix}:${record.id}`,
          category,
          `${title}: ${changed.join(", ")} changed.`,
        );
    }
    for (const old of a)
      if (!current.has(old.id))
        add(
          `${prefix}:${old.id}`,
          category,
          `Removed ${prefix} ${label(old)}.`,
          "removed",
        );
  }
  const oldReview = before.review ?? emptyReview(),
    newReview = after.review ?? emptyReview();
  const briefLabels = {
    targetUser: "target user",
    problem: "problem",
    outcome: "intended outcome",
    scenario: "operating scenario",
    constraints: "constraints",
    reviewQuestion: "review question",
  };
  for (const key of Object.keys(briefLabels) as (keyof typeof briefLabels)[])
    if (oldReview.brief[key] !== newReview.brief[key])
      add(
        `brief:${key}`,
        "review",
        `Concept brief: ${briefLabels[key]} changed.`,
      );
  records(
    oldReview.requirements,
    newReview.requirements,
    "Requirement",
    "review",
    (r) => `“${r.text || "Untitled"}”`,
    [
      ["text", "text"],
      ["verification", "verification plan"],
      ["itemIds", "linked items"],
      ["connectionIds", "linked connections"],
    ],
    ["itemIds", "connectionIds"],
  );
  records(
    oldReview.assumptions,
    newReview.assumptions,
    "Assumption",
    "review",
    (r) => `“${r.text || "Untitled"}”`,
    [
      ["text", "text"],
      ["status", "evidence status"],
      ["evidence", "evidence"],
      ["evidenceSnapshot", "evidence confirmation"],
      ["copiedFrom", "source evidence provenance"],
      ["itemIds", "linked items"],
      ["connectionIds", "linked connections"],
      ["requirementIds", "linked requirements"],
    ],
    ["itemIds", "connectionIds", "requirementIds"],
  );
  records(
    oldReview.comments ?? [],
    newReview.comments ?? [],
    "Comment",
    "review",
    (comment) => `by ${comment.author} on revision ${comment.revisionId}`,
    [
      ["text", "text"],
      ["author", "author"],
      ["revisionId", "revision"],
      ["resolved", "resolution"],
    ],
  );
  records(
    oldReview.functions ?? [], newReview.functions ?? [], "Function", "review",
    (fn) => `“${fn.name || "Untitled"}”`,
    [
      ["name", "name"], ["input", "input"], ["action", "action"], ["output", "output"],
      ["itemIds", "implementing hardware"], ["connectionIds", "linked connections"],
      ["requirementIds", "linked requirements"],
    ],
    ["itemIds", "connectionIds", "requirementIds"],
  );
  records(
    oldReview.decisions ?? [], newReview.decisions ?? [], "Decision", "review",
    (decision) => `“${decision.question || "Untitled"}”`,
    [
      ["question", "question"], ["owner", "owner"], ["rationale", "rationale"],
      ["nextAction", "next action"], ["selectedAlternativeId", "selected alternative"],
      ["criteria", "criteria"], ["alternatives", "alternatives and evidence"],
      ["itemIds", "linked items"], ["connectionIds", "linked connections"],
      ["requirementIds", "linked requirements"],
    ],
    ["itemIds", "connectionIds", "requirementIds"],
  );
  if (!same(oldReview.report ?? { author: "", recipient: "" }, newReview.report ?? { author: "", recipient: "" }))
    add("report-metadata", "review", "Report author or recipient changed.");
  records(
    before.assemblies ?? [], after.assemblies ?? [], "Assembly", "design",
    (assembly) => `“${assembly.name}”`,
    [["name", "name"], ["itemIds", "member hardware"], ["ports", "boundary interfaces"]],
    ["itemIds"],
  );
  records(before.groups, after.groups, "Group", "layout", (g) => g.name, [
    ["name", "name"],
  ]);
  records(
    before.presentation?.scenes ?? [],
    after.presentation?.scenes ?? [],
    "Scene",
    "presentation",
    (s) => s.name,
    [
      ["name", "name"],
      ["caption", "caption"],
      ["duration", "duration"],
      ["camera", "camera"],
      ["explosion", "explosion"],
      ["grid", "grid"],
      ["orbit", "orbit"],
    ],
  );
  records(
    before.motion?.scenarios ?? [],
    after.motion?.scenarios ?? [],
    "Motion",
    "layout",
    (s) => s.name,
    [
      ["name", "name"],
      ["duration", "duration"],
      ["keyframes", "keyframes"],
    ],
  );
  records(
    before.behavior?.models ?? [],
    after.behavior?.models ?? [],
    "Behavior model",
    "design",
    (model) => model.name,
    [
      ["name", "name"],
      ["description", "assumptions"],
      ["solver", "solver"],
      ["stepSize", "step size"],
      ["stopTime", "stop time"],
      ["blocks", "blocks and layout"],
      ["wires", "signals"],
      ["scenarios", "test scenarios"],
    ],
  );
  // Report changes in the order of surviving rows, independently of insertions.
  const order = (
    a: { id: string }[],
    b: { id: string }[],
    id: string,
    category: RevisionChange["category"],
    label: string,
  ) => {
    const oldIds = new Set(a.map((r) => r.id)),
      newIds = new Set(b.map((r) => r.id));
    if (
      !same(
        a.filter((r) => newIds.has(r.id)).map((r) => r.id),
        b.filter((r) => oldIds.has(r.id)).map((r) => r.id),
      )
    )
      add(id, category, `${label} order changed.`);
  };
  order(before.items, after.items, "item-order", "layout", "Canvas stacking");
  order(
    oldReview.requirements,
    newReview.requirements,
    "requirement-order",
    "review",
    "Requirement",
  );
  order(
    oldReview.assumptions,
    newReview.assumptions,
    "assumption-order",
    "review",
    "Assumption",
  );
  order(
    before.presentation?.scenes ?? [],
    after.presentation?.scenes ?? [],
    "scene-order",
    "presentation",
    "Presentation scene",
  );
  return changes;
}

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
    const pose = robotPoseChange(old, item);
    if (pose !== null) poseChanges.push({ name: label(item), summary: pose });
    if (!same(mountValue(old), mountValue(item))) mountChanges++;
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
    changes: describeChanges(before, after),
  };
}
