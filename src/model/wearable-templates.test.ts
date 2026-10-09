import { expect, it } from "vitest";
import { createTemplate } from "./templates";
import { parseProject } from "./schema";
import { makeComponent, createProject } from "./projects";
import { poseFor } from "../spatial/layout";
it.each(["helmet", "cyclehelmet"] as const)(
  "creates a wearable %s layout with compact sensors and no vehicle",
  (id) => {
    const p = createTemplate(id);
    expect(p.vehicle).toBeNull();
    expect(
      p.items.some((i) => i.kind === "component" && i.asset === "microcamera"),
    ).toBe(true);
    expect(
      p.items.some((i) => i.kind === "component" && i.asset === "camera"),
    ).toBe(false);
    expect(parseProject(p)).toEqual(p);
    expect(new Set(p.items.map((i) => i.id)).size).toBe(p.items.length);
  },
);
it("uses compact hardware for new drone concepts", () => {
  const p = createTemplate("delivery");
  expect(
    p.items.some(
      (i) => i.kind === "component" && i.asset === "flightcontroller",
    ),
  ).toBe(true);
  expect(
    p.items.some((i) => i.kind === "component" && i.asset === "microcamera"),
  ).toBe(true);
});
it("places new wearable hardware on the ground when there is no vehicle and preserves saved poses", () => {
  const p = createProject();
  p.vehicle = null;
  const helmet = makeComponent("motorcyclehelmet", { x: 0, y: 0 });
  expect(poseFor(helmet, p).y).toBeCloseTo(0.145);
  const posed = {
    ...helmet,
    pose3d: { x: 1, y: 2, z: 3, rx: 0, ry: 0, rz: 0, scale: 2 },
  };
  expect(poseFor(posed, p)).toEqual(posed.pose3d);
});
