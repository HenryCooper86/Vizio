import { expect, it } from "vitest";
import { createTemplate } from "./templates";
import { parseProject } from "./schema";
import { runChecks } from "../editor/checks";
import { hostMounts } from "../assets/interactions";

it("builds a guided tour that exercises every capability", () => {
  const tour = createTemplate("tour");
  const project = parseProject(JSON.parse(JSON.stringify(tour)));
  expect(project.vehicle?.asset).toBe("car");
  // Mounted sensors derive their placement from real car mounts.
  const mounted = project.items.filter(
    (i) => i.kind === "component" && i.mount,
  );
  expect(mounted.map((i) => i.kind === "component" && i.asset)).toEqual([
    "lidar",
    "camera",
    "thermal",
  ]);
  const camera = mounted[1];
  expect(
    camera.kind === "component" &&
      hostMounts(project.vehicle!).some(
        (m) => m.id === camera.mount!.mountId && m.accepts.includes("camera"),
      ),
  ).toBe(true);
  // Typed wiring with mediums and ports survives validation.
  const powered = project.connections.filter((c) => c.kind === "power");
  expect(powered.every((c) => c.technology === "12 V DC")).toBe(true);
  expect(
    project.connections.some(
      (c) => c.kind === "data" && c.technology === "MIPI CSI-2" && c.sourcePort === "video",
    ),
  ).toBe(true);
  // The advisory panel demonstrates itself: GNSS unpowered, lidar unwired.
  const findings = runChecks(project);
  expect(findings.some((f) => f.id.startsWith("power:"))).toBe(true);
  expect(findings.some((f) => f.id.startsWith("output:"))).toBe(true);
  // Saved showcase scenes with a narrated hero caption.
  expect(project.presentation?.scenes).toHaveLength(3);
  expect(project.presentation?.scenes[0].caption).toContain("tour concept");
});
