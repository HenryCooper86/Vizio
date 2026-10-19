import { expect, it } from "vitest";
import { createTemplate } from "../model/templates";
import { createProject, makeComponent } from "../model/projects";
import { reviewHtml, reviewMarkdown, reviewSections } from "./review";
import { createBehaviorModel } from "../behavior/model";
import { revisionDiff } from "../model/diff";
import { PORTS } from "../assets/interactions";
import { emptyReview, type ReviewDecision } from "../model/review";
import type { ComponentAsset } from "../model/types";

it("exports the helmet outcome, linked parts, evidence and unallocated requirements", () => {
  const p = createTemplate("helmet");
  const text = reviewMarkdown(p);
  expect(text).toContain(
    "Record ride footage that the rider can retrieve afterward.",
  );
  expect(text).toContain("Micro camera");
  expect(text).toContain("processing, storage, recording controls");
  expect(text).toContain("unknown");
  expect(text).toContain("Generic camera illustration");
  expect(text).toContain(p.id);
  expect(text).toContain(p.updatedAt);
});
it("reports disabled check packs instead of implying a clean engineering review", () => {
  const p = createTemplate("helmet");
  p.advisories = {
    disabledPacks: ["power", "wiring", "assembly"],
    mipiMaxLength: 2,
  };
  const text = reviewMarkdown(p);
  expect(text).toContain("Disabled packs: power, wiring, assembly");
  expect(text).toContain("2 m");
  expect(text).toMatch(/not.*certif/i);
});
it("produces a standalone report with a concept drawing and escapes hostile project text", () => {
  const p = createTemplate("helmet");
  p.name = '<img src=x onerror="alert(1)">';
  p.review!.brief.problem = "<script>alert(1)</script>";
  const html = reviewHtml(p);
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.querySelectorAll("script")).toHaveLength(0);
  expect(doc.querySelectorAll("[onerror]")).toHaveLength(0);
  expect(
    doc.querySelector('img[alt="2D concept layout"]')?.getAttribute("src"),
  ).toMatch(/^data:image\/svg\+xml/);
  expect(doc.body.textContent).toContain("<script>alert(1)</script>");
  expect(doc.body.textContent).toContain("Micro camera");
  expect(reviewMarkdown(p)).not.toContain("<script>");
});
it("keeps missing briefs visible in reports for old projects", () => {
  const text = reviewMarkdown(createProject());
  expect(text).toContain("Not specified");
  expect(text).toContain("No requirements recorded");
  expect(text).toContain("No assumptions recorded");
});
it("escapes hostile behavior model text in the HTML report", () => {
  const p = createTemplate("helmet");
  const model = createBehaviorModel("response");
  model.name = "<script>alert(1)</script>";
  model.description = '<img src=x onerror="alert(1)">';
  p.behavior = { models: [model] };
  const html = reviewHtml(p);
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.querySelectorAll("script")).toHaveLength(0);
  expect(doc.querySelectorAll("[onerror]")).toHaveLength(0);
  expect(doc.body.textContent).toContain("<script>alert(1)</script>");
  expect(reviewMarkdown(p)).not.toContain("<script>");
});

it("distinguishes estimated physical properties from declared mass and explicit zero overrides", () => {
  const project = createProject("Physical assumptions");
  project.vehicle!.locked = false;
  project.vehicle!.physical = {
    body: "dynamic",
    materialPreset: { id: "aluminium", version: 1 },
    volumeM3: 0.002,
  };
  const physical = () => Object.fromEntries(
    reviewSections(project).find((section) => section.title === "Declared hardware and physical profiles")!.entries[0].details,
  );
  const estimated = physical();
  expect(estimated["Total rigid-body mass (kg, including mounted components)"]).toMatch(/^5\.4\b.*estimate/);
  expect(estimated["Friction coefficient"]).toMatch(/^0\.4\b.*preset estimate/);
  expect(estimated["Physical material preset"]).toMatch(/Aluminium.*v1.*illustrative/);
  project.vehicle!.physical.massKg = 12;
  project.vehicle!.physical.friction = 0;
  project.vehicle!.physical.restitution = 0;
  const declared = physical();
  expect(declared["Total rigid-body mass (kg, including mounted components)"]).toMatch(/^12\b.*declared/);
  expect(declared["Friction coefficient"]).toMatch(/^0\b.*manual/);
  expect(declared.Restitution).toMatch(/^0\b.*manual/);
  delete project.vehicle!.physical.massKg;
  delete project.vehicle!.physical.volumeM3;
  expect(physical()["Total rigid-body mass (kg, including mounted components)"]).toMatch(/^Unknown/);
});

function decision(question: string): ReviewDecision {
  return {
    id: "d1",
    question,
    owner: "Ada",
    rationale: "Helmet mount keeps the rider's hands free.",
    nextAction: "Order the side bracket and re-check mass.",
    requirementIds: [],
    itemIds: [],
    connectionIds: [],
    criteria: [
      { id: "c1", label: "Mass" },
      { id: "c2", label: "Coverage" },
    ],
    alternatives: [
      {
        id: "a1",
        label: "Side mount",
        description: "Camera near the left temple.",
        evidence: "Photo of the cardboard prototype.",
        values: { c1: "18 g", c2: "" },
      },
      {
        id: "a2",
        label: "Top mount",
        description: "Camera on the crown.",
        evidence: "",
        values: {},
      },
    ],
    selectedAlternativeId: "a1",
  };
}

it("reports functions, decision owners and alternatives with unknown cells", () => {
  const p = createTemplate("helmet");
  const component = p.items.find((i) => i.kind === "component")!;
  p.review!.functions = [
    {
      id: "fn1",
      name: "Record ride footage",
      input: "Rider starts and stops capture",
      action: "Encode the camera stream to a file",
      output: "A retrievable video file",
      requirementIds: [p.review!.requirements[0].id],
      itemIds: [component.id],
      connectionIds: [],
    },
  ];
  p.review!.decisions = [
    decision("Where should the camera sit?"),
    {
      id: "d2",
      question: "Keep the radar in this build?",
      owner: "",
      rationale: "",
      nextAction: "Wait for a requirement that needs it.",
      requirementIds: [],
      itemIds: [],
      connectionIds: [],
      criteria: [],
      alternatives: [
        {
          id: "b1",
          label: "Leave it out",
          description: "",
          evidence: "",
          values: {},
        },
      ],
    },
  ];
  p.review!.assumptions[0].copiedFrom = {
    projectId: "source-concept-7",
    recordId: "record-41",
    status: "verified",
  };
  p.review!.report = { author: "Ada Lovelace", recipient: "Grid team" };
  const text = reviewMarkdown(p);
  expect(text).toContain("Encode the camera stream to a file");
  expect(text).toContain("A retrievable video file");
  expect(text).toContain("Where should the camera sit?");
  expect(text).toContain("Owner: Ada");
  expect(text).toContain("Order the side bracket and re-check mass.");
  expect(text).toContain("Selected alternative: Side mount");
  expect(text).toContain("Coverage: Unknown");
  expect(text).toContain("Mass: 18 g");
  expect(text).toContain("None selected");
  expect(text).toContain("Prepared by: Ada Lovelace");
  expect(text).toContain("For: Grid team");
  expect(text).toContain("source-concept-7");
  expect(text).toContain("record-41");
  // Copied source status is provenance; the assumption stays locally unknown.
  expect(text).toContain("status at the source: verified");
  expect(text).toContain("Evidence status: unknown");
});

it("embeds the categorized change summary against the selected baseline", () => {
  const before = createTemplate("helmet");
  const after = structuredClone(before);
  const added = makeComponent("lidar", { x: 460, y: 140 });
  after.items.push(added);
  after.review!.brief.problem = "Sharper problem statement.";
  const text = reviewMarkdown(after, {
    baseline: {
      id: "rev-1",
      label: "Kickoff review",
      createdAt: "2026-09-30T09:15:00.000Z",
      diff: revisionDiff(before, after),
    },
  });
  expect(text).toContain(
    "Baseline: Kickoff review (saved 2026-09-30T09:15:00.000Z)",
  );
  expect(text).toContain("Changes since baseline “Kickoff review”");
  expect(text).toContain(`Components added: ${added.label}`);
  expect(text).toContain("Design changes since baseline");
  expect(text).toContain(`Added ${added.label}.`);
  expect(text).toContain("Review record changes since baseline");
  expect(text).toContain("Concept brief: problem changed.");
  expect(reviewMarkdown(after)).toContain("Baseline: None — current concept only");
  const html = reviewHtml(after, null, {
    baseline: {
      id: "rev-1",
      label: "Kickoff review",
      createdAt: "2026-09-30T09:15:00.000Z",
      diff: revisionDiff(before, after),
    },
  });
  expect(
    new DOMParser()
      .parseFromString(html, "text/html")
      .body.textContent!.includes(`Components added: ${added.label}`),
  ).toBe(true);
});

it("lists declared logical assembly boundaries with their catalog ports", () => {
  const p = createTemplate("helmet");
  const asset = Object.keys(PORTS).find((a) => a !== "custom") as ComponentAsset;
  const member = makeComponent(asset, { x: 300, y: 200 });
  p.items.push(member);
  const port = PORTS[asset][0];
  p.assemblies = [
    {
      id: "asm1",
      name: "Vision stack",
      itemIds: [member.id],
      ports: [
        {
          id: "bp1",
          label: "Main power in",
          itemId: member.id,
          portId: port.id,
        },
        {
          id: "bp2",
          label: "Legacy bus",
          itemId: member.id,
          portId: "gone-port",
        },
      ],
    },
  ];
  const boundary = reviewSections(p)
    .find((section) => section.title === "Logical assembly boundaries")!
    .entries.find((entry) => entry.heading === "Boundary 1: Vision stack")!;
  const details = Object.fromEntries(boundary.details);
  expect(details["Member hardware"]).toContain(member.label);
  expect(details["Boundary port: Main power in"]).toContain(
    `${port.label} (${port.direction} ${port.kind})`,
  );
  expect(details["Boundary port: Legacy bus"]).toContain(
    "unresolved catalog port (gone-port)",
  );
  expect(reviewMarkdown(createProject("Empty boundaries"))).toContain(
    "No assembly boundaries declared",
  );
});

it("escapes hostile planning records, boundaries and metadata in exports", () => {
  const p = createProject("Hostile report");
  p.review = emptyReview();
  p.review.functions = [
    {
      id: "f1",
      name: '<img src=x onerror="alert(1)">',
      input: "<script>alert(1)</script>",
      action: "",
      output: "",
      requirementIds: [],
      itemIds: [],
      connectionIds: [],
    },
  ];
  p.review!.decisions = [
    {
      ...decision("<script>alert(1)</script>"),
      owner: '<img src=y onerror="alert(2)">',
      criteria: [{ id: "c1", label: "<script>c</script>" }],
      alternatives: [
        {
          id: "a1",
          label: '<img src=z onerror="alert(3)">',
          description: "",
          evidence: "",
          values: { c1: "<script>v</script>" },
        },
      ],
    },
  ];
  p.review!.report = {
    author: '<script>a</script>',
    recipient: '<img src=w onerror="alert(4)">',
  };
  p.assemblies = [
    {
      id: "a",
      name: "<script>asm</script>",
      itemIds: [],
      ports: [
        {
          id: "bp",
          label: '<img src=q onerror="alert(5)">',
          itemId: "missing-item",
          portId: "gone",
        },
      ],
    },
  ];
  const baseline = {
    id: "r",
    label: "<script>b</script>",
    createdAt: "2026-09-30T09:15:00.000Z",
    diff: revisionDiff(p, p),
  };
  const html = reviewHtml(p, null, { baseline });
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.querySelectorAll("script")).toHaveLength(0);
  expect(doc.querySelectorAll("[onerror]")).toHaveLength(0);
  expect(doc.body.textContent).toContain("<script>alert(1)</script>");
  expect(doc.body.textContent).toContain("<script>asm</script>");
  const md = reviewMarkdown(p, { baseline });
  expect(md).not.toContain("<script>");
  // Detail labels (criterion and boundary-port names) escape at rendering.
  expect(md).not.toContain("<img");
  expect(md).toContain("Boundary port: &lt;img");
  expect(md).toContain("&lt;script&gt;c&lt;/script&gt;: &lt;script&gt;v&lt;/script&gt;");
});
it("embeds only the selected figures in HTML and Markdown", () => {
  const p = createTemplate("helmet");
  const png = "data:image/png;base64,QUJD";
  const html = reviewHtml(p, null, { includeDrawing: false, image3d: png });
  const doc = new DOMParser().parseFromString(html, "text/html");
  expect(doc.querySelector('img[alt="2D concept layout"]')).toBeNull();
  expect(doc.querySelector('img[alt="Current 3D view"]')?.getAttribute("src")).toBe(png);
  const textOnly = reviewMarkdown(p, { includeDrawing: false, image3d: png });
  expect(textOnly).toContain("![Current 3D view](data:image/png;base64,QUJD)");
  expect(textOnly).not.toContain("![2D concept layout]");
  const withDrawing = reviewMarkdown(p);
  expect(withDrawing).toContain("![2D concept layout](data:image/svg+xml");
  expect(withDrawing).not.toContain("![Current 3D view]");
});
