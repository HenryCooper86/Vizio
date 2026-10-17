import { expect, it } from "vitest";
import type { ConceptReview } from "./review";
import { createProject, makeComponent } from "./projects";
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
