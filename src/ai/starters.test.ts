import { describe, expect, it } from "vitest";
import { createProject, createStarterProject } from "../model/projects";
import { emptyReview } from "../model/review";
import { evidenceFingerprint } from "../model/evidence";
import { taskStarters } from "./starters";

function reviewed() {
  const project = createStarterProject();
  project.review = {
    ...emptyReview(),
    brief: {
      targetUser: "Wildlife researchers",
      problem: "",
      outcome: "",
      scenario: "Night monitoring at feeding stations",
      constraints: "Runs a week on batteries",
      reviewQuestion: "Is the thermal range sufficient at 12 meters?",
    },
    requirements: [
      {
        id: "req-1",
        text: "Survives overnight rain",
        verification: "IP65 enclosure test",
        itemIds: [],
        connectionIds: [],
      },
    ],
    assumptions: [
      {
        id: "asm-1",
        text: "Thermal sensor detects a fox at 12 m",
        status: "assumed",
        evidence: "",
        requirementIds: ["req-1"],
        itemIds: [],
        connectionIds: [],
      },
      {
        id: "asm-2",
        text: "Battery lasts one week",
        status: "documented",
        evidence: "Vendor datasheet runtime at 25 °C",
        requirementIds: [],
        itemIds: [],
        connectionIds: [],
      },
      {
        id: "asm-3",
        text: "Recorded snapshot stays current",
        status: "documented",
        evidence: "Snapshot recorded after review",
        evidenceSnapshot: "",
        requirementIds: [],
        itemIds: [],
        connectionIds: [],
      },
    ],
  };
  project.review.assumptions[2].evidenceSnapshot = evidenceFingerprint(
    project,
    project.review.assumptions[2],
  );
  return project;
}

describe("task starters", () => {
  it("suggests completing the actual missing brief fields", () => {
    const [starter] = taskStarters(reviewed());
    expect(starter).toMatchObject({ label: "Complete the brief" });
    expect(starter.prompt).toContain("set_review");
  });

  it("names assumptions without evidence and documented ones lacking snapshots", () => {
    const starters = taskStarters(reviewed());
    const gaps = starters.find(({ label }) => label === "Close evidence gaps");
    expect(gaps?.prompt).toContain('"asm-1"');
    expect(gaps?.prompt).toContain('at most "documented"');
    const recording = starters.find(
      ({ label }) => label === "Plan evidence recording",
    );
    expect(recording?.prompt).toContain('"asm-2"');
    expect(recording?.prompt).not.toContain('"asm-3"');
    expect(recording?.prompt).toContain("do not fabricate evidence");
  });

  it("tells the review story from actual checks and interface assessments", () => {
    const project = reviewed();
    const lidar = project.items[0];
    project.connections.push({
      id: "edge-1",
      source: lidar.id,
      target: project.items[1].id,
      kind: "data",
      label: "Extra link",
      arrow: true,
      color: "#8499AB",
    });
    const story = taskStarters(project).find(
      ({ label }) => label === "Tell the review story",
    );
    expect(story?.prompt).toContain("1 requirements");
    expect(story?.prompt).toContain("1 assumed, 2 documented");
    // The story includes the interface assessment summary for this concept's
    // actual links, whatever states the shared check reports for them.
    expect(story?.prompt).toContain("interface declarations");
    expect(story?.prompt).toContain(
      'answer the review question: "Is the thermal range sufficient at 12 meters?"',
    );
  });

  it("asks for a review question when the brief has none and skips empty sections", () => {
    const starters = taskStarters(createProject());
    expect(starters).toHaveLength(2);
    expect(starters[0].label).toBe("Complete the brief");
    expect(starters[0].prompt).toContain(
      "target user, problem, outcome, scenario, constraints, review question",
    );
    expect(starters[1].prompt).toContain(
      "suggest the sharpest review question",
    );
    expect(starters[1].prompt).not.toContain("interface");
  });

  it("does not suggest evidence starters once every assumption is covered", () => {
    const project = createStarterProject();
    project.review = {
      ...emptyReview(),
      brief: {
        targetUser: "Commuters",
        problem: "Dark rural roads",
        outcome: "Earlier hazard detection",
        scenario: "Night commute",
        constraints: "Bike-power budget",
        reviewQuestion: "Is 30 m detection enough?",
      },
      requirements: [],
      assumptions: [
        {
          id: "asm-done",
          text: "Sensor draws under 2 W",
          status: "documented",
          evidence: "Bench measurement log",
          requirementIds: [],
          itemIds: [],
          connectionIds: [],
        },
      ],
    };
    project.review.assumptions[0].evidenceSnapshot = evidenceFingerprint(
      project,
      project.review.assumptions[0],
    );
    const labels = taskStarters(project).map(({ label }) => label);
    expect(labels).toEqual(["Tell the review story"]);
  });
});
