import { createHistory, record, undo } from "../editor/history";
import { expect, it } from "vitest";
import { createProject, makeComponent } from "./projects";
import type { Connection, Project } from "./types";
import { emptyReview } from "./review";
import { assessInterface } from "./interfaces";
import { evidenceFingerprint, evidenceFreshness } from "./evidence";
import { applyCommand } from "../editor/commands";
import { parseProject } from "./schema";
import { reviewSections } from "../export/review";
import { revisionDiff } from "./diff";

function fixture(): Project {
  const camera = makeComponent("camera", { x: 300, y: 200 });
  const ecu = makeComponent("rdkx5", { x: 700, y: 200 });
  const edge: Connection = {
    id: "video",
    source: camera.id,
    target: ecu.id,
    kind: "data",
    label: "Video",
    arrow: true,
    color: "#246BCE",
    technology: "Ethernet",
  };
  const project = {
    ...createProject("Evidence fixture"),
    vehicle: null,
    items: [camera, ecu],
    connections: [edge],
    review: emptyReview(),
  };
  project.review.assumptions.push({
    id: "recording",
    text: "Recording is sustainable 😀",
    status: "documented",
    evidence: "Bench note",
    itemIds: [camera.id],
    connectionIds: [],
    requirementIds: [],
  });
  return project;
}
const declaration = {
  source: {
    direction: "output" as const,
    protocols: ["Ethernet"],
    bandwidthMbps: 100,
    source: "Camera datasheet p.3",
  },
  target: {
    direction: "input" as const,
    protocols: ["Ethernet"],
    bandwidthMbps: 1000,
    source: "Controller datasheet p.7",
  },
  demandMbps: 80,
};
it("keeps unknown interfaces unassessed and reports known conflicts even with missing facts", () => {
  const p = fixture();
  expect(assessInterface(p, p.connections[0]).state).toBe("unassessed");
  p.connections[0].declaration = { source: { direction: "input" }, target: {} };
  const result = assessInterface(p, p.connections[0]);
  expect(result.state).toBe("failed");
  expect(result.findings).toContain("The source is declared input-only.");
  expect(result.missing).toContain("Target evidence source");
});
it("assesses declared protocol, selected medium and zero versus unknown bandwidth", () => {
  const p = fixture();
  p.connections[0].declaration = structuredClone(declaration);
  expect(assessInterface(p, p.connections[0]).state).toBe("checked");
  p.connections[0].declaration!.source.bandwidthMbps = 0;
  expect(assessInterface(p, p.connections[0]).state).toBe("failed");
  delete p.connections[0].declaration!.source.bandwidthMbps;
  expect(assessInterface(p, p.connections[0]).state).toBe("unassessed");
  p.connections[0].declaration = {
    ...structuredClone(declaration),
    target: { ...declaration.target, protocols: ["CAN"] },
  };
  expect(assessInterface(p, p.connections[0]).state).toBe("failed");
});
it("requires the complete supply voltage envelope to fit target acceptance, and excludes mechanical links", () => {
  const p = fixture(),
    edge = p.connections[0];
  p.items[0] = {
    ...makeComponent("battery", { x: 300, y: 200 }),
    id: edge.source,
  };
  edge.kind = "power";
  delete edge.technology;
  edge.declaration = {
    source: {
      direction: "output",
      voltageMin: 11,
      voltageMax: 14,
      source: "Measured supply",
    },
    target: {
      direction: "input",
      voltageMin: 10,
      voltageMax: 13,
      source: "Device limits",
    },
  };
  expect(assessInterface(p, edge).state).toBe("failed");
  edge.declaration.target.voltageMax = 14;
  expect(assessInterface(p, edge).state).toBe("checked");
  edge.kind = "mechanical";
  expect(assessInterface(p, edge).state).toBe("not-applicable");
});
it("rejects invalid declaration ranges atomically and retains declarations through parsing and reports", () => {
  const p = fixture();
  const invalid = applyCommand(p, {
    type: "setInterface",
    id: "video",
    declaration: { ...declaration, source: { voltageMin: 10, voltageMax: 5 } },
  });
  expect(invalid).toBe(p);
  const next = applyCommand(p, {
    type: "setInterface",
    id: "video",
    declaration,
  });
  expect(parseProject(next).connections[0].declaration).toEqual(declaration);
  expect(
    reviewSections(next).find(
      (s) => s.title === "Interface declarations and assessment",
    )?.entries[0].details,
  ).toContainEqual(["Assessment", "Checked"]);
  expect(revisionDiff(p, next).changes).toContainEqual(
    expect.objectContaining({ id: "interface:video", category: "design" }),
  );
});
it("marks evidence stale for Unicode edits and connected endpoint/interface changes, not cosmetic edits", () => {
  const p = fixture(),
    a = p.review!.assumptions[0];
  expect(evidenceFreshness(p, a)).toBe("unrecorded");
  a.evidenceSnapshot = evidenceFingerprint(p, a);
  expect(evidenceFreshness(p, a)).toBe("current");
  p.items[0].color = "#ffffff";
  p.items[0].locked = true;
  p.connections[0].color = "#000000";
  const camera = p.items[0];
  if (camera.kind !== "component") throw Error("fixture");
  camera.materials = {
    body: { preset: "steel", color: "#cc3322", finish: "polished" },
    "finish:glass": { preset: "glass" },
  };
  expect(evidenceFreshness(p, a)).toBe("current");
  a.text = a.text.replace("😀", "😁");
  expect(evidenceFreshness(p, a)).toBe("stale");
  a.text = a.text.replace("😁", "😀");
  p.items[1].x += 1;
  expect(evidenceFreshness(p, a)).toBe("stale");
  p.items[1].x -= 1;
  p.connections[0].declaration = declaration;
  expect(evidenceFreshness(p, a)).toBe("stale");
});

it("keeps hardware evidence current for part materials but stales it for physical changes", () => {
  const project = createProject("Part appearance evidence");
  const robot = makeComponent("humanoid", { x: 0, y: 0 });
  project.vehicle = null;
  project.items = [robot];
  project.review = emptyReview();
  const assumption = {
    ...fixture().review!.assumptions[0],
    itemIds: [robot.id],
    connectionIds: [],
    requirementIds: [],
  };
  project.review.assumptions = [assumption];
  assumption.evidenceSnapshot = evidenceFingerprint(project, assumption);
  robot.partMaterials = {
    head: { body: { preset: "steel", color: "#cc3377" } },
  };
  expect(evidenceFreshness(project, assumption)).toBe("current");
  robot.physical = { body: "fixed", massKg: 2 };
  expect(evidenceFreshness(project, assumption)).toBe("stale");
});
it("ignores disconnected edits for allocated evidence and restores its confirmation on Undo", () => {
  const p = fixture(),
    a = p.review!.assumptions[0];
  a.evidenceSnapshot = evidenceFingerprint(p, a);
  p.items.push(makeComponent("battery", { x: 50, y: 50 }));
  expect(evidenceFreshness(p, a)).toBe("current");
  p.review!.requirements.push({
    id: "req",
    text: "2 h recording",
    verification: "Run test",
    itemIds: [p.items[0].id],
    connectionIds: [],
  });
  a.requirementIds = ["req"];
  a.evidenceSnapshot = evidenceFingerprint(p, a);
  const review = structuredClone(p.review!);
  review.requirements[0].text = "3 h recording";
  const changed = applyCommand(p, { type: "setReview", review });
  expect(evidenceFreshness(changed, changed.review!.assumptions[0])).toBe(
    "stale",
  );
  const restored = undo(record(createHistory(p), changed)).present;
  expect(evidenceFreshness(restored, restored.review!.assumptions[0])).toBe(
    "current",
  );
  expect(
    evidenceFreshness(parseProject(p), parseProject(p).review!.assumptions[0]),
  ).toBe("current");
});
it("keeps revision comments bound to their snapshot and rejects identity collisions", () => {
  const p = fixture();
  p.review!.comments = [
    {
      id: "comment",
      text: "Check the connector",
      author: "Reviewer",
      createdAt: "2026-10-18T00:00:00.000Z",
      revisionId: "baseline",
      resolved: false,
    },
  ];
  expect(parseProject(p).review!.comments![0].revisionId).toBe("baseline");
  const next = applyCommand(p, { type: "delete", id: p.items[0].id });
  expect(next.review!.comments).toEqual(p.review!.comments);
  expect(
    reviewSections(next).find(
      (s) => s.title === "Revision-bound review comments",
    )?.entries[0].details,
  ).toContainEqual(["Revision ID", "baseline"]);
  p.review!.comments![0].id = p.items[0].id;
  expect(() => parseProject(p)).toThrow();
});

it("clears endpoint declarations when reconnecting rather than certifying a different device", () => {
  const p = fixture();
  p.connections[0].declaration = structuredClone(declaration);
  const replacement = makeComponent("rdkx5", { x: 900, y: 400 });
  p.items.push(replacement);
  const next = applyCommand(p, {
    type: "patchConnection",
    id: "video",
    patch: { target: replacement.id },
  });
  expect(next.connections[0].declaration?.source).toEqual(declaration.source);
  expect(next.connections[0].declaration?.target).toEqual({});
  expect(assessInterface(next, next.connections[0]).state).toBe("unassessed");
});

it("reports a known overvoltage despite an unknown target lower bound", () => {
  const p = fixture();
  const edge = p.connections[0];
  p.items[0] = { ...makeComponent("battery", { x: 0, y: 0 }), id: edge.source };
  edge.kind = "power";
  delete edge.technology;
  edge.declaration = {
    source: {
      direction: "output",
      voltageMin: 11,
      voltageMax: 14,
      source: "Supply limits",
    },
    target: {
      direction: "input",
      voltageMax: 13,
      source: "Target upper limit",
    },
  };
  const assessment = assessInterface(p, edge);
  expect(assessment.state).toBe("failed");
  expect(assessment.missing).toContain("Target minimum voltage");
  expect(assessment.findings).toContain(
    "The source voltage range is not contained in the target's accepted range.",
  );
});
