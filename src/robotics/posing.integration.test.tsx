import { expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createProject, makeComponent } from "../model/projects";
import { applyCommand } from "../editor/commands";
import { parseProject } from "../model/schema";
import { revisionDiff } from "../model/diff";
import { createRevisionRepository } from "../storage/revisions";
import { buildConceptBundle, parseConceptBundle } from "../export/bundle";
import { encodeShareLink, decodeShareFragment } from "../export/share";
import { projectSvg } from "../export/export";
import { reviewSections } from "../export/review";
import { robotLocalBounds } from "./projection";
it("round-trips a posed mounted robot and reports its joint changes without creating extra components", async () => {
  const p = createProject("Posed assembly"),
    r = makeComponent("humanoid", { x: 100, y: 100 }),
    hand = makeComponent("robotichand", { x: 0, y: 0 });
  p.vehicle = null;
  p.items = [r, hand];
  r.pose3d = { x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  const bound = applyCommand(p, {
      type: "mount",
      id: hand.id,
      hostId: r.id,
      mountId: "left-wrist",
    }),
    posed = applyCommand(bound, {
      type: "setRobotJoint",
      id: r.id,
      controlId: "left-shoulder.roll",
      value: 70,
    });
  const bundle = await buildConceptBundle(posed, {
      load: async () => {
        throw Error("No uploads");
      },
    }),
    link = await encodeShareLink(posed, "https://vizio.example/"),
    repository = createRevisionRepository(new IDBFactory()),
    revision = await repository.save(posed, "Raised arm");
  for (const restored of [
    parseProject(JSON.parse(JSON.stringify(posed))),
    parseConceptBundle(JSON.stringify(bundle.bundle)).project,
    await decodeShareFragment(link.slice(link.indexOf("#"))),
    (await repository.load(posed.id, revision.id)).project,
  ])
    expect(restored.items).toEqual(posed.items);
  const svg = projectSvg(posed);
  expect(svg).toContain("data-robot-part-id");
  expect(svg).not.toContain("data-robot-controls");
  expect(svg).not.toContain("aria-selected");
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml"),
    vb = doc.documentElement.getAttribute("viewBox")!.split(" ").map(Number),
    robot = posed.items[0];
  if (robot.kind !== "component") throw Error();
  const b = robotLocalBounds(robot)!;
  expect(robot.x + b.x).toBeGreaterThanOrEqual(vb[0]);
  expect(robot.x + b.x + b.width).toBeLessThanOrEqual(vb[0] + vb[2]);
  const diff = revisionDiff(bound, posed);
  expect(diff.poseChanges).toHaveLength(1);
  expect(diff.poseChanges[0].summary).toContain("Shoulder roll");
  expect(diff.changes).toContainEqual(
    expect.objectContaining({
      category: "layout",
      text: expect.stringContaining("Shoulder roll: 70°"),
    }),
  );
  expect(diff.addedComponents).toEqual([]);
  expect(JSON.stringify(reviewSections(posed))).toContain("Shoulder roll: 70°");
  expect(revisionDiff(posed, posed).poseChanges).toEqual([]);
  expect(revisionDiff(posed, bound).poseChanges[0].summary).toContain(
    "Neutral pose",
  );
  expect(revisionDiff(posed, bound).changes).toContainEqual(
    expect.objectContaining({
      category: "layout",
      text: expect.stringContaining("Neutral pose"),
    }),
  );
});
