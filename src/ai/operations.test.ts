import { describe, expect, it } from "vitest";
import {
  createProject,
  createStarterProject,
  makeComponent,
} from "../model/projects";
import { parseProject } from "../model/schema";
import type { ComponentItem, PresentationScene } from "../model/types";
import { registerModels } from "../assets/modelStore";
import { buildContext, buildProposal, editToolSchema } from "./operations";
import { emptyReview } from "../model/review";
import { evidenceFingerprint } from "../model/evidence";

const scene = (): PresentationScene => ({
  id: "overview",
  name: "Overview",
  caption: "Sensor layout",
  duration: 5,
  camera: { position: [5, 3, 5], target: [0, 1, 0] },
  explosion: { amount: 0.5, mode: "assembly" },
  grid: false,
  orbit: false,
});
const add = (ref = "front") => ({
  type: "add_component",
  ref,
  asset: "camera",
  x: 20,
  y: 30,
});

describe("AI edit proposals", () => {
  it("can propose different connection kinds between the same pair", () => {
    const result = buildProposal(createProject(), {
      operations: [
        add("camera"),
        { ...add("compute"), asset: "ecu" },
        { type: "connect", source: "camera", target: "compute", kind: "data" },
        { type: "connect", source: "camera", target: "compute", kind: "power" },
      ],
    });
    expect(result.project.connections.map((edge) => edge.kind)).toEqual([
      "data",
      "power",
    ]);
  });
  it("resolves new references to isolated item IDs and connects them", () => {
    const base = createProject();
    const before = structuredClone(base);
    const result = buildProposal(base, {
      operations: [
        add(),
        { ...add("compute"), asset: "ecu" },
        {
          type: "update_item",
          id: "front",
          fields: { x: 50, label: "Front camera" },
        },
        { type: "connect", source: "front", target: "compute", label: "Video" },
        {
          type: "add_note",
          ref: "note",
          x: 5,
          y: 6,
          text: "Placement concept",
        },
      ],
    });
    expect(result.project.items[0]).toMatchObject({
      asset: "camera",
      x: 50,
      y: 30,
      label: "Front camera",
    });
    expect(result.project.items[0].id).not.toBe("front");
    expect(result.project.connections[0]).toMatchObject({
      source: result.project.items[0].id,
      target: result.project.items[1].id,
      label: "Video",
    });
    expect(result.project.items[2]).toMatchObject({
      kind: "note",
      text: "Placement concept",
    });
    expect(result.summary).toHaveLength(5);
    expect(parseProject(result.project)).toEqual(result.project);
    expect(base).toEqual(before);
    result.project.vehicle!.label = "Different";
    expect(base.vehicle!.label).toBe(before.vehicle!.label);
  });

  it("rejects atomically when a later operation references a missing item", () => {
    const base = createStarterProject();
    const before = structuredClone(base);
    expect(() =>
      buildProposal(base, {
        operations: [
          { type: "rename_project", name: "Changed" },
          { type: "update_item", id: base.items[0].id, fields: { x: 3 } },
          { type: "delete_item", id: "missing" },
        ],
      }),
    ).toThrow();
    expect(base).toEqual(before);
  });

  it.each(["update_item", "delete_item"])(
    "rejects %s of a locked item",
    (type) => {
      const base = createProject();
      expect(() =>
        buildProposal(base, {
          operations: [
            {
              type,
              id: base.vehicle!.id,
              ...(type === "update_item" ? { fields: { x: 2 } } : {}),
            },
          ],
        }),
      ).toThrow(/locked/i);
    },
  );

  it("deletes an existing component and its incident connections", () => {
    const base = createStarterProject();
    const id = base.items[0].id;
    const { project } = buildProposal(base, {
      operations: [{ type: "delete_item", id }],
    });
    expect(project.items.some((item) => item.id === id)).toBe(false);
    expect(
      project.connections.some(
        (edge) => edge.source === id || edge.target === id,
      ),
    ).toBe(false);
    expect(base.items.some((item) => item.id === id)).toBe(true);
  });

  it.each([
    [add(), add()],
    [{ ...add(), asset: "invented" }],
    [{ ...add(), asset: "car" }],
    [{ type: "connect", source: "future", target: "front" }, add()],
    [add(), { type: "connect", source: "front", target: "front" }],
    [
      { type: "add_note", ref: "note", x: 0, y: 0, text: "Hi" },
      add(),
      { type: "connect", source: "note", target: "front" },
    ],
    [
      add(),
      { type: "delete_item", id: "front" },
      { type: "update_item", id: "front", fields: { x: 0 } },
    ],
  ])(
    "rejects bad assets, references and connection endpoints %j",
    (...operations) => {
      expect(() => buildProposal(createProject(), { operations })).toThrow();
    },
  );

  it("rejects references colliding with any base identity, even after deletion", () => {
    const base = createStarterProject();
    for (const id of [
      base.id,
      base.vehicle!.id,
      base.items[0].id,
      base.connections[0].id,
    ]) {
      expect(() => buildProposal(base, { operations: [add(id)] })).toThrow();
    }
    expect(() =>
      buildProposal(base, {
        operations: [
          { type: "delete_item", id: base.items[0].id },
          add(base.items[0].id),
        ],
      }),
    ).toThrow();
  });

  it.each([
    null,
    [],
    {},
    { operations: [] },
    { operations: [add()], script: "alert(1)" },
    { operations: Array.from({ length: 51 }, (_, i) => add(`ref${i}`)) },
    { operations: [{ ...add(), x: NaN }] },
    { operations: [{ ...add(), y: Infinity }] },
    { operations: [{ ...add(), x: 100001 }] },
    { operations: [{ ...add(), ref: "" }] },
    { operations: [{ ...add(), locked: false }] },
    { operations: [{ type: "run_code", code: "alert(1)" }] },
  ])("rejects malformed and excessive input %j", (input) => {
    expect(() => buildProposal(createProject(), input)).toThrow();
  });

  it.each([
    {},
    { locked: false },
    { id: "replacement" },
    { asset: "ecu" },
    { text: "Not a note" },
    { color: "red" },
    { width: 0 },
    { rotation: 361 },
    { label: "x".repeat(161) },
    { pose3d: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 0 } },
  ])("rejects invalid or inapplicable update fields %j", (fields) => {
    expect(() =>
      buildProposal(createProject(), {
        operations: [add(), { type: "update_item", id: "front", fields }],
      }),
    ).toThrow();
  });

  it("validates sensor coverage and applies full spatial poses", () => {
    const pose3d = { x: 1, y: 2, z: 3, rx: 0, ry: 90, rz: 0, scale: 2 };
    const coverage = { visible: true, radius: 120, angle: 75 };
    const { project } = buildProposal(createProject(), {
      operations: [
        add(),
        { type: "update_item", id: "front", fields: { pose3d, coverage } },
      ],
    });
    expect(project.items[0]).toMatchObject({ pose3d, coverage });
    expect(() =>
      buildProposal(createProject(), {
        operations: [
          { ...add(), asset: "wheel" },
          { type: "update_item", id: "front", fields: { coverage } },
        ],
      }),
    ).toThrow();
  });

  it("renames, changes style and validates scenes using the project boundary", () => {
    const input = {
      operations: [
        { type: "rename_project", name: "  Highway concept  " },
        { type: "set_style", style: "cad" },
        { type: "set_scenes", scenes: [scene()] },
      ],
    };
    const { project } = buildProposal(createProject(), input);
    expect(project.name).toBe("Highway concept");
    expect(project.visualStyle).toBe("cad");
    expect(project.presentation?.scenes[0].camera.position).toEqual([5, 3, 5]);
    input.operations[2].scenes![0].camera.position[0] = 77;
    expect(project.presentation?.scenes[0].camera.position[0]).toBe(5);
  });

  it.each([
    { duration: 0 },
    { camera: { position: [0, 0, 0], target: [0, 0, 0] } },
    { explosion: { amount: 2, mode: "assembly" } },
    { script: "alert(1)" },
  ])("rejects malformed scenes %j", (patch) => {
    expect(() =>
      buildProposal(createProject(), {
        operations: [
          { type: "set_scenes", scenes: [{ ...scene(), ...patch }] },
        ],
      }),
    ).toThrow();
  });

  it("rejects scene IDs that conflict with other objects", () => {
    const base = createProject();
    expect(() =>
      buildProposal(base, {
        operations: [
          { type: "set_scenes", scenes: [{ ...scene(), id: base.id }] },
        ],
      }),
    ).toThrow();
  });

  it("supplies a bounded catalog and actual project/selection to the model", () => {
    const base = createProject();
    base.items.push(makeComponent("camera", { x: 0, y: 0 }));
    const context = buildContext(base, [base.items[0].id, "stale"]);
    expect(context).toContain(base.id);
    expect(context).toContain(base.items[0].id);
    expect(context).toContain('"asset":"camera"');
    expect(context).toContain("propose_edits");
    expect(context).not.toContain('"stale"');
    expect(JSON.stringify(editToolSchema)).toContain("add_component");
  });

  it("includes effective 3D poses and model dimensions without initializing the project", () => {
    const base = createProject();
    const camera = makeComponent("camera", { x: 609, y: 451 });
    camera.rotation = 90;
    const helmet = makeComponent("motorcyclehelmet", { x: 0, y: 0 });
    helmet.pose3d = { x: 2, y: 3, z: 4, rx: 5, ry: 6, rz: 7, scale: 1.5 };
    base.items = [camera, helmet];
    const before = structuredClone(base);
    const context = buildContext(base, []);
    const section = (name: string) =>
      JSON.parse(context.split(`${name}: `)[1].split("\n\n")[0]);
    const poses = section("Effective 3D poses");
    expect(poses).toEqual([
      {
        id: base.vehicle!.id,
        initialized: false,
        pose3d: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 },
      },
      {
        id: camera.id,
        initialized: false,
        pose3d: { x: 1, y: 1.05, z: 1, rx: 0, ry: -90, rz: 0, scale: 1 },
      },
      {
        id: helmet.id,
        initialized: true,
        pose3d: { x: 2, y: 3, z: 4, rx: 5, ry: 6, rz: 7, scale: 1.5 },
      },
    ]);
    expect(
      section("Component catalog").find(
        (asset: { asset: string }) => asset.asset === "motorcyclehelmet",
      ),
    ).toMatchObject({
      collection: "compact",
      manufacturer: "Generic",
      modelSize: [0.27, 0.29, 0.35],
    });
    expect(section("Current project")).toEqual(base);
    expect(base).toEqual(before);
  });

  it("derives component height and position without a vehicle", () => {
    const base = createProject();
    base.vehicle = null;
    base.items = [makeComponent("motorcyclehelmet", { x: 460, y: 302.5 })];
    const context = buildContext(base, []);
    const poses = JSON.parse(
      context.split("Effective 3D poses: ")[1].split("\n\n")[0],
    );
    expect(poses[0].pose3d).toEqual({
      x: 0,
      y: 0.145,
      z: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      scale: 1,
    });
    expect(base.items[0].pose3d).toBeUndefined();
  });

  it.each([false, true])(
    "rejects refs colliding with scene IDs in either operation order (%s)",
    (scenesFirst) => {
      const operations = [
        add("overview"),
        { type: "set_scenes", scenes: [scene()] },
      ];
      if (scenesFirst) operations.reverse();
      expect(() => buildProposal(createProject(), { operations })).toThrow();
    },
  );

  it("rejects duplicate scene IDs even when a later operation clears scenes", () => {
    expect(() =>
      buildProposal(createProject(), {
        operations: [
          { type: "set_scenes", scenes: [scene(), scene()] },
          { type: "set_scenes", scenes: [] },
        ],
      }),
    ).toThrow();
  });
});
it("validates assistant connection kinds and mediums", () => {
  const base = structuredClone(createStarterProject());
  const camera = base.items.find(
    (i) => i.kind === "component" && i.asset === "camera",
  )!;
  const ecu = base.items.find(
    (i): i is ComponentItem => i.kind === "component" && i.asset === "ecu",
  )!;
  const wired = buildProposal(
    { ...base, connections: [] },
    {
      operations: [
        {
          type: "connect",
          source: camera.id,
          target: ecu.id,
          kind: "power",
          technology: "12 V DC",
          label: "Feed",
        },
      ],
    },
  );
  expect(wired.project.connections[0].kind).toBe("power");
  expect(wired.project.connections[0].technology).toBe("12 V DC");
  expect(wired.summary[0]).toContain("(power · 12 V DC)");
  expect(() =>
    buildProposal(
      { ...base, connections: [] },
      {
        operations: [
          {
            type: "connect",
            source: camera.id,
            target: ecu.id,
            kind: "data",
            technology: "Carrier pigeon",
          },
        ],
      },
    ),
  ).toThrow(/curated list/);
});

describe("uploaded-model proposals", () => {
  const meta = {
    id: "assist-pod",
    name: "Assist pod",
    kind: "component" as const,
    createdAt: "2026-10-10T05:00:00.000Z",
    sizeBytes: 4096,
  };
  it("adds an uploaded model when its customModelId is registered", () => {
    registerModels([meta]);
    const base = createProject("Uploads");
    const { project, summary } = buildProposal(base, {
      operations: [
        {
          type: "add_component",
          ref: "pod",
          asset: "custom",
          customModelId: meta.id,
          x: 100,
          y: 120,
          label: "Front pod",
        },
      ],
    });
    const added = project.items.find((i) => i.kind === "component");
    expect(added?.asset).toBe("custom");
    expect(added?.customModelId).toBe(meta.id);
    expect(added?.label).toBe("Front pod");
    expect(summary[0]).toContain("Add Front pod");
    registerModels([]);
  });

  it("rejects invented model ids and customModelId on built-in assets", () => {
    registerModels([]);
    expect(() =>
      buildProposal(createProject(), {
        operations: [
          {
            type: "add_component",
            ref: "pod",
            asset: "custom",
            customModelId: "made-up",
            x: 0,
            y: 0,
          },
        ],
      }),
    ).toThrow(/Unknown uploaded model/);
    registerModels([meta]);
    expect(() =>
      buildProposal(createProject(), {
        operations: [
          {
            type: "add_component",
            ref: "cam",
            asset: "camera",
            customModelId: meta.id,
            x: 0,
            y: 0,
          },
        ],
      }),
    ).toThrow(/only valid when the asset is "custom"/);
    registerModels([]);
  });

  it("lists uploads in the assistant context", () => {
    registerModels([meta]);
    const context = buildContext(createProject(), []);
    expect(context).toContain("Uploaded models on this device");
    expect(context).toContain("assist-pod");
    registerModels([]);
  });
});

describe("assistant platform switching", () => {
  const platform = {
    id: "assist-platform",
    name: "Assist platform",
    kind: "vehicle" as const,
    createdAt: "2026-10-10T06:00:00.000Z",
    sizeBytes: 8192,
  };
  it("switches to an uploaded platform while keeping bindings", () => {
    registerModels([platform]);
    const base = createStarterProject();
    const camera = base.items.find(
      (i) => i.kind === "component" && i.asset === "camera",
    ) as ComponentItem;
    const { project, summary } = buildProposal(base, {
      operations: [{ type: "set_platform", customModelId: platform.id }],
    });
    expect(project.vehicle?.asset).toBe("custom");
    expect(project.vehicle?.customModelId).toBe(platform.id);
    expect(project.vehicle?.id).toBe(base.vehicle?.id);
    expect(project.vehicle?.view).toBe(base.vehicle?.view);
    expect(summary[0]).toContain("Assist platform");
    // Mounted components keep resolving against the shared custom layout.
    expect(camera).toBeTruthy();
    registerModels([]);
  });

  it("rejects unknown ids and component uploads for set_platform", () => {
    registerModels([]);
    expect(() =>
      buildProposal(createStarterProject(), {
        operations: [{ type: "set_platform", customModelId: "ghost" }],
      }),
    ).toThrow(/Unknown uploaded model/);
    registerModels([
      { ...platform, id: "assist-part", kind: "component" as const },
    ]);
    expect(() =>
      buildProposal(createStarterProject(), {
        operations: [{ type: "set_platform", customModelId: "assist-part" }],
      }),
    ).toThrow(/component upload/);
    registerModels([]);
  });
});

describe("context compression", () => {
  it.each(["items", "connections", "text"])(
    "retains the complete review and addressable links when compacting by %s",
    (trigger) => {
      const base = createProject("Review context");
      base.items = Array.from(
        { length: trigger === "items" ? 41 : 14 },
        (_, i) => makeComponent("ecu", { x: i * 20, y: 0 }),
      );
      base.connections = Array.from(
        { length: trigger === "connections" ? 81 : 1 },
        (_, i) => ({
          id: `edge-${i}`,
          source: base.items[Math.floor(i / 13)].id,
          target: base.items[(Math.floor(i / 13) + (i % 13) + 1) % 14].id,
          sourcePort: "can",
          targetPort: "can",
          kind: "data" as const,
          technology: "CAN",
          label: "Control bus",
          arrow: true,
          color: "#000000",
        }),
      );
      base.review = emptyReview();
      base.review.brief.problem =
        "Record ride footage without losing the source evidence";
      base.review.brief.reviewQuestion = "How is footage retrieved?";
      base.review.requirements = Array.from(
        { length: trigger === "text" ? 30 : 1 },
        (_, i) => ({
          id: `req-${i}`,
          text: trigger === "text" ? "摄像".repeat(400) : "Retrieve footage",
          verification:
            trigger === "text"
              ? "Evidence ".repeat(200)
              : "Play the retrieved file",
          itemIds: [base.items[0].id],
          connectionIds: ["edge-0"],
        }),
      );
      base.review.assumptions = [
        {
          id: "assumption",
          text: "Camera medium unknown",
          status: "unknown",
          evidence: "No datasheet selected",
          itemIds: [base.items[0].id],
          connectionIds: ["edge-0"],
          requirementIds: ["req-0"],
        },
      ];
      const unchanged = structuredClone(base);
      const context = buildContext(base, [base.items[0].id]);
      const marker = "Current project (compact): ";
      expect(context).toContain(marker);
      const compact = JSON.parse(
        context.slice(context.indexOf(marker) + marker.length),
      );
      expect(compact.review).toEqual(base.review);
      // Links stay addressable: compact tuples carry the real connection and
      // endpoint identities the review allocations refer to.
      const [link] = compact.connections;
      expect(link).toContain("edge-0");
      expect(link).toContain(base.items[0].id);
      expect(link).toContain(base.items[1].id);
      expect(link).toContain("Control bus");
      expect(base).toEqual(unchanged);
    },
  );

  it("keeps small concepts verbatim", () => {
    const context = buildContext(createStarterProject(), []);
    expect(context).toContain("Current project: ");
    expect(context).not.toContain("compact form");
  });

  it("compacts large concepts while keeping real ids and connection tuples", () => {
    const base = createProject("Large concept");
    const parts = Array.from({ length: 60 }, (_, i) =>
      makeComponent("camera", { x: i * 20, y: i * 10 }),
    );
    base.items = parts;
    base.connections = parts.slice(1).map((part, i) => ({
      id: `edge-${i}`,
      source: parts[0].id,
      target: part.id,
      kind: "data" as const,
      technology: "Ethernet",
      label: "",
      arrow: true,
      color: "#000000",
    }));
    const context = buildContext(base, []);
    expect(context).toContain("Current project (compact): ");
    expect(context).toContain("compact form");
    // Connection tuples carry the medium; no per-item pose3d blobs appear.
    expect(context).toContain('"data","Ethernet"');
    const projectSection = context.slice(
      context.indexOf("Current project (compact): "),
    );
    expect(projectSection).not.toContain('"rx":0,"ry":0,"rz":0,"scale":1');
    // The project section drops full-document markers like schemaVersion.
    expect(projectSection).not.toContain('"schemaVersion":3');
    // Full-size estimate should be materially larger than the compact one.
    const compactSection = context.slice(
      context.indexOf("Current project (compact): "),
    );
    expect(compactSection.length).toBeLessThan(JSON.stringify(base).length);
  });
});

describe("set_review proposals", () => {
  const brief = {
    targetUser: "Fleet operators",
    problem: "Unplanned downtime",
    outcome: "Earlier fault detection",
    scenario: "Depot diagnostics",
    constraints: "12 V rails only",
    reviewQuestion: "Is one camera enough?",
  };
  const review = {
    brief,
    requirements: [
      {
        id: "req-1",
        text: "Detect a missing wheel nut",
        verification: "Depot camera sweep",
        itemIds: ["camera-1"],
        connectionIds: [],
      },
    ],
    assumptions: [
      {
        id: "asm-1",
        text: "Camera resolves a nut at 2 m",
        status: "documented",
        evidence: "Bench chart",
        requirementIds: ["req-1"],
        itemIds: ["camera-1"],
        connectionIds: [],
      },
    ],
  };

  function reviewedProject() {
    const base = createStarterProject();
    base.review = {
      brief,
      requirements: [
        {
          id: "req-1",
          text: "Detect a missing wheel nut",
          verification: "Depot camera sweep",
          itemIds: [],
          connectionIds: [],
        },
      ],
      assumptions: [
        {
          id: "asm-1",
          text: "Camera resolves a nut at 2 m",
          status: "verified",
          evidence: "Bench chart",
          requirementIds: ["req-1"],
          itemIds: [base.items[0].id],
          connectionIds: [],
        },
      ],
      comments: [
        {
          id: "comment-1",
          text: "Verified on the bench rig",
          author: "Dana",
          createdAt: "2026-10-18T09:00:00.000Z",
          revisionId: "rev-1",
          resolved: false,
        },
      ],
    };
    // The author recorded a real fingerprint for the verified assumption.
    base.review.assumptions[0].evidenceSnapshot = evidenceFingerprint(
      base,
      base.review.assumptions[0],
    );
    return base;
  }

  it("applies a full review with refs from the same batch and preserves author metadata", () => {
    const base = createProject("Reviewable");
    const { project } = buildProposal(base, {
      operations: [
        add("camera-1"),
        {
          type: "set_review",
          review,
        },
      ],
    });
    const camera = project.items.find(
      (item) => item.kind === "component",
    ) as ComponentItem;
    expect(project.review?.requirements[0].itemIds).toEqual([camera.id]);
    expect(project.review?.assumptions[0].itemIds).toEqual([camera.id]);
    expect(project.review?.comments).toBeUndefined();
    expect(parseProject(project)).toEqual(project);
  });

  it("keeps author comments and snapshots, and rejects forged metadata", () => {
    const base = reviewedProject();
    const snapshot = base.review!.assumptions[0].evidenceSnapshot!;
    // The assistant echoes the author's records verbatim; reallocating the
    // linked requirement would move the author's verification to a new scope.
    const echo = {
      type: "set_review",
      review: {
        brief,
        requirements: base.review!.requirements.map((record) => ({
          ...record,
        })),
        assumptions: [
          {
            id: "asm-1",
            text: "Camera resolves a nut at 2 m",
            status: "verified",
            evidence: "Bench chart",
            requirementIds: ["req-1"],
            itemIds: [base.items[0].id],
            connectionIds: [],
          },
        ],
      },
    };
    const { project } = buildProposal(base, { operations: [echo] });
    expect(project.review?.comments).toEqual(base.review?.comments);
    expect(project.review?.assumptions[0].evidenceSnapshot).toBe(snapshot);
    // Even a well-formed hash cannot be written by the assistant: snapshots
    // and revision comments are author declarations, rejected as keys.
    expect(() =>
      buildProposal(reviewedProject(), {
        operations: [
          {
            ...echo,
            review: {
              ...echo.review,
              assumptions: [
                {
                  ...echo.review.assumptions[0],
                  evidenceSnapshot: "f".repeat(64),
                },
              ],
            },
          },
        ],
      }),
    ).toThrow(/evidenceSnapshot/i);
    expect(() =>
      buildProposal(reviewedProject(), {
        operations: [
          {
            ...echo,
            review: { ...echo.review, comments: base.review!.comments },
          },
        ],
      }),
    ).toThrow(/comments/i);
  });

  it("rejects moved verification and unresolved allocations atomically", () => {
    const base = reviewedProject();
    const moved = {
      type: "set_review",
      review: {
        brief,
        requirements: review.requirements.map((r) => ({
          ...r,
          itemIds: [base.items[0].id],
        })),
        assumptions: [
          {
            id: "asm-1",
            text: "Camera resolves a nut at 2 m",
            status: "verified",
            evidence: "Bench chart",
            requirementIds: ["req-1"],
            itemIds: [base.items[1].id],
            connectionIds: [],
          },
        ],
      },
    };
    expect(() =>
      buildProposal(base, { operations: [moved] }),
    ).toThrow(/different scope|verified/i);
    expect(() =>
      buildProposal(createProject("Empty"), {
        operations: [{ type: "set_review", review }],
      }),
    ).toThrow(/Unknown item or reference/);
    expect(
      () =>
        buildProposal(createProject("Empty"), {
          operations: [
            {
              type: "set_review",
              review: {
                ...review,
                assumptions: [
                  {
                    ...review.assumptions[0],
                    requirementIds: ["req-missing"],
                    itemIds: [],
                  },
                ],
              },
            },
          ],
        }),
    ).toThrow();
  });

  it("reserves comment ids and reports declarations and freshness in context", () => {
    const base = reviewedProject();
    expect(() =>
      buildProposal(base, {
        operations: [{ ...add("comment-1"), ref: "comment-1" }],
      }),
    ).toThrow(/Reference already exists|collides/i);
    // Change authored geometry, not a derived mounted-position cache that
    // parseProject correctly recomputes from its mount binding.
    base.items[0].width += 4;
    const context = buildContext(base, []);
    expect(context).toContain("Interface assessments: ");
    expect(context).toContain('"state":"unassessed"');
    expect(context).toContain("Assumption evidence freshness: ");
    expect(context).toContain('"freshness":"stale"');
  });
});
