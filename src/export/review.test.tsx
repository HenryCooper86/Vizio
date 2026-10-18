import { expect, it } from "vitest";
import { createTemplate } from "../model/templates";
import { createProject } from "../model/projects";
import { reviewHtml, reviewMarkdown } from "./review";
import { createBehaviorModel } from "../behavior/model";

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
