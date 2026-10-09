import { it, expect } from "vitest";
import { projectSvg, pngDimensions, safeFilename } from "./export";
import {
  createProject,
  createStarterProject,
  makeNote,
  makeComponent,
} from "../model/projects";
it("exports standalone SVG without editor controls or external resources", () => {
  const s = projectSvg(createStarterProject());
  expect(s).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(s).not.toMatch(/NaN|Infinity|foreignObject|data-selection|<image/);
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
