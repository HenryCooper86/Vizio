import { describe, expect, it, vi } from "vitest";
import { applyCommand, type Command } from "../editor/commands";
import { createProject, makeComponent, makeNote } from "../model/projects";
import type { ComponentItem, Connection, Project } from "../model/types";
import { forgetModel, registerModel } from "../assets/modelStore";
import { recomputeBindings } from "../assets/interactions";
import type { Editor } from "../editor/useEditor";
import {
  captureSelection,
  defaultAssemblyName,
  insertAssemblyInto,
  missingModelIds,
  planInsertion,
  reservedIds,
} from "./recipe";

function baseProject(): Project {
  return createProject("Assembly source");
}

function withItems(project: Project, ...items: Project["items"]): Project {
  return { ...project, items: [...project.items, ...items] };
}

function componentOf(items: Project["items"], id: string): ComponentItem {
  const item = items.find((i) => i.id === id);
  if (!item || item.kind !== "component")
    throw Error(`expected component ${id}`);
  return item;
}

function edge(source: string, target: string): Connection {
  return {
    id: `edge-${source}-${target}`,
    source,
    target,
    kind: "data",
    label: "link",
    arrow: false,
    color: "#4B5563",
  };
}

function mounted(
  project: Project,
  id: string,
  hostId: string,
  mountId: string,
): Project {
  const next = applyCommand(project, { type: "mount", id, hostId, mountId });
  if (next === project)
    throw Error(`mount failed: ${id} on ${hostId}/${mountId}`);
  return next;
}

function editorFor(project: Project, isGesturing = false) {
  const dispatch = vi.fn(
    (command: Command) => applyCommand(project, command) as Project,
  );
  const setSelection = vi.fn();
  const editor = {
    project,
    selectedIds: [],
    isGesturing,
    dispatch,
    setSelection,
  } as unknown as Editor;
  return { editor, dispatch, setSelection };
}

describe("captureSelection", () => {
  it("takes mounted descendants of a selected host, keeping internal bindings", () => {
    const humanoid = makeComponent("humanoid", { x: 100, y: 100 });
    let p = withItems(baseProject(), humanoid);
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    const arm = makeComponent("jointactuator", { x: 300, y: 300 });
    p = withItems(p, lidar, arm);
    p = mounted(p, lidar.id, humanoid.id, "head");
    p = mounted(p, arm.id, humanoid.id, "shoulder");
    const encoder = makeComponent("rotaryencoder", { x: 0, y: 0 });
    p = withItems(p, encoder);
    p = mounted(p, encoder.id, arm.id, "shaft");

    const result = captureSelection(p, [humanoid.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id).sort()).toEqual(
      [humanoid.id, lidar.id, arm.id, encoder.id].sort(),
    );
    expect(componentOf(result.draft.items, lidar.id).mount).toEqual({
      hostId: humanoid.id,
      mountId: "head",
    });
    expect(componentOf(result.draft.items, encoder.id).mount).toEqual({
      hostId: arm.id,
      mountId: "shaft",
    });
  });

  it("detaches items mounted outside the selection at their resolved placement and never includes a vehicle", () => {
    let p = baseProject();
    const roofLidar = makeComponent("lidar", { x: 500, y: 100 });
    const dashCam = makeComponent("camera", { x: 500, y: 300 });
    p = withItems(p, roofLidar, dashCam);
    p = mounted(p, roofLidar.id, p.vehicle!.id, "roof");
    p = mounted(p, dashCam.id, p.vehicle!.id, "windshield");

    const result = captureSelection(p, [roofLidar.id, dashCam.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id).sort()).toEqual(
      [roofLidar.id, dashCam.id].sort(),
    );
    // Detached in place: no binding, coordinates frozen at the resolved cache.
    const resolved = recomputeBindings(p);
    for (const item of result.draft.items) {
      const captured = componentOf(result.draft.items, item.id);
      expect(captured.mount).toBeUndefined();
      const bound = componentOf(resolved.items, item.id);
      expect(captured.x).toBe(bound.x);
      expect(captured.y).toBe(bound.y);
      expect(captured.rotation).toBe(bound.rotation);
    }
  });

  it("detaches a selected child from an unselected component host without pulling the host in", () => {
    const host = makeComponent("robotdog", { x: 50, y: 50 });
    let p = withItems(baseProject(), host);
    const sensor = makeComponent("lidar", { x: 0, y: 0 });
    p = withItems(p, sensor);
    p = mounted(p, sensor.id, host.id, "front");

    const result = captureSelection(p, [sensor.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id)).toEqual([sensor.id]);
    expect(componentOf(result.draft.items, sensor.id).mount).toBeUndefined();
  });

  it("explains the selection requirements when nothing usable is selected", () => {
    const p = baseProject();
    const empty = captureSelection(p, []);
    expect(empty.ok).toBe(false);
    if (empty.ok) return;
    expect(empty.failure.reason).toBe("empty");
    expect(empty.failure.message).toMatch(
      /Select one or more components or notes/,
    );
    expect(empty.failure.message).toMatch(/Vehicle platforms/i);

    const vehicleOnly = captureSelection(p, [p.vehicle!.id]);
    expect(vehicleOnly.ok).toBe(false);
  });

  it("keeps only internal wiring and referenced flat groups", () => {
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    const ecu = makeComponent("ecu", { x: 200, y: 0 });
    const outside = makeComponent("motor", { x: 900, y: 900 });
    const note = makeNote({ x: 0, y: 400 });
    let p = withItems(baseProject(), lidar, ecu, outside, note);
    p = {
      ...p,
      groups: [
        { id: "g-pod", name: "Pod" },
        { id: "g-other", name: "Unrelated" },
      ],
      items: p.items.map((i) =>
        i.id === lidar.id || i.id === ecu.id ? { ...i, groupId: "g-pod" } : i,
      ),
      connections: [edge(lidar.id, ecu.id), edge(lidar.id, outside.id)],
    };

    const result = captureSelection(p, [lidar.id, ecu.id, note.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.connections).toEqual([edge(lidar.id, ecu.id)]);
    expect(result.draft.groups).toEqual([{ id: "g-pod", name: "Pod" }]);
    expect(result.draft.items.find((i) => i.id === lidar.id)!.groupId).toBe(
      "g-pod",
    );
    expect(result.draft.items.find((i) => i.id === note.id)!.kind).toBe("note");
    expect(defaultAssemblyName(result.draft)).toBe("2-part assembly");
  });

  it("preserves articulation, hardware and physical profiles, and lock state", () => {
    const robot = {
      ...makeComponent("humanoid", { x: 10, y: 10 }),
      locked: true,
      hardware: { powerW: 45, source: "vendor sheet" },
      physical: { body: "dynamic" as const, massKg: 12.5 },
      articulation: {
        version: 1 as const,
        values: { shoulder: 20 } as Record<string, number>,
      },
    };
    const p = withItems(baseProject(), robot);
    const result = captureSelection(p, [robot.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const captured = componentOf(result.draft.items, robot.id);
    expect(captured.locked).toBe(true);
    expect(captured.hardware).toEqual({ powerW: 45, source: "vendor sheet" });
    expect(captured.physical).toEqual({ body: "dynamic", massKg: 12.5 });
    expect(captured.articulation).toEqual(robot.articulation);
  });

  it("tracks uploaded models the selection references", () => {
    const meta = {
      id: "pod-1",
      name: "Pod",
      kind: "component" as const,
      createdAt: "2026-10-01T00:00:00.000Z",
      sizeBytes: 4096,
    };
    const custom = makeComponent("custom", { x: 0, y: 0 }, "pod-1");
    const p = withItems(baseProject(), custom);
    const result = captureSelection(p, [custom.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.modelIds).toEqual(["pod-1"]);
    registerModel(meta);
    expect(missingModelIds({ items: result.draft.items })).toEqual([]);
    forgetModel("pod-1");
    expect(missingModelIds({ items: result.draft.items })).toEqual(["pod-1"]);
  });

  it("is safe for IDs that collide with Object prototype members", () => {
    const tricky = makeComponent("lidar", { x: 0, y: 0 });
    const host = makeComponent("humanoid", { x: 0, y: 0 });
    let p = withItems(baseProject(), tricky, host);
    p = {
      ...p,
      items: p.items.map((i) =>
        i === tricky ? { ...i, id: "toString" } : { ...i, id: "__proto__" },
      ),
    };
    p = mounted(p, "toString", "__proto__", "head");
    const result = captureSelection(p, ["__proto__"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id).sort()).toEqual([
      "__proto__",
      "toString",
    ]);
    const plan = planInsertion({ ...result.draft }, baseProject());
    expect(plan.items.map((i) => i.id)).not.toContain("toString");
  });
});

describe("planInsertion", () => {
  function podRecipe() {
    const host = makeComponent("humanoid", { x: 100, y: 100 });
    let p = withItems(baseProject(), host);
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    p = withItems(p, lidar);
    p = mounted(p, lidar.id, host.id, "head");
    const capture = captureSelection(p, [host.id]);
    if (!capture.ok) throw Error("capture failed");
    return capture.draft;
  }

  it("remaps every identity and translates 2D and 3D placement as one piece", () => {
    const draft = podRecipe();
    const recipe = {
      ...draft,
      items: draft.items.map((i) =>
        i.id === draft.items[0].id
          ? {
              ...i,
              pose3d: { x: 1, y: 0, z: 2, rx: 0, ry: 0, rz: 0, scale: 1 },
            }
          : i,
      ),
    };
    const snapshot = structuredClone(recipe);
    const target = createProject("Destination");

    const plan = planInsertion(recipe, target);
    const originalIds = new Set(recipe.items.map((i) => i.id));
    const planIds = new Set(plan.items.map((i) => i.id));
    expect(planIds.size).toBe(recipe.items.length);
    for (const id of originalIds) expect(planIds.has(id)).toBe(false);
    for (const id of reservedIds(target)) expect(planIds.has(id)).toBe(false);

    // Internal references follow the fresh identities.
    const hostCopy = plan.items[0];
    const childCopy = plan.items.find(
      (i): i is ComponentItem => i.kind === "component" && !!i.mount,
    );
    if (!childCopy) throw Error("expected a mounted child in the plan");
    expect(childCopy.mount!.hostId).toBe(hostCopy.id);
    expect(childCopy.mount!.mountId).toBe("head");
    for (const connection of plan.connections) {
      expect(planIds.has(connection.source)).toBe(true);
      expect(planIds.has(connection.target)).toBe(true);
      expect(recipe.connections.map((e) => e.id)).not.toContain(connection.id);
    }

    // The whole recipe shifts by one shared delta; 3D follows at 100 px/m.
    const dx = plan.items[0].x - recipe.items[0].x;
    const dy = plan.items[0].y - recipe.items[0].y;
    expect(dx).toBeGreaterThan(0);
    plan.items.forEach((item, index) => {
      expect(item.x - recipe.items[index].x).toBe(dx);
      expect(item.y - recipe.items[index].y).toBe(dy);
    });
    const hostPose = plan.items[0].pose3d;
    if (!hostPose) throw Error("expected translated pose");
    expect(hostPose.x).toBeCloseTo(recipe.items[0].pose3d!.x + dx / 100);
    expect(hostPose.z).toBeCloseTo(recipe.items[0].pose3d!.z + dy / 100);

    // The source recipe is never mutated.
    expect(recipe).toEqual(snapshot);
  });

  it("produces independent copies that cascade to the right of existing content", () => {
    const draft = podRecipe();
    const target = createProject("Destination");
    const first = planInsertion(draft, target);
    // The real command merges the copy atomically, so a second plan sees it.
    const afterFirst = applyCommand(target, {
      type: "insertAssembly",
      items: first.items,
      connections: first.connections,
      groups: first.groups,
    });
    expect(afterFirst.items.length).toBe(
      target.items.length + draft.items.length,
    );

    const second = planInsertion(draft, afterFirst);
    const firstIds = new Set(first.items.map((i) => i.id));
    expect(second.items.some((i) => firstIds.has(i.id))).toBe(false);
    const dx1 = first.items[0].x - draft.items[0].x;
    const dx2 = second.items[0].x - draft.items[0].x;
    expect(dx2).toBeGreaterThan(dx1);
  });
});

describe("insertAssemblyInto", () => {
  function simpleRecipe() {
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    const p = withItems(baseProject(), lidar);
    const capture = captureSelection(p, [lidar.id]);
    if (!capture.ok) throw Error("capture failed");
    return {
      id: "r1",
      name: "Pod",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      ...capture.draft,
    };
  }

  it("inserts one atomic command and selects the fresh copy", () => {
    const { editor, dispatch, setSelection } = editorFor(
      createProject("Target"),
    );
    const recipe = simpleRecipe();
    const outcome = insertAssemblyInto(editor, recipe);
    expect(outcome.ok).toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const command = dispatch.mock.calls[0][0];
    if (command.type !== "insertAssembly")
      throw Error("expected insertAssembly");
    expect(command.items).toHaveLength(1);
    expect(command.items[0].id).not.toBe(recipe.items[0].id);
    expect(setSelection).toHaveBeenCalledWith(command.items[0].id);
  });

  it("refuses while a gesture owns the editor", () => {
    const { editor, dispatch } = editorFor(createProject("Target"), true);
    const outcome = insertAssemblyInto(editor, simpleRecipe());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/in progress/i);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("reports failure and selects nothing when the command adds nothing", () => {
    const project = createProject("Target");
    const dispatch = vi.fn(() => project);
    const setSelection = vi.fn();
    const editor = {
      project,
      selectedIds: [],
      isGesturing: false,
      dispatch,
      setSelection,
    } as unknown as Editor;
    const outcome = insertAssemblyInto(editor, simpleRecipe());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/limit/i);
    expect(setSelection).not.toHaveBeenCalled();
  });

  it("refuses to insert when a referenced uploaded model is gone", () => {
    forgetModel("pod-9");
    const custom = makeComponent("custom", { x: 0, y: 0 }, "pod-9");
    const p = withItems(baseProject(), custom);
    const capture = captureSelection(p, [custom.id]);
    if (!capture.ok) throw Error("capture failed");
    const recipe = {
      id: "r2",
      name: "Custom pod",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      ...capture.draft,
    };
    const { editor, dispatch } = editorFor(createProject("Target"));
    const outcome = insertAssemblyInto(editor, recipe);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/no longer on this device/);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("reserves motion and presentation IDs against collisions", () => {
    const p = baseProject();
    p.motion = {
      scenarios: [
        {
          id: "s1",
          name: "Drive",
          duration: 2,
          keyframes: [{ id: "k1", time: 0, poses: {}, joints: {} }],
        },
      ],
    };
    p.presentation = { scenes: [] };
    const taken = reservedIds(p);
    expect(taken.has("s1")).toBe(true);
    expect(taken.has("k1")).toBe(true);
    expect(taken.has(p.vehicle!.id)).toBe(true);
  });
});

it("constrains one insertion delta to every spatial root instead of distorting an assembly at a boundary", () => {
  const destination = baseProject();
  destination.vehicle = null;
  const a = makeComponent("camera", { x: 0, y: 0 }),
    b = makeComponent("camera", { x: 200, y: 0 });
  a.pose3d = { x: 9999.5, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  b.pose3d = { ...a.pose3d, x: 9998.5 };
  const plan = planInsertion(
    { items: [a, b], connections: [], groups: [] },
    destination,
  );
  expect(plan.items.map((item) => item.pose3d!.x)).toEqual([10000, 9999]);
  expect(plan.items.map((item, index) => item.x - [a, b][index].x)).toEqual([
    50, 50,
  ]);
  expect(a.pose3d.x).toBe(9999.5);
});

function reviewSourceProject() {
  const lidar = makeComponent("lidar", { x: 0, y: 0 });
  const ecu = makeComponent("ecu", { x: 200, y: 0 });
  const motor = makeComponent("motor", { x: 900, y: 0 });
  const note = makeNote({ x: 0, y: 400 });
  const project = withItems(baseProject(), lidar, ecu, motor, note);
  const wired: Connection = {
    ...edge(lidar.id, ecu.id),
    kind: "data",
    sourcePort: "video",
  };
  const powered: Connection = {
    ...edge(motor.id, lidar.id),
    kind: "power",
    targetPort: "power-in",
  };
  const unlabeled: Connection = edge(lidar.id, motor.id);
  const again: Connection = { ...wired, id: "edge-again" };
  project.connections = [wired, powered, unlabeled, again];
  project.review = {
    brief: {
      targetUser: "City fleet operator",
      problem: "Roof sensors fail in rain",
      outcome: "Reliable perception",
      scenario: "Rainy commute",
      constraints: "Cost cap",
      reviewQuestion: "Is the pod credible?",
    },
    requirements: [
      {
        id: "req-pod",
        text: "The pod streams sensor data",
        verification: "Bench replay",
        itemIds: [lidar.id],
        connectionIds: [],
      },
      {
        id: "req-motor",
        text: "Drive motors survive splashes",
        verification: "IP rating datasheet",
        itemIds: [motor.id],
        connectionIds: [],
      },
      {
        id: "req-floating",
        text: "Whole-project claim nobody allocated",
        verification: "None",
        itemIds: [],
        connectionIds: [],
      },
    ],
    assumptions: [
      {
        id: "asm-verified",
        text: "Lidar tolerates 95% humidity",
        status: "verified",
        evidence: "Chamber run 2026-04, report HC-77",
        evidenceSnapshot: "a".repeat(64),
        requirementIds: ["req-pod", "req-motor"],
        itemIds: [lidar.id],
        connectionIds: [],
      },
      {
        id: "asm-motor",
        text: "Motor mounts hold torque",
        status: "documented",
        evidence: "Vendor drawing",
        requirementIds: ["req-motor"],
        itemIds: [motor.id],
        connectionIds: [],
      },
      {
        id: "asm-claimed",
        text: "Pod survives car wash",
        status: "verified",
        evidence: "  ",
        requirementIds: [],
        itemIds: [note.id],
        connectionIds: [],
      },
    ],
    functions: [
      {
        id: "fn-stream",
        name: "Stream perception",
        input: "Raw frames",
        action: "Package frames",
        output: "Sensor stream",
        requirementIds: ["req-pod"],
        itemIds: [lidar.id],
        connectionIds: [],
      },
      {
        id: "fn-ecu",
        name: "Drive control",
        input: "Commands",
        action: "Drive motors",
        output: "Motion",
        requirementIds: ["req-motor"],
        itemIds: [ecu.id],
        connectionIds: [],
      },
      {
        id: "fn-note",
        name: "Note-only function",
        input: "Ideas",
        action: "Describe",
        output: "Text",
        requirementIds: [],
        itemIds: [note.id],
        connectionIds: [],
      },
    ],
    decisions: [
      {
        id: "dec-link",
        question: "Which data link for the pod?",
        owner: "EE lead",
        rationale: "Bandwidth and cost",
        nextAction: "Order samples",
        requirementIds: ["req-pod"],
        itemIds: [lidar.id],
        connectionIds: [],
        criteria: [
          { id: "crit-cost", label: "Cost" },
          { id: "crit-bandwidth", label: "Bandwidth" },
        ],
        alternatives: [
          {
            id: "alt-eth",
            label: "Ethernet",
            description: "Multi-lane",
            evidence: "Existing harness",
            values: { "crit-cost": "Higher", "crit-bandwidth": "High" },
          },
          {
            id: "alt-can",
            label: "CAN",
            description: "Single pair",
            evidence: "Vehicle legacy",
            values: { "crit-cost": "Lower" },
          },
        ],
        selectedAlternativeId: "alt-eth",
      },
      {
        id: "dec-motor",
        question: "Motor supplier?",
        owner: "Mech lead",
        rationale: "Lead time",
        nextAction: "Call vendors",
        requirementIds: ["req-motor"],
        itemIds: [motor.id],
        connectionIds: [],
        criteria: [{ id: "crit-m-cost", label: "Cost" }],
        alternatives: [],
      },
    ],
    comments: [
      {
        id: "comment-1",
        text: "Check the harness",
        author: "Reviewer",
        createdAt: "2026-10-02T00:00:00.000Z",
        revisionId: "rev-1",
        resolved: false,
      },
    ],
    report: { author: "Author", recipient: "Sponsor" },
  };
  return { project, lidar, ecu, motor, note };
}

describe("boundary ports and scoped review capture", () => {
  it("offers actual crossing-wiring endpoints once each and never invents ports", () => {
    const { project, lidar } = reviewSourceProject();
    const result = captureSelection(project, [lidar.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.candidates.map((c) => c.port.portId).sort()).toEqual([
      "power-in",
      "video",
    ]);
    for (const candidate of result.candidates) {
      expect(candidate.port.itemId).toBe(lidar.id);
      expect(candidate.kind).toMatch(/power|data/);
      expect(candidate.externalLabel.length).toBeGreaterThan(0);
    }
    // Every candidate is a real catalog endpoint of the member component.
    expect(result.candidates.map((c) => c.port.label).sort()).toEqual([
      "Power in",
      "Sensor data",
    ]);
    // Default draft exposes exactly the candidates.
    expect(result.draft.ports?.map((p) => p.portId).sort()).toEqual([
      "power-in",
      "video",
    ]);
  });

  it("captures only review allocated to the selection, with closure and trimmed external links", () => {
    const { project, lidar, note } = reviewSourceProject();
    const result = captureSelection(project, [lidar.id, note.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const review = result.draft.review;
    if (!review) throw Error("expected carried review");
    expect(review.requirements.map((r) => r.id)).toEqual([
      "req-pod",
      // Carried by closure only: the verified assumption depends on it.
      "req-motor",
    ]);
    expect(review.requirements[1].itemIds).toEqual([]); // motor link trimmed
    expect(review.assumptions.map((a) => a.id)).toEqual([
      "asm-verified",
      "asm-claimed",
    ]);
    expect(review.functions?.map((f) => f.id)).toEqual([
      "fn-stream",
      "fn-note",
    ]);
    // Functions allocate hardware: the note link never travels.
    expect(review.functions?.[1].itemIds).toEqual([]);
    expect(review.decisions?.map((d) => d.id)).toEqual(["dec-link"]);
    const notice = result.reviewNotice;
    if (!notice) throw Error("expected a capture notice");
    expect(notice.requirements).toBe(2);
    expect(notice.assumptions).toBe(2);
    expect(notice.functions).toBe(2);
    expect(notice.decisions).toBe(1);
    expect(notice.trimmedLinks).toBeGreaterThan(0);
    expect(notice.downgraded).toBe(2);
  });

  it("never carries a copy's verification: snapshots dropped, status downgraded, source recorded", () => {
    const { project, lidar, note } = reviewSourceProject();
    const result = captureSelection(project, [lidar.id, note.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const review = result.draft.review;
    if (!review) throw Error("expected carried review");
    const [withEvidence, withoutEvidence] = review.assumptions;
    expect(withEvidence.evidenceSnapshot).toBeUndefined();
    expect(withEvidence.status).toBe("documented"); // evidence text survives
    expect(withEvidence.evidence).toBe("Chamber run 2026-04, report HC-77");
    expect(withEvidence.copiedFrom).toEqual({
      projectId: project.id,
      recordId: "asm-verified",
      status: "verified",
    });
    expect(withoutEvidence.status).toBe("assumed"); // nothing to document
    expect(withoutEvidence.copiedFrom?.status).toBe("verified");
    expect(review.decisions?.[0].selectedAlternativeId).toBe("alt-eth");
  });
});

describe("planInsertion with boundaries and review", () => {
  it("creates one instance with remapped members and ports, and fresh IDs for every record", () => {
    const { project, lidar } = reviewSourceProject();
    const capture = captureSelection(project, [lidar.id]);
    if (!capture.ok) throw Error("capture failed");
    const target = createProject("Destination");
    const plan = planInsertion(
      { name: "Roof pod", ...capture.draft },
      target,
    );
    expect(plan.assembly.name).toBe("Roof pod");
    expect(plan.assembly.itemIds).toEqual(plan.items.map((i) => i.id));
    expect(plan.assembly.ports).toHaveLength(2);
    const memberIds = new Set(plan.items.map((i) => i.id));
    const recipePortIds = new Set(
      (capture.draft.ports ?? []).map((port) => port.id),
    );
    for (const port of plan.assembly.ports) {
      expect(memberIds.has(port.itemId)).toBe(true);
      expect(["power-in", "video"]).toContain(port.portId);
      expect(port.id.length).toBeGreaterThan(0);
      expect(recipePortIds.has(port.id)).toBe(false);
    }

    const review = plan.review;
    if (!review) throw Error("expected remapped review");
    const [oldIds, newIds] = [capture.draft.review!, review].map((document) =>
      new Set([
        ...document.requirements,
        ...document.assumptions,
        ...(document.functions ?? []),
        ...(document.decisions ?? []).flatMap((decision) => [
          decision, ...decision.criteria, ...decision.alternatives,
        ]),
      ].map((record) => record.id)),
    );
    for (const id of newIds) expect(oldIds.has(id)).toBe(false);
    const assumption = review.assumptions[0];
    expect(assumption.itemIds).toEqual([plan.items[0].id]);
    expect(assumption.requirementIds).toEqual(review.requirements.map((r) => r.id));
    expect(assumption.copiedFrom).toEqual({
      projectId: project.id,
      recordId: "asm-verified",
      status: "verified",
    });
    const decision = review.decisions![0];
    const criterionIds = decision.criteria.map((c) => c.id);
    const eth = decision.alternatives[0];
    expect(Object.keys(eth.values).sort()).toEqual(criterionIds.sort());
    expect(decision.selectedAlternativeId).toBe(eth.id);
  });

  it("reserves decision, criteria, alternative, instance and port IDs against collisions", () => {
    const { project, lidar } = reviewSourceProject();
    const capture = captureSelection(project, [lidar.id]);
    if (!capture.ok) throw Error("capture failed");
    const target = createProject("Destination");
    const plan = planInsertion({ name: "Pod", ...capture.draft }, target);
    const first = applyCommand(target, {
      type: "insertAssembly",
      items: plan.items,
      connections: plan.connections,
      groups: plan.groups,
      assemblies: [plan.assembly],
      review: plan.review,
    });
    if (first === target) throw Error("first insert failed");
    const taken = reservedIds(first);
    const instance = first.assemblies![0];
    expect(taken.has(instance.id)).toBe(true);
    expect(taken.has(instance.ports[0].id)).toBe(true);
    const decision = first.review!.decisions![0];
    expect(taken.has(decision.id)).toBe(true);
    expect(taken.has(decision.criteria[0].id)).toBe(true);
    expect(taken.has(decision.alternatives[0].id)).toBe(true);
    expect(taken.has(first.review!.functions![0].id)).toBe(true);
  });

  it("keeps legacy recipes inserting as one boundary instance without review", () => {
    const { editor, dispatch } = editorFor(createProject("Target"));
    const recipe = {
      id: "r-legacy",
      name: "Legacy pod",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      items: [makeComponent("lidar", { x: 0, y: 0 })],
      connections: [],
      groups: [],
      modelIds: [],
    };
    const outcome = insertAssemblyInto(editor, recipe);
    expect(outcome.ok).toBe(true);
    const command = dispatch.mock.calls[0][0];
    if (command.type !== "insertAssembly") throw Error("expected insert");
    expect(command.assemblies).toHaveLength(1);
    expect(command.assemblies![0].ports).toEqual([]);
    expect(command.review).toBeUndefined();
    expect(command.assemblies![0].name).toBe("Legacy pod");
  });
});

describe("atomic insertion of the whole payload", () => {
  it("merges boundary and review into a concept without touching its brief, comments or report", () => {
    const { project, lidar } = reviewSourceProject();
    const capture = captureSelection(project, [lidar.id]);
    if (!capture.ok) throw Error("capture failed");
    const target = createProject("Target");
    target.review = {
      brief: {
        targetUser: "Target user",
        problem: "Target problem",
        outcome: "Target outcome",
        scenario: "Target scenario",
        constraints: "Target constraints",
        reviewQuestion: "Target question",
      },
      requirements: [
        {
          id: "req-target",
          text: "Target-only requirement",
          verification: "Target check",
          itemIds: [],
          connectionIds: [],
        },
      ],
      assumptions: [],
      comments: [
        {
          id: "comment-target",
          text: "Keep me",
          author: "Target reviewer",
          createdAt: "2026-10-03T00:00:00.000Z",
          revisionId: "rev-target",
          resolved: true,
        },
      ],
      report: { author: "Target author", recipient: "Target recipient" },
    };
    const { editor, dispatch } = editorFor(target);
    const outcome = insertAssemblyInto(editor, {
      id: "r-full",
      name: "Roof pod",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      ...capture.draft,
    });
    expect(outcome.ok).toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const command = dispatch.mock.calls[0][0];
    if (command.type !== "insertAssembly") throw Error("expected insert");
    const merged = applyCommand(target, command);
    if (merged === target) throw Error("insert rejected");
    expect(merged.assemblies).toHaveLength(1);
    expect(merged.assemblies![0].itemIds).toEqual(
      command.items.map((item) => item.id),
    );
    expect(merged.review?.brief).toEqual(target.review!.brief);
    expect(merged.review?.comments).toEqual(target.review!.comments);
    expect(merged.review?.report).toEqual(target.review!.report);
    expect(merged.review?.requirements.map((r) => r.id)).toContain(
      "req-target",
    );
    expect(merged.review?.requirements.length).toBe(
      target.review!.requirements.length + capture.draft.review!.requirements.length,
    );
    const carried = merged.review!.assumptions[0];
    expect(carried.status).not.toBe("verified");
    expect(carried.evidenceSnapshot).toBeUndefined();
    expect(command.items[0].id).not.toBe(lidar.id);
  });

  it("rejects a review-capacity overflow without inserting anything", () => {
    const { project, lidar } = reviewSourceProject();
    const capture = captureSelection(project, [lidar.id]);
    if (!capture.ok) throw Error("capture failed");
    const target = createProject("Full target");
    target.review = {
      brief: {
        targetUser: "u",
        problem: "p",
        outcome: "o",
        scenario: "s",
        constraints: "c",
        reviewQuestion: "q",
      },
      requirements: Array.from({ length: 100 }, (_, n) => ({
        id: `req-target-${n}`,
        text: `Requirement ${n}`,
        verification: "Check",
        itemIds: [],
        connectionIds: [],
      })),
      assumptions: [],
    };
    const { editor, dispatch } = editorFor(target);
    const outcome = insertAssemblyInto(editor, {
      id: "r-overflow",
      name: "Roof pod",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      ...capture.draft,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/limit/i);
    const command = dispatch.mock.calls[0][0];
    const merged = applyCommand(target, command);
    expect(merged).toBe(target); // nothing changed: no items, no boundary, no records
  });
});
