import { expect, it } from "vitest";
import type { ConceptReview } from "./review";
import { createProject, makeComponent, makeNote } from "./projects";
import { createTemplate } from "./templates";
import { parseProject } from "./schema";
import { applyCommand } from "../editor/commands";
import { createHistory, record, undo } from "../editor/history";
import {
  createProjectRepository,
  parseImport,
} from "../storage/repository";
import { IDBFactory } from "fake-indexeddb";
import { encodeShareLink, decodeShareFragment } from "../export/share";
import { buildConceptBundle, parseConceptBundle } from "../export/bundle";
import { portsOf } from "../assets/interactions";
import { evidenceFingerprint, evidenceFreshness } from "./evidence";
import { revisionDiff } from "./diff";
import { buildProposal } from "../ai/operations";

function fixture() {
  const p = createProject("Recording concept");
  const camera = makeComponent("camera", { x: 0, y: 0 });
  p.items = [camera];
  const review: ConceptReview = {
    brief: {
      targetUser: "Motorcycle rider",
      problem: "Retrieve ride footage",
      outcome: "Record and retrieve",
      scenario: "Start before ride",
      constraints: "Runtime unknown",
      reviewQuestion: "Where should compute live?",
    },
    requirements: [
      {
        id: "req-record",
        text: "Retrieve a playable file",
        verification: "Play the exported file",
        itemIds: [camera.id],
        connectionIds: [],
      },
    ],
    assumptions: [
      {
        id: "assume-interface",
        text: "Camera interface unknown",
        status: "unknown" as const,
        evidence: "No selected SKU",
        itemIds: [camera.id],
        connectionIds: [],
        requirementIds: ["req-record"],
      },
    ],
  };
  return { ...p, review };
}
it("preserves a linked review through repository, JSON, share link and bundle transfer", async () => {
  const p = fixture();
  const repository = createProjectRepository(new IDBFactory(), localStorage);
  await repository.save(p);
  expect((await repository.load(p.id))!.project.review).toEqual(p.review);
  expect(parseImport(JSON.stringify(p)).review).toEqual(p.review);
  const url = await encodeShareLink(p);
  expect((await decodeShareFragment(new URL(url).hash)).review).toEqual(
    p.review,
  );
  const { bundle } = await buildConceptBundle(p, {
    load: async () => {
      throw Error("none");
    },
  });
  expect(parseConceptBundle(JSON.stringify(bundle)).project.review).toEqual(
    p.review,
  );
});
it("records review edits as one undo step", () => {
  const p = createProject();
  const review = fixture().review;
  review.requirements = [];
  review.assumptions = [];
  const next = applyCommand(p, { type: "setReview", review });
  expect(next.review?.brief.outcome).toBe("Record and retrieve");
  expect(undo(record(createHistory(p), next)).present.review).toBeUndefined();
});
it("prunes links when a part or its connection is deleted and restores them on Undo", () => {
  const p = fixture();
  const ecu = makeComponent("ecu", { x: 100, y: 0 });
  p.items.push(ecu);
  p.connections = [
    {
      id: "data-link",
      source: p.items[0].id,
      target: ecu.id,
      kind: "data",
      label: "capture",
      arrow: true,
      color: "#000000",
    },
  ];
  p.review.requirements[0].connectionIds = ["data-link"];
  p.review.assumptions[0].connectionIds = ["data-link"];
  const next = applyCommand(p, { type: "delete", id: p.items[0].id });
  expect(next.review?.requirements[0].itemIds).toEqual([]);
  expect(next.review?.requirements[0].connectionIds).toEqual([]);
  expect(next.review?.assumptions[0].itemIds).toEqual([]);
  expect(next.review?.requirements[0].text).toBe("Retrieve a playable file");
  expect(undo(record(createHistory(p), next)).present.review).toEqual(p.review);
});
it("rejects broken links, duplicate identities and unsupported evidence states", () => {
  const p = fixture();
  expect(parseProject(p).review).toEqual(p.review);
  const broken = structuredClone(p);
  broken.review.requirements[0].itemIds = ["missing"];
  expect(() => parseProject(broken)).toThrow();
  const duplicate = structuredClone(p);
  duplicate.review.assumptions[0].id = duplicate.review.requirements[0].id;
  expect(() => parseProject(duplicate)).toThrow();
  expect(() =>
    parseProject({
      ...p,
      review: {
        ...p.review,
        assumptions: [{ ...p.review.assumptions[0], status: "certified" }],
      },
    }),
  ).toThrow();
  expect(applyCommand(p, { type: "setReview", review: broken.review })).toBe(p);
});
it("opens old projects without review data and seeds the new helmet recording brief", () => {
  expect(parseProject(createProject()).review).toBeUndefined();
  const p = createTemplate("helmet");
  expect(p.review?.brief.outcome).toMatch(/record.*footage.*retrieve/i);
  expect(p.review?.requirements.some((r) => r.text.includes("storage"))).toBe(
    true,
  );
  expect(p.review?.assumptions.some((a) => a.status === "unknown")).toBe(true);
  expect(parseProject(p).review).toEqual(p.review);
});
it("rejects a review edit captured before a document switch or a newer review edit", () => {
  const original = fixture(),
    nextReview = structuredClone(original.review);
  nextReview.brief.outcome = "Stale outcome";
  const command = {
    type: "setReview" as const,
    projectId: original.id,
    expectedReview: JSON.stringify(original.review),
    review: nextReview,
  };
  const switched = createProject("Other concept");
  expect(applyCommand(switched, command)).toBe(switched);
  const newer = {
    ...original,
    review: {
      ...original.review,
      brief: { ...original.review.brief, outcome: "Newer outcome" },
    },
  };
  expect(applyCommand(newer, command)).toBe(newer);
});

function planningFixture() {
  const project = fixture();
  const camera = project.items[0];
  if (camera.kind !== "component") throw Error("fixture");
  project.review.functions = [{
    id: "capture-function", name: "Capture ride",
    input: "Camera frames", action: "Encode and finalize", output: "Playable file",
    itemIds: [camera.id], connectionIds: [], requirementIds: ["req-record"],
  }];
  project.review.decisions = [{
    id: "recorder-decision", question: "Where should recording live?",
    owner: "Product owner", rationale: "Keep mass off the helmet",
    nextAction: "Bench-test the remote recorder",
    itemIds: [camera.id], connectionIds: [], requirementIds: ["req-record"],
    criteria: [{ id: "mass-criterion", label: "Helmet mass" }],
    alternatives: [
      { id: "on-helmet", label: "Helmet", description: "Integrated recorder", evidence: "",
        values: {} },
      { id: "off-helmet", label: "Remote", description: "Separate recorder", evidence: "Architecture sketch",
        values: { "mass-criterion": "Recorder carried elsewhere; measured total unknown" } },
    ],
    selectedAlternativeId: "off-helmet",
  }];
  project.review.report = { author: "Pat", recipient: "Engineering reviewer" };
  project.review.assumptions[0].copiedFrom = {
    projectId: "source-project", recordId: "source-claim", status: "verified",
  };
  project.assemblies = [{
    id: "recording-assembly", name: "Recorder", itemIds: [camera.id],
    ports: [{
      id: "recorder-power", label: "Recorder supply", itemId: camera.id,
      portId: portsOf(camera.asset).find((port) => port.kind === "power")!.id,
    }],
  }];
  return project;
}

it("retains planning, boundary ports and source provenance through portable document transfers", async () => {
  const project = planningFixture();
  const repository = createProjectRepository(new IDBFactory(), localStorage);
  await repository.save(project);
  const restored = (await repository.load(project.id))!.project;
  expect(restored.review).toEqual(project.review);
  expect(restored.assemblies).toEqual(project.assemblies);
  const shared = await decodeShareFragment(new URL(await encodeShareLink(project)).hash);
  expect(shared.review).toEqual(project.review);
  expect(shared.assemblies).toEqual(project.assemblies);
  const { bundle } = await buildConceptBundle(project, { load: async () => { throw Error("no models"); } });
  const imported = parseConceptBundle(JSON.stringify(bundle)).project;
  expect(imported.review).toEqual(project.review);
  expect(imported.assemblies).toEqual(project.assemblies);
  expect(parseImport(JSON.stringify(project)).review).toEqual(project.review);
});

it("rejects foreign decision cells, unresolved selections, note allocations and invalid boundary endpoints", () => {
  const project = planningFixture();
  const foreignCell = structuredClone(project);
  foreignCell.review.decisions![0].alternatives[0].values["foreign-criterion"] = "10";
  expect(() => parseProject(foreignCell)).toThrow();
  const noteAllocation = structuredClone(project);
  const note = makeNote({ x: 0, y: 0 });
  noteAllocation.items.push(note);
  noteAllocation.review.functions![0].itemIds = [note.id];
  expect(() => parseProject(noteAllocation)).toThrow();
  const selection = structuredClone(project);
  selection.review.decisions![0].selectedAlternativeId = "different-decision-option";
  expect(() => parseProject(selection)).toThrow();
  const port = structuredClone(project);
  port.assemblies![0].ports[0].portId = "imaginary-port";
  expect(applyCommand(project, { type: "setAssemblyInstances", assemblies: port.assemblies! })).toBe(project);
  const repeated = structuredClone(project);
  repeated.assemblies![0].ports.push({ ...repeated.assemblies![0].ports[0], id: "duplicate-endpoint" });
  expect(() => parseProject(repeated)).toThrow();
  const duplicate = structuredClone(project);
  duplicate.review.decisions![0].criteria[0].id = duplicate.review.functions![0].id;
  expect(() => parseProject(duplicate)).toThrow();
});

it("keeps statements but prunes deleted hardware allocations and boundary instances, with complete Undo", () => {
  const project = planningFixture();
  const next = applyCommand(project, { type: "delete", id: project.items[0].id });
  expect(next.review?.functions?.[0].itemIds).toEqual([]);
  expect(next.review?.functions?.[0].output).toBe("Playable file");
  expect(next.review?.decisions?.[0].itemIds).toEqual([]);
  expect(next.review?.decisions?.[0].selectedAlternativeId).toBe("off-helmet");
  expect(next.assemblies).toBeUndefined();
  expect(undo(record(createHistory(project), next)).present).toEqual(project);
});

it("duplicates a complete logical boundary onto copied hardware without aliases", () => {
  const project = planningFixture();
  const next = applyCommand(project, { type: "duplicate", id: project.items[0].id });
  const copy = next.items[1];
  const boundary = next.assemblies![1];
  expect(boundary.id).not.toBe(project.assemblies![0].id);
  expect(boundary.ports[0].id).not.toBe(project.assemblies![0].ports[0].id);
  expect(boundary.itemIds).toEqual([copy.id]);
  expect(boundary.ports[0].itemId).toBe(copy.id);
  expect(boundary.ports[0].portId).toBe(project.assemblies![0].ports[0].portId);
  expect(parseProject(next).assemblies![0]).toEqual(project.assemblies![0]);
});

it("merges inserted engineering records without overwriting the destination brief, and rejects overflowing payloads atomically", () => {
  const source = planningFixture();
  const target = createProject("Destination");
  target.review = { ...fixture().review, requirements: [], assumptions: [] };
  target.review.brief.outcome = "Keep the destination goal";
  const command = {
    type: "insertAssembly" as const, items: source.items, connections: source.connections,
    groups: source.groups, assemblies: source.assemblies,
    review: {
      requirements: source.review.requirements, assumptions: source.review.assumptions,
      functions: source.review.functions, decisions: source.review.decisions,
    },
  };
  const inserted = applyCommand(target, command);
  expect(inserted.review?.brief.outcome).toBe("Keep the destination goal");
  expect(inserted.review?.functions).toEqual(source.review.functions);
  expect(inserted.assemblies).toEqual(source.assemblies);
  expect(undo(record(createHistory(target), inserted)).present).toEqual(target);
  const full = structuredClone(target);
  full.review!.requirements = Array.from({ length: 100 }, (_, i) => ({
    id: `existing-${i}`, text: "Existing requirement", verification: "",
    itemIds: [], connectionIds: [],
  }));
  expect(applyCommand(full, command)).toBe(full);
});

it("tracks functional hardware dependencies in evidence but excludes report-recipient changes", () => {
  const project = planningFixture();
  const storage = makeComponent("ecu", { x: 800, y: 0 });
  project.items.push(storage);
  project.review.functions![0].itemIds.push(storage.id);
  const assumption = project.review.assumptions[0];
  assumption.evidenceSnapshot = evidenceFingerprint(project, assumption);
  project.review.report!.recipient = "Another reviewer";
  expect(evidenceFreshness(project, assumption)).toBe("current");
  storage.width += 1;
  expect(evidenceFreshness(project, assumption)).toBe("stale");
  storage.width -= 1;
  project.review.functions![0].action = "Change the encoding path";
  expect(evidenceFreshness(project, assumption)).toBe("stale");
});

it("classifies planning and boundary changes in revision comparisons", () => {
  const before = planningFixture();
  const after = structuredClone(before);
  after.review.functions![0].output = "Two playable files";
  after.review.decisions![0].selectedAlternativeId = "on-helmet";
  after.review.report!.author = "Another author";
  after.assemblies![0].ports[0].label = "External supply";
  expect(revisionDiff(before, after).changes).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "Function:capture-function", category: "review" }),
    expect.objectContaining({ id: "Decision:recorder-decision", category: "review" }),
    expect.objectContaining({ id: "report-metadata", category: "review" }),
    expect.objectContaining({ id: "Assembly:recording-assembly", category: "design" }),
  ]));
});

it("preserves author-owned planning and copy provenance through older review-edit proposals", () => {
  const project = planningFixture();
  const proposalReview = {
    brief: { ...project.review.brief, outcome: "Updated brief" },
    requirements: [],
    assumptions: project.review.assumptions.map(({ copiedFrom: _source, evidenceSnapshot: _confirmation, ...record }) =>
      ({ ...record, requirementIds: [] })),
  };
  const next = buildProposal(project, {
    operations: [{ type: "set_review", review: proposalReview }],
  }).project;
  expect(next.review?.functions?.[0].requirementIds).toEqual([]);
  expect(next.review?.functions?.[0].action).toBe(project.review.functions![0].action);
  expect(next.review?.decisions?.[0].selectedAlternativeId).toBe("off-helmet");
  expect(next.review?.report).toEqual(project.review.report);
  expect(next.review?.assumptions[0].copiedFrom).toEqual(project.review.assumptions[0].copiedFrom);
  expect(() => buildProposal(project, {
    operations: [{ type: "set_review", review: {
      ...proposalReview,
      assumptions: [{ ...proposalReview.assumptions[0], copiedFrom: project.review.assumptions[0].copiedFrom }],
    } }],
  })).toThrow();
});

it("never transfers source verification through a direct assembly insertion payload", () => {
  const source = planningFixture();
  source.review.assumptions[0].status = "verified";
  source.review.assumptions[0].evidenceSnapshot = "f".repeat(64);
  const target = createProject("Target review");
  target.review = {
    ...fixture().review,
    requirements: [],
    assumptions: [{
      id: "target-claim", text: "Existing target declaration", status: "verified",
      evidence: "Target bench note", evidenceSnapshot: "e".repeat(64),
      itemIds: [], connectionIds: [], requirementIds: [],
    }],
  };
  const inserted = applyCommand(target, {
    type: "insertAssembly", items: source.items, connections: source.connections,
    groups: source.groups, assemblies: source.assemblies,
    review: {
      requirements: source.review.requirements,
      assumptions: source.review.assumptions,
    },
  });
  expect(inserted.review?.assumptions[0]).toEqual(target.review.assumptions[0]);
  expect(inserted.review?.assumptions[1].status).toBe("documented");
  expect(inserted.review?.assumptions[1].evidenceSnapshot).toBeUndefined();
  expect(inserted.review?.assumptions[1].copiedFrom).toEqual(source.review.assumptions[0].copiedFrom);
  expect(source.review.assumptions[0].status).toBe("verified");
  expect(source.review.assumptions[0].evidenceSnapshot).toBe("f".repeat(64));
});
