import { describe, expect, it } from "vitest";
import * as T from "three";
import { findCollisions, TOUCH_TOLERANCE } from "./collisions";
import { createProject, makeComponent, makeNote } from "../model/projects";
import { componentModel, vehicleModel } from "./models";
import { robotAssembly } from "../robotics/registry";
import { applyRobotPose } from "./roboticsParts";
import { poseFor } from "./layout";
import type { CollisionFinding } from "./collisions";
import type {
  ComponentAsset,
  ComponentItem,
  Pose3D,
  Project,
  VehicleItem,
} from "../model/types";

const rad = T.MathUtils.degToRad;

/** Order-insensitive pair labels: item ids are random, so ids sort findings. */
const pairLabel = (f: CollisionFinding) =>
  [f.a.label, f.b.label].sort().join(" <-> ");
const pairLabels = (findings: readonly CollisionFinding[]) =>
  findings.map(pairLabel).sort();

const POSE = (x = 0, y = 0, z = 0, ry = 0, scale = 1): Pose3D => ({
  x,
  y,
  z,
  rx: 0,
  ry,
  rz: 0,
  scale,
});

function itemAt(
  asset: ComponentAsset,
  pose: Pose3D,
  label?: string,
): ComponentItem {
  const item = makeComponent(asset, { x: 0, y: 0 });
  item.pose3d = pose;
  if (label) item.label = label;
  return item;
}

function projectOf(...items: ComponentItem[]): Project {
  const project = createProject();
  project.vehicle = null;
  project.items = items;
  return project;
}

/** Mirrors stage.update: model, itemId tags, robot pose, item pose. */
function itemRoot(
  item: VehicleItem | ComponentItem,
  project: Project,
): T.Group {
  const object = new T.Group();
  const style = project.visualStyle ?? "realistic";
  object.add(
    item.kind === "vehicle"
      ? vehicleModel(item.asset, item.color, style)
      : componentModel(item.asset, item.color, style),
  );
  object.traverse((o) => {
    o.userData.itemId = item.id;
  });
  if (item.kind === "component") {
    const rig = robotAssembly(item.asset);
    if (rig) applyRobotPose(object, rig, item.articulation);
  }
  const p = item.pose3d ?? poseFor(item, project);
  object.position.set(p.x, p.y, p.z);
  object.rotation.set(rad(p.rx), rad(p.ry), rad(p.rz));
  object.scale.setScalar(p.scale);
  return object;
}

function rootsOf(project: Project) {
  const roots = new Map<string, T.Object3D>();
  const items: (VehicleItem | ComponentItem)[] = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items.filter((i): i is ComponentItem => i.kind === "component"),
  ];
  for (const item of items) roots.set(item.id, itemRoot(item, project));
  return roots;
}

/** Synthetic geometry: a posed root of plain boxes, as an item's scene graph. */
function posedRoot(pose: Pose3D, ...children: T.Object3D[]) {
  const root = new T.Group();
  root.add(...children);
  root.position.set(pose.x, pose.y, pose.z);
  root.rotation.set(rad(pose.rx), rad(pose.ry), rad(pose.rz));
  root.scale.setScalar(pose.scale);
  return root;
}

function box(
  size: [number, number, number],
  position: [number, number, number],
  rotY = 0,
) {
  const mesh = new T.Mesh(new T.BoxGeometry(size[0], size[1], size[2]));
  mesh.position.set(...position);
  mesh.rotation.y = rad(rotY);
  return mesh;
}

describe("findCollisions", () => {
  it("reports overlapping items and stays quiet when they separate", () => {
    const a = itemAt("battery", POSE(), "Probe A");
    const b = itemAt("battery", POSE(), "Probe B");
    const project = projectOf(a, b);
    const boxA = posedRoot(POSE(), box([0.2, 0.2, 0.2], [0, 0, 0]));
    const boxB = (offset: number) =>
      posedRoot(POSE(offset, 0, 0), box([0.2, 0.2, 0.2], [0, 0, 0]));
    expect(
      pairLabels(
        findCollisions(
          project,
          new Map([
            [a.id, boxA],
            [b.id, boxB(0)],
          ]),
        ),
      ),
    ).toEqual(["Probe A <-> Probe B"]);
    expect(
      findCollisions(
        project,
        new Map([
          [a.id, boxA],
          [b.id, boxB(1)],
        ]),
      ),
    ).toEqual([]);
  });

  it("treats faces within the touch tolerance as touching, not colliding", () => {
    const a = itemAt("battery", POSE(), "Probe A");
    const b = itemAt("battery", POSE(), "Probe B");
    const project = projectOf(a, b);
    const roots = (penetration: number) =>
      new Map([
        [a.id, posedRoot(POSE(), box([0.2, 0.2, 0.2], [0, 0, 0]))],
        // Half sizes are 0.1, so the face gap is 0.2 - offset.
        [
          b.id,
          posedRoot(
            POSE(0.2 - penetration, 0, 0),
            box([0.2, 0.2, 0.2], [0, 0, 0]),
          ),
        ],
      ]);
    expect(findCollisions(project, roots(0))).toEqual([]);
    expect(findCollisions(project, roots(-1e-5))).toEqual([]);
    expect(findCollisions(project, roots(2e-5))).toEqual([]);
    expect(
      pairLabels(findCollisions(project, roots(5 * TOUCH_TOLERANCE))),
    ).toEqual(["Probe A <-> Probe B"]);
  });

  it("separates rotated boxes whose world AABBs still overlap", () => {
    const a = itemAt("battery", POSE(), "Bar A");
    const b = itemAt("battery", POSE(), "Bar B");
    const project = projectOf(a, b);
    // Two parallel 45° bars offset along their shared normal by 0.3 m: the
    // axis-aligned bounds still overlap, the oriented bounds are 0.2 m apart.
    const rootA = posedRoot(POSE(), box([0.8, 0.1, 0.1], [0, 0, 0], 45));
    const rootB = (offset: number) =>
      posedRoot(
        POSE(),
        box([0.8, 0.1, 0.1], [0.707 * offset, 0, 0.707 * offset], 45),
      );
    const near = new Map([
      [a.id, rootA],
      [b.id, rootB(0.3)],
    ]);
    // Broad-phase premise: the axis-aligned bounds really do overlap.
    expect(
      new T.Box3()
        .setFromObject(rootA)
        .intersectsBox(new T.Box3().setFromObject(rootB(0.3))),
    ).toBe(true);
    expect(findCollisions(project, near)).toEqual([]);
    // Slid along the normal until the bars interleave: a real finding.
    const crossing = new Map([
      [a.id, rootA],
      [b.id, rootB(0.05)],
    ]);
    expect(pairLabels(findCollisions(project, crossing))).toEqual([
      "Bar A <-> Bar B",
    ]);
  });

  it("composes mesh, part, and item transforms, including uniform scale", () => {
    const rod = itemAt("battery", POSE(), "Rod");
    const cube = itemAt("battery", POSE(), "Cube");
    const scaled = itemAt("battery", POSE(0.5, 0, 0, 0, 5), "Scaled");
    const project = projectOf(rod, cube, scaled);
    // Mesh rotated 30° inside a root rotated 90°: the rod points 120° from +X,
    // so a cube collides at 0.8 m along that direction only if both transforms
    // compose exactly.
    const rodRoot = posedRoot(
      POSE(0, 0, 0, 90),
      box([2, 0.1, 0.1], [0, 0, 0], 30),
    );
    const cubeAt = (distance: number) =>
      posedRoot(
        POSE(-0.5 * distance, 0, -Math.sin(rad(120)) * distance),
        box([0.2, 0.2, 0.2], [0, 0, 0]),
      );
    expect(
      pairLabels(
        findCollisions(
          project,
          new Map([
            [rod.id, rodRoot],
            [cube.id, cubeAt(0.8)],
          ]),
        ),
      ),
    ).toEqual(["Cube <-> Rod"]);
    expect(
      findCollisions(
        project,
        new Map([
          [rod.id, rodRoot],
          [cube.id, cubeAt(1.4)],
        ]),
      ),
    ).toEqual([]);
    // Uniform item scale closes a 0.1 m gap: the half size grows 0.1 to 0.5.
    expect(
      pairLabels(
        findCollisions(
          project,
          new Map([
            [rod.id, posedRoot(POSE(), box([0.2, 0.2, 0.2], [0, 0, 0]))],
            [
              scaled.id,
              posedRoot(POSE(0.5, 0, 0, 0, 5), box([0.2, 0.2, 0.2], [0, 0, 0])),
            ],
          ]),
        ),
      ),
    ).toEqual(["Rod <-> Scaled"]);
  });

  it("falls back to a conservative world AABB for sheared mesh transforms", () => {
    const a = itemAt("battery", POSE(), "Sheared");
    const b = itemAt("battery", POSE(), "Cube");
    const project = projectOf(a, b);
    // Shear x by 0.6*y: at y=0.3 the box spans x in [0.08, 0.28], while its
    // world AABB spans [-0.28, 0.28]. The cube sits in the AABB-only region,
    // so approximate bounds must report rather than silently miss.
    const sheared = new T.Mesh(new T.BoxGeometry(0.2, 0.6, 0.2));
    sheared.matrixAutoUpdate = false;
    sheared.matrix.set(1, 0.6, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    sheared.matrixWorldNeedsUpdate = true;
    const rootA = posedRoot(POSE(), sheared);
    const cube = posedRoot(
      POSE(-0.15, 0.3, 0),
      box([0.1, 0.1, 0.1], [0, 0, 0]),
    );
    expect(
      pairLabels(
        findCollisions(
          project,
          new Map([
            [a.id, rootA],
            [b.id, cube],
          ]),
        ),
      ),
    ).toEqual(["Cube <-> Sheared"]);
    expect(
      findCollisions(
        project,
        new Map([
          [a.id, rootA],
          [b.id, posedRoot(POSE(2, 0.3, 0), box([0.1, 0.1, 0.1], [0, 0, 0]))],
        ]),
      ),
    ).toEqual([]);
  });

  it("checks robot self-collisions for non-adjacent parts only", () => {
    const robot = itemAt("humanoid", POSE(), "Humanoid robot");
    const project = projectOf(robot);
    const link = (partId: string, name: string, mesh: T.Object3D) => {
      const group = new T.Group();
      group.name = name;
      group.userData.robotPartId = partId;
      mesh.userData.robotPartId = partId;
      group.add(mesh);
      return group;
    };
    const torso = box([0.3, 0.5, 0.2], [0, 0, 0]);
    const root = posedRoot(
      POSE(),
      link("torso", "Torso", torso),
      // Pelvis and head are direct children of the torso: joints, not findings.
      link("pelvis", "Pelvis", box([0.2, 0.2, 0.2], [0, -0.2, 0])),
      link("head", "Head", box([0.2, 0.2, 0.2], [0, 0.3, 0])),
      // The thigh hangs from the pelvis, two joints from the torso.
      link(
        "left-thigh",
        "Left thigh",
        box([0.15, 0.3, 0.15], [0.15, -0.2, 0], 20),
      ),
      // A second mesh inside the torso link is internal to one semantic part.
      link("torso", "Torso", box([0.1, 0.1, 0.1], [0, 0, 0])),
      // Unknown to the rig: still checked, labeled from the named link.
      link(
        "custom-widget",
        "Custom widget",
        box([0.1, 0.1, 0.1], [0, 0, 0.08]),
      ),
    );
    const findings = findCollisions(project, new Map([[robot.id, root]]));
    expect(pairLabels(findings)).toEqual([
      "Humanoid robot · Custom widget <-> Humanoid robot · Torso",
      "Humanoid robot · Left thigh <-> Humanoid robot · Torso",
    ]);
    // Within a pair the earlier part id comes first, ids are stable pair keys.
    const [thigh] = findings.filter((f) => f.a.partId === "left-thigh");
    expect(thigh.b.partId).toBe("torso");
  });

  it("disambiguates duplicate item labels in part findings", () => {
    const first = itemAt("humanoid", POSE(), "Humanoid robot");
    const second = itemAt("humanoid", POSE(), "Humanoid robot");
    const project = projectOf(first, second);
    const torsoRoot = (id: string) => {
      const group = new T.Group();
      group.userData.robotPartId = "torso";
      const mesh = box([0.3, 0.5, 0.2], [0, 0, 0]);
      mesh.userData.robotPartId = "torso";
      mesh.userData.itemId = id;
      group.add(mesh);
      return posedRoot(POSE(), group);
    };
    const findings = findCollisions(
      project,
      new Map([
        [first.id, torsoRoot(first.id)],
        [second.id, torsoRoot(second.id)],
      ]),
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].a.label).toMatch(
      /^Humanoid robot \[[0-9a-f]{1,8}\] · Torso$/,
    );
    expect(findings[0].b.label).toMatch(
      /^Humanoid robot \[[0-9a-f]{1,8}\] · Torso$/,
    );
    expect(findings[0].a.label).not.toBe(findings[0].b.label);
  });

  it("keeps declared mounts quiet while siblings and ancestors stay checkable", () => {
    const project = createProject();
    const car = project.vehicle!;
    const mounted = itemAt("camera", POSE(0.4, 0.9, 0.3));
    mounted.mount = { hostId: car.id, mountId: "roof" };
    const floating = itemAt("camera", POSE(-0.4, 0.9, 0.3), "Loose camera");
    project.items = [mounted, floating];
    // The mounted camera overlaps the body, the loose twin does too: only the
    // declared host pair is suppressed.
    expect(pairLabels(findCollisions(project, rootsOf(project)))).toEqual([
      "Loose camera <-> Passenger car",
    ]);
    // Two components mounted on the same host still collide with each other.
    const sibling = itemAt("camera", POSE(0.4, 0.9, 0.3), "Sibling camera");
    sibling.mount = { hostId: car.id, mountId: "hood" };
    project.items = [mounted, sibling];
    expect(pairLabels(findCollisions(project, rootsOf(project)))).toEqual([
      "Camera <-> Sibling camera",
    ]);
    // A component mounted on another mounted component: only the direct pair
    // is suppressed, so the nested camera still meets the vehicle.
    const host = itemAt("battery", POSE(0.4, 0.8, 0), "Dock");
    host.mount = { hostId: car.id, mountId: "hood" };
    const nested = itemAt("camera", POSE(0.4, 0.85, 0), "Nested camera");
    nested.mount = { hostId: host.id, mountId: "front" };
    project.items = [host, nested];
    expect(pairLabels(findCollisions(project, rootsOf(project)))).toEqual([
      "Nested camera <-> Passenger car",
    ]);
  });

  it("ignores excluded geometry, hidden subtrees, notes, and missing roots", () => {
    const a = itemAt("camera", POSE(), "Camera");
    const excluded = itemAt("camera", POSE(), "Excluded");
    const hidden = itemAt("camera", POSE(), "Hidden");
    const project = projectOf(a, excluded, hidden);
    // A coverage-disc stand-in plus a mesh under an invisible ancestor.
    const disc = box([0.2, 0.2, 0.2], [0, 0, 0]);
    disc.userData.noPick = true;
    disc.userData.explosionExclude = true;
    const underInvisible = new T.Group();
    underInvisible.visible = false;
    underInvisible.add(box([0.2, 0.2, 0.2], [0, 0, 0]));
    const roots = new Map<string, T.Object3D>([
      [a.id, posedRoot(POSE(), box([0.2, 0.2, 0.2], [0, 0, 0]))],
      [excluded.id, posedRoot(POSE(), disc, underInvisible)],
      [hidden.id, posedRoot(POSE(), box([0.2, 0.2, 0.2], [0, 0, 0]))],
    ]);
    // Excluded branches contribute no geometry: only the visible pair flags.
    expect(pairLabels(findCollisions(project, roots))).toEqual([
      "Camera <-> Hidden",
    ]);
    roots.get(hidden.id)!.visible = false;
    expect(findCollisions(project, roots)).toEqual([]);
    // Notes are prose even with a stray root; a pending item simply has no
    // geometry yet, and a stale root without a project item is ignored.
    const withNote = projectOf(a, excluded, hidden);
    const note = makeNote({ x: 0, y: 0 });
    withNote.items = [...withNote.items, note];
    const partial = new Map(roots);
    partial.delete(hidden.id);
    // A root under the note and one under an unknown id are both ignored.
    partial.set(note.id, posedRoot(POSE(), box([0.2, 0.2, 0.2], [0, 0, 0])));
    partial.set(
      "stale-root",
      posedRoot(POSE(), box([0.2, 0.2, 0.2], [0, 0, 0])),
    );
    expect(findCollisions(withNote, partial)).toEqual([]);
  });

  it("dedupes mesh hits into one semantic finding per pair, deterministically", () => {
    const a = itemAt("camera", POSE(0, 1, 0));
    const b = itemAt("camera", POSE(0, 1, 0));
    const project = projectOf(a, b);
    const roots = rootsOf(project);
    const first = findCollisions(project, roots);
    expect(first).toHaveLength(1);
    // Multi-mesh camera models overlap with many mesh pairs, one finding out.
    expect(first[0].a.label).not.toBe(first[0].b.label);
    expect(first).toEqual(findCollisions(project, roots));
    const reversed = new Map([...roots].reverse());
    expect(first).toEqual(findCollisions(project, reversed));
    const expected = first.map((f) => f.id);
    expect(expected).toEqual([...expected].sort());
  });

  it("keeps independent pairs distinct when imported IDs contain separators", () => {
    const items = ["a", "b|c", "a|b", "c"].map((id, index) => ({
      ...itemAt("camera", POSE(index < 2 ? 0 : 2, 1, 0), `Probe ${index}`),
      id,
    }));
    const project = projectOf(...items);
    const findings = findCollisions(project, rootsOf(project));
    expect(findings.map((f) => [f.a.itemId, f.b.itemId].sort()).sort()).toEqual(
      [
        ["a", "b|c"],
        ["a|b", "c"],
      ],
    );
  });

  it("reports robot self-collisions as the pose changes and clears when restored", () => {
    // Folding the shoulder -90° swings the upper arm through the base; the
    // base and upper arm are two joints apart, so this is a real finding.
    const arm = itemAt("robotarm", POSE());
    const project = projectOf(arm);
    expect(findCollisions(project, rootsOf(project))).toEqual([]);
    arm.articulation = { version: 1, values: { "shoulder.pitch": -90 } };
    expect(pairLabels(findCollisions(project, rootsOf(project)))).toEqual([
      "Robotic arm · Base <-> Robotic arm · Upper arm",
    ]);
    arm.articulation = undefined;
    expect(findCollisions(project, rootsOf(project))).toEqual([]);
  });
});

it("does not report planar contact or volumes exhausted by the touch allowance", () => {
  const a = itemAt("camera", POSE(), "A");
  const b = itemAt("camera", POSE(), "B");
  const project = projectOf(a, b);
  for (const geometry of [
    new T.PlaneGeometry(1, 1),
    new T.BoxGeometry(1, 1, TOUCH_TOLERANCE / 2),
  ]) {
    const roots = new Map([
      [a.id, new T.Mesh(geometry)],
      [b.id, new T.Mesh(geometry)],
    ]);
    expect(findCollisions(project, roots)).toEqual([]);
    geometry.dispose();
  }
});

it("checks every rendered instance in its composed world transform", () => {
  const a = itemAt("camera", POSE(), "Instances");
  const b = itemAt("camera", POSE(), "Probe");
  const project = projectOf(a, b);
  const instances = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial(),
    2,
  );
  instances.setMatrixAt(0, new T.Matrix4().makeTranslation(5, 0, 0));
  instances.setMatrixAt(1, new T.Matrix4().makeTranslation(9, 0, 0));
  instances.position.set(1, 2, 3);
  instances.rotation.y = Math.PI / 2;
  const probe = box([1, 1, 1], [1, 2, -2]);
  const roots = new Map<string, T.Object3D>([
    [a.id, instances],
    [b.id, probe],
  ]);
  expect(pairLabels(findCollisions(project, roots))).toEqual([
    "Instances <-> Probe",
  ]);
  probe.position.z = -6;
  expect(pairLabels(findCollisions(project, roots))).toEqual([
    "Instances <-> Probe",
  ]);
  probe.position.z = 3;
  expect(findCollisions(project, roots)).toEqual([]);
  instances.geometry.dispose();
  (instances.material as T.Material).dispose();
  probe.geometry.dispose();
  (probe.material as T.Material).dispose();
});

it("does not turn arbitrary mesh extras on generic assets into robot-part endpoints", () => {
  const a = itemAt("camera", POSE(), "Generic A");
  const b = itemAt("camera", POSE(), "Generic B");
  const project = projectOf(a, b);
  const first = box([1, 1, 1], [0, 0, 0]);
  first.userData.robotPartId = "uploaded-extra";
  const roots = new Map([
    [a.id, posedRoot(POSE(), first)],
    [b.id, posedRoot(POSE(), box([1, 1, 1], [0, 0, 0]))],
  ]);
  const findings = findCollisions(project, roots);
  expect(findings).toHaveLength(1);
  expect(findings[0].a.partId).toBeUndefined();
  expect(findings[0].b.partId).toBeUndefined();
  expect(new Set([findings[0].a.itemId, findings[0].b.itemId])).toEqual(new Set([a.id, b.id]));
});
