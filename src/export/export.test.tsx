import { it, expect } from "vitest";
import {
  projectSvg,
  pngDimensions,
  safeFilename,
  summaryMarkdown,
} from "./export";
import {
  createProject,
  createStarterProject,
  makeNote,
  makeComponent,
} from "../model/projects";
import { createTemplate } from "../model/templates";
it("serializes the drawing without editor controls or invalid coordinates", () => {
  const s = projectSvg(createStarterProject());
  expect(s).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(s).not.toMatch(/NaN|Infinity|foreignObject|data-selection/);
  const doc = new DOMParser().parseFromString(s, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(
    doc.documentElement
      .getAttribute("viewBox")
      ?.split(" ")
      .map(Number)
      .every(Number.isFinite),
  ).toBe(true);
});
it("exports empty concepts and escapes text", () => {
  const p = createProject();
  p.vehicle = null;
  expect(projectSvg(p)).toContain('viewBox="0 0 800 600"');
  p.items = [{ ...makeNote({ x: 0, y: 0 }), text: "<hello> & goodbye" }];
  expect(projectSvg(p)).toContain("&lt;hello&gt; &amp;");
});
it("includes rotated shapes, long notes and coverage in export bounds", () => {
  const p = createProject();
  p.vehicle = null;
  p.items = [
    {
      ...makeComponent("lidar", { x: 0, y: 0 }),
      rotation: 45,
      coverage: { visible: true, radius: 1000, angle: 360 },
    },
    { ...makeNote({ x: 1200, y: 0 }), text: "LongWord".repeat(100) },
  ];
  const s = projectSvg(p),
    doc = new DOMParser().parseFromString(s, "image/svg+xml"),
    [x, y, w, h] = doc.documentElement
      .getAttribute("viewBox")!
      .split(" ")
      .map(Number);
  expect(x).toBeLessThan(-900);
  expect(y).toBeLessThan(-900);
  expect(x + w).toBeGreaterThan(1430);
  expect(h).toBeGreaterThan(2000);
});
it("limits raster size and creates safe portable filenames", () => {
  expect(pngDimensions(200000, 500)).toEqual({ width: 2400, height: 6 });
  expect(pngDimensions(1, 100000).width).toBe(1);
  expect(safeFilename("../My: concept /")).toBe("My-concept");
});

it.each([8, 40, 59, 100])(
  "contains every note baseline in export bounds at width %i",
  (width) => {
    const p = createProject();
    p.vehicle = null;
    p.items = [{ ...makeNote({ x: 0, y: 0 }), width, text: "x".repeat(100) }];
    const doc = new DOMParser().parseFromString(projectSvg(p), "image/svg+xml");
    const [, y, , height] = doc.documentElement
      .getAttribute("viewBox")!
      .split(" ")
      .map(Number);
    const lines = doc.querySelectorAll("tspan").length;
    expect(48 + (lines - 1) * 18 + 4).toBeLessThanOrEqual(y + height);
  },
);
it("summarizes components, mounts, and wiring as Markdown", () => {
  const p = createTemplate("helmet");
  const markdown = summaryMarkdown(p);
  expect(markdown).toContain(`# ${p.name}`);
  expect(markdown).toContain("Illustrative — not an engineering design.");
  expect(markdown).toContain("| Micro camera | Micro camera | Motorcycle helmet · Front |");
  expect(markdown).toContain("| power | 12 V DC |");
  expect(markdown).toContain("Free placement");
  const unwired = createProject();
  const markdown2 = summaryMarkdown(unwired);
  expect(markdown2).toContain("| — | — | — | — | — |");
});
