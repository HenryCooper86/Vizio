import { describe, expect, it } from "vitest";
import { createBehaviorModel } from "./model";
import { createProject } from "../model/projects";
import { parseProject } from "../model/schema";
import { emptyReview } from "../model/review";
import { applyCommand } from "../editor/commands";
import { evidenceFingerprint } from "../model/evidence";
import { buildProposal } from "../ai/operations";

function reviewedModel() {
  const model = createBehaviorModel();
  const project = createProject();
  project.review = emptyReview();
  project.review.requirements.push({
    id: "settle-requirement",
    text: "Settle within two percent after four seconds",
    verification: "Simulate the declared response",
    itemIds: [],
    connectionIds: [],
  });
  model.scenarios[0].assertions[0].requirementId = "settle-requirement";
  project.behavior = { models: [model] };
  return { project, model };
}

describe("behavior project invariants", () => {
  it("rejects graph identities colliding with hardware/review identities and missing requirement links", () => {
    const { project, model } = reviewedModel();
    model.id = project.id;
    expect(() => parseProject(project)).toThrow();
    const other = reviewedModel();
    other.model.scenarios[0].assertions[0].requirementId = "missing";
    expect(() => parseProject(other.project)).toThrow();
  });

  it("retains authored test intent while clearing a requirement removed by manual or assistant review edits", () => {
    const { project, model } = reviewedModel();
    const assertion = model.scenarios[0].assertions[0];
    const manual = applyCommand(project, {
      type: "setReview",
      review: emptyReview(),
    });
    const proposal = buildProposal(project, {
      operations: [{ type: "set_review", review: emptyReview() }],
    }).project;
    for (const next of [manual, proposal]) {
      expect(next.behavior!.models[0].scenarios[0].assertions[0]).toEqual({
        ...assertion,
        requirementId: undefined,
      });
      expect(
        project.behavior!.models[0].scenarios[0].assertions[0].requirementId,
      ).toBe("settle-requirement");
    }
  });

  it("invalidates linked evidence on mathematical model edits but not diagram movement", () => {
    const { project, model } = reviewedModel();
    const assumption = {
      id: "response-evidence",
      text: "Declared plant meets the settling requirement",
      status: "documented" as const,
      evidence: "Run under the declared assumptions",
      requirementIds: ["settle-requirement"],
      itemIds: [],
      connectionIds: [],
    };
    const baseline = evidenceFingerprint(project, assumption);
    model.blocks[1].x += 100;
    expect(evidenceFingerprint(project, assumption)).toBe(baseline);
    model.blocks[1].params.tau = 2;
    expect(evidenceFingerprint(project, assumption)).not.toBe(baseline);
  });
});
