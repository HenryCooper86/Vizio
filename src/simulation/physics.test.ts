import * as T from "three";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PHYSICS_CONFIG,
  PhysicsWorld,
  collectWorldBoxes,
  eigenSymmetric3,
  massProperties,
  planPhysicsBodies,
  validateGravity,
  type LocalBox,
} from "./physics";
import type { Project } from "../model/types";
import { createProject, makeComponent, makeVehicle } from "../model/projects";

function boxedRoot(
  id: string,
  size: number,
  position: [number, number, number] = [0, 0, 0],
  options: { rotationY?: number; scale?: number } = {},
) {
  const root = new T.Group();
  root.name = id;
  root.position.set(...position);
  if (options.rotationY) root.rotation.y = options.rotationY;
  if (options.scale) root.scale.setScalar(options.scale);
  const mesh = new T.Mesh(new T.BoxGeometry(size, size, size));
  mesh.name = `${id}-mesh`;
  root.add(mesh);
  root.updateMatrixWorld(true);
  return root;
}

function project(): Project {
  const p = createProject("Physics");
  const vehicle = makeVehicle("car", "top");
  vehicle.locked = false;
  vehicle.pose3d = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  p.vehicle = vehicle;
  return p;
}

describe("validateGravity", () => {
  it("accepts magnitudes 0–100 and rejects the rest", () => {
    expect(validateGravity(9.81)).toBe(9.81);
    expect(validateGravity(0)).toBe(0);
    expect(validateGravity(-1)).toBeNull();
    expect(validateGravity(101)).toBeNull();
    expect(validateGravity(Number.NaN)).toBeNull();
  });
});

describe("eigenSymmetric3", () => {
  it("returns eigenvectors satisfying A·v = λ·v", () => {
    const a = [2, 0.3, 0.1, 0.3, 1, 0.2, 0.1, 0.2, 3];
    const { values, vectors } = eigenSymmetric3(a);
    for (let k = 0; k < 3; k++) {
      const v = [vectors[k], vectors[3 + k], vectors[6 + k]];
      for (let i = 0; i < 3; i++) {
        const row = a[i * 3] * v[0] + a[i * 3 + 1] * v[1] + a[i * 3 + 2] * v[2];
        expect(row).toBeCloseTo(values[k] * v[i], 6);
      }
    }
  });
});

describe("massProperties", () => {
  const box = (cx: number, h: number): LocalBox => ({
    cx,
    cy: 0,
    cz: 0,
    hx: h,
    hy: h,
    hz: h,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
  });

  it("derives the analytic inertia of a single centered cube", () => {
    // Cube with full side 2 (h = 1), mass 8: I = m/6 · s² = 8/6 · 4 per axis.
    const { com, principal, frame } = massProperties(8, [box(0, 1)]);
    expect(com).toEqual([0, 0, 0]);
    for (const value of principal) expect(value).toBeCloseTo(16 / 3, 6);
    expect(frame[3]).toBeCloseTo(1, 6);
  });

  it("keeps nonzero, distinct principal inertias for asymmetric compounds", () => {
    const { com, principal } = massProperties(10, [box(-1, 0.5), box(1, 1)]);
    expect(com[0]).toBeGreaterThan(0);
    expect(principal.every((v) => v > 0)).toBe(true);
    const distinct = new Set(principal.map((v) => Math.round(v * 1e6)));
    expect(distinct.size).toBeGreaterThan(1);
  });

  it("rejects compounds without measurable volume", () => {
    expect(() => massProperties(5, [])).toThrow(/no measurable geometry/i);
  });

  /**
   * Independent reference: volume-weighted masses, per-box rotated cuboid
   * inertia, parallel-axis shift to the compound center of mass.
   */
  function referenceInertia(massKg: number, boxes: readonly LocalBox[]) {
    const volumes = boxes.map((b) => 8 * b.hx * b.hy * b.hz);
    const total = volumes.reduce((a, b) => a + b, 0);
    const masses = volumes.map((v) => (massKg * v) / total);
    const com = [0, 0, 0];
    boxes.forEach((b, i) => {
      com[0] += masses[i] * b.cx;
      com[1] += masses[i] * b.cy;
      com[2] += masses[i] * b.cz;
    });
    for (let i = 0; i < 3; i++) com[i] /= massKg;
    const inertia = new Array(9).fill(0);
    boxes.forEach((b, i) => {
      const m = masses[i];
      const rot = new T.Matrix4().makeRotationFromQuaternion(
        new T.Quaternion(b.qx, b.qy, b.qz, b.qw),
      );
      const e = rot.elements;
      const r = (row: number, col: number) => e[col * 4 + row];
      const diag = [
        (m / 3) * (b.hy * b.hy + b.hz * b.hz),
        (m / 3) * (b.hx * b.hx + b.hz * b.hz),
        (m / 3) * (b.hx * b.hx + b.hy * b.hy),
      ];
      for (let row = 0; row < 3; row++)
        for (let col = 0; col < 3; col++) {
          let sum = 0;
          for (let k = 0; k < 3; k++) sum += r(row, k) * diag[k] * r(col, k);
          inertia[row * 3 + col] += sum;
        }
      const off = [b.cx - com[0], b.cy - com[1], b.cz - com[2]];
      const d2 = off[0] * off[0] + off[1] * off[1] + off[2] * off[2];
      for (let row = 0; row < 3; row++)
        for (let col = 0; col < 3; col++)
          inertia[row * 3 + col] +=
            m * ((row === col ? d2 : 0) - off[row] * off[col]);
    });
    return { com, inertia };
  }

  /** Rebuild the tensor a consumer gets: I = Q·diag(principal)·Qᵀ. */
  function reconstructInertia(
    principal: [number, number, number],
    frame: [number, number, number, number],
  ): number[] {
    const rot = new T.Matrix4().makeRotationFromQuaternion(
      new T.Quaternion(frame[0], frame[1], frame[2], frame[3]),
    );
    const e = rot.elements;
    const r = (row: number, col: number) => e[col * 4 + row];
    const inertia = new Array(9).fill(0);
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++)
        for (let k = 0; k < 3; k++)
          inertia[row * 3 + col] += r(row, k) * principal[k] * r(col, k);
    return inertia;
  }

  it("reconstructs the full inertia tensor of a rotated, offset compound", () => {
    const tilt = new T.Quaternion().setFromEuler(new T.Euler(0.4, 0.9, -0.7));
    const boxes: LocalBox[] = [
      {
        cx: 0.5,
        cy: -0.3,
        cz: 0.8,
        hx: 0.6,
        hy: 0.4,
        hz: 0.2,
        qx: tilt.x,
        qy: tilt.y,
        qz: tilt.z,
        qw: tilt.w,
      },
      {
        cx: -0.4,
        cy: 0.6,
        cz: -0.2,
        hx: 0.3,
        hy: 0.5,
        hz: 0.35,
        qx: 0,
        qy: 0,
        qz: Math.SQRT1_2,
        qw: Math.SQRT1_2,
      },
    ];
    const { com, principal, frame } = massProperties(7.5, boxes);
    const reference = referenceInertia(7.5, boxes);
    for (let i = 0; i < 3; i++) expect(com[i]).toBeCloseTo(reference.com[i], 6);
    const actual = reconstructInertia(principal, frame);
    for (let i = 0; i < 9; i++)
      expect(actual[i]).toBeCloseTo(reference.inertia[i], 6);
  });

  it("points the minimum-inertia principal axis along the compound diagonal", () => {
    const cube = (cx: number, cy: number): LocalBox => ({
      cx,
      cy,
      cz: 0,
      hx: 0.5,
      hy: 0.5,
      hz: 0.5,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
    });
    const { principal, frame } = massProperties(12, [cube(1, 1), cube(-1, -1)]);
    // Analytic eigenvalues of the compound: 2 along (1,1,0), 26 twice.
    expect(Math.min(...principal)).toBeCloseTo(2, 6);
    const minIndex = principal.indexOf(Math.min(...principal));
    const rot = new T.Matrix4().makeRotationFromQuaternion(
      new T.Quaternion(frame[0], frame[1], frame[2], frame[3]),
    );
    const axis = new T.Vector3(
      rot.elements[minIndex * 4],
      rot.elements[minIndex * 4 + 1],
      rot.elements[minIndex * 4 + 2],
    );
    const diagonal = new T.Vector3(1, 1, 0).normalize();
    expect(Math.abs(axis.dot(diagonal))).toBeCloseTo(1, 6);
  });
});

describe("collectWorldBoxes", () => {
  it("prunes invisible, noPick, and explosion-excluded subtrees", () => {
    const root = new T.Group();
    const visible = new T.Mesh(new T.BoxGeometry(1, 1, 1));
    const hidden = new T.Mesh(new T.BoxGeometry(1, 1, 1));
    hidden.visible = false;
    const noPick = new T.Mesh(new T.BoxGeometry(1, 1, 1));
    noPick.userData.noPick = true;
    const excluded = new T.Mesh(new T.BoxGeometry(1, 1, 1));
    excluded.userData.explosionExclude = true;
    root.add(visible, hidden, noPick, excluded);
    root.updateMatrixWorld(true);
    expect(collectWorldBoxes(root)).toHaveLength(1);
  });

  it("honors root scale and rotation in world boxes", () => {
    const root = boxedRoot("r", 1, [0, 1, 0], {
      scale: 2,
      rotationY: Math.PI / 2,
    });
    const boxes = collectWorldBoxes(root);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].half.x).toBeCloseTo(1);
    expect(boxes[0].half.y).toBeCloseTo(1);
    expect(boxes[0].center.y).toBeCloseTo(1);
    // A quarter turn about Y rotates the identity-box frame accordingly.
    expect(
      boxes[0].quaternion.angleTo(
        new T.Quaternion().setFromAxisAngle(
          new T.Vector3(0, 1, 0),
          Math.PI / 2,
        ),
      ),
    ).toBeCloseTo(0, 6);
  });

  it("collects one box per rendered instance", () => {
    const root = new T.Group();
    const instanced = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshBasicMaterial(),
      3,
    );
    const matrix = new T.Matrix4();
    for (let i = 0; i < 3; i++) {
      matrix.makeTranslation(i, 0, 0);
      instanced.setMatrixAt(i, matrix);
    }
    instanced.instanceMatrix.needsUpdate = true;
    root.add(instanced);
    root.updateMatrixWorld(true);
    const boxes = collectWorldBoxes(root);
    expect(boxes).toHaveLength(3);
    expect(boxes[2].center.x).toBeCloseTo(2);
  });

  it("keeps a valid right-handed frame for mirrored transforms", () => {
    const root = new T.Group();
    const mesh = new T.Mesh(new T.BoxGeometry(2, 4, 6));
    mesh.scale.set(-1, 1, 1);
    mesh.rotation.z = Math.PI / 4;
    root.add(mesh);
    root.updateMatrixWorld(true);
    const boxes = collectWorldBoxes(root);
    expect(boxes).toHaveLength(1);
    const box = boxes[0];
    // A mirrored basis cannot become a quaternion; the fixed frame must be a
    // proper rotation (unit quaternion, determinant +1) covering the same box.
    expect(box.quaternion.length()).toBeCloseTo(1, 9);
    const xAxis = new T.Vector3(1, 0, 0).applyQuaternion(box.quaternion);
    const yAxis = new T.Vector3(0, 1, 0).applyQuaternion(box.quaternion);
    const zAxis = new T.Vector3(0, 0, 1).applyQuaternion(box.quaternion);
    expect(xAxis.dot(new T.Vector3().crossVectors(yAxis, zAxis))).toBeCloseTo(
      1,
      9,
    );
    expect(box.half.x).toBeCloseTo(1);
    expect(box.half.y).toBeCloseTo(2);
    expect(box.half.z).toBeCloseTo(3);
    // Exact coverage: every world corner of the source box saturates the
    // oriented box frame (a cuboid is symmetric, so the frame flip is
    // invisible to the shape).
    const inverse = box.quaternion.clone().invert();
    const corner = new T.Vector3();
    for (const ox of [-1, 1])
      for (const oy of [-1, 1])
        for (const oz of [-1, 1]) {
          corner.set(ox, oy * 2, oz * 3).applyMatrix4(mesh.matrixWorld);
          corner.sub(box.center).applyQuaternion(inverse);
          expect(Math.abs(corner.x)).toBeCloseTo(box.half.x, 6);
          expect(Math.abs(corner.y)).toBeCloseTo(box.half.y, 6);
          expect(Math.abs(corner.z)).toBeCloseTo(box.half.z, 6);
        }
  });

  it("keeps tiny-coordinate meshes scaled up to a visible size", () => {
    // Normalized GLB pattern: geometry coordinates are ~1e-4, the instance
    // scale makes the rendered box 1 m wide.
    const root = new T.Group();
    root.scale.setScalar(10000);
    const mesh = new T.Mesh(new T.BoxGeometry(0.0001, 0.0001, 0.0001));
    root.add(mesh);
    root.updateMatrixWorld(true);
    const boxes = collectWorldBoxes(root);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].half.x).toBeCloseTo(0.5);
    expect(boxes[0].half.y).toBeCloseTo(0.5);
    expect(boxes[0].half.z).toBeCloseTo(0.5);
  });

  it("drops degenerate boxes whose world extents shrink below the minimum", () => {
    const root = new T.Group();
    root.scale.setScalar(1e-5);
    root.add(new T.Mesh(new T.BoxGeometry(1, 1, 1)));
    root.updateMatrixWorld(true);
    expect(collectWorldBoxes(root)).toHaveLength(0);
  });
});

describe("planPhysicsBodies", () => {
  it("bakes mounted descendants into the host compound with preserved offsets", () => {
    const p = project();
    const vehicle = p.vehicle!;
    vehicle.physical = { body: "dynamic", massKg: 1200 };
    const child = makeComponent("camera", { x: 0, y: 0 });
    child.pose3d = { x: 1.5, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
    child.mount = { hostId: vehicle.id, mountId: "roof" };
    p.items = [child];
    const roots = new Map<string, T.Object3D>([
      [vehicle.id, boxedRoot(vehicle.id, 2)],
      [child.id, boxedRoot(child.id, 0.5, [1.5, 0, 0])],
    ]);
    const plan = planPhysicsBodies(p, roots, DEFAULT_PHYSICS_CONFIG);
    expect(plan.bodies).toHaveLength(1);
    const host = plan.bodies[0];
    expect(host.members).toEqual([vehicle.id, child.id]);
    expect(host.fixed).toBe(false);
    expect(host.massKg).toBe(1200);
    expect(host.boxes).toHaveLength(2);
    const childBox = host.boxes.reduce((a, b) =>
      Math.abs(a.cx) > Math.abs(b.cx) ? a : b,
    );
    expect(childBox.cx).toBeCloseTo(1.5);
  });

  it("rejects a requested run when a dynamic root lacks a positive mass", () => {
    const p = project();
    p.vehicle!.physical = { body: "dynamic" };
    const roots = new Map([[p.vehicle!.id, boxedRoot(p.vehicle!.id, 2)]]);
    expect(() => planPhysicsBodies(p, roots, DEFAULT_PHYSICS_CONFIG)).toThrow(
      /positive total mass/,
    );
  });

  it("keeps a compound fixed when any member is locked", () => {
    const p = project();
    const vehicle = p.vehicle!;
    vehicle.physical = { body: "dynamic", massKg: 10 };
    const child = makeComponent("camera", { x: 0, y: 0 });
    child.locked = true;
    child.mount = { hostId: vehicle.id, mountId: "roof" };
    p.items = [child];
    const roots = new Map([
      [vehicle.id, boxedRoot(vehicle.id, 2)],
      [child.id, boxedRoot(child.id, 0.5)],
    ]);
    const plan = planPhysicsBodies(p, roots, DEFAULT_PHYSICS_CONFIG);
    expect(plan.dynamicCount).toBe(0);
    expect(plan.bodies[0].fixed).toBe(true);
    expect(plan.blocked[0].reason).toMatch(/locked member/);
  });

  it("rotates and scales compound offsets into the body frame", () => {
    const p = project();
    const vehicle = p.vehicle!;
    const child = makeComponent("camera", { x: 0, y: 0 });
    child.pose3d = { x: 2, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
    child.mount = { hostId: vehicle.id, mountId: "roof" };
    p.items = [child];
    const roots = new Map([
      [
        vehicle.id,
        boxedRoot(vehicle.id, 2, [0, 0, 0], { rotationY: Math.PI / 2 }),
      ],
      [child.id, boxedRoot(child.id, 0.5, [2, 0, 0])],
    ]);
    const plan = planPhysicsBodies(p, roots, DEFAULT_PHYSICS_CONFIG);
    const childBox = plan.bodies[0].boxes.reduce((a, b) =>
      Math.abs(a.cx) + Math.abs(a.cz) > Math.abs(b.cx) + Math.abs(b.cz) ? a : b,
    );
    // The world +X offset becomes a body-local −Z offset after the quarter turn.
    expect(Math.hypot(childBox.cx, childBox.cz)).toBeCloseTo(2);
    expect(Math.abs(childBox.cz)).toBeCloseTo(2);
  });

  it("rejects mount cycles with the design untouched", () => {
    const p = createProject("Cycle");
    const a = makeComponent("camera", { x: 0, y: 0 });
    const b = makeComponent("lidar", { x: 10, y: 10 });
    a.mount = { hostId: b.id, mountId: "top" };
    b.mount = { hostId: a.id, mountId: "top" };
    p.items = [a, b];
    const roots = new Map([
      [a.id, boxedRoot(a.id, 0.5)],
      [b.id, boxedRoot(b.id, 0.5)],
    ]);
    expect(() => planPhysicsBodies(p, roots)).toThrow(/cycle or missing host/i);
  });

  it("rejects pending or missing custom uploads rather than simulating placeholders", () => {
    const p = project();
    const roots = new Map([[p.vehicle!.id, boxedRoot(p.vehicle!.id, 2)]]);
    const pendingRoot = boxedRoot(p.vehicle!.id, 2);
    pendingRoot.userData.simulationGeometry = "pending";
    roots.set(p.vehicle!.id, pendingRoot);
    expect(() => planPhysicsBodies(p, roots)).toThrow(/pending/);
    const missingRoot = boxedRoot(p.vehicle!.id, 2);
    missingRoot.userData.simulationGeometry = "missing";
    roots.set(p.vehicle!.id, missingRoot);
    expect(() => planPhysicsBodies(p, roots)).toThrow(/missing/);
  });

  it("errors clearly when a root has no usable collider geometry", () => {
    const p = project();
    const empty = new T.Group();
    empty.updateMatrixWorld(true);
    const roots = new Map([[p.vehicle!.id, empty]]);
    expect(() => planPhysicsBodies(p, roots)).toThrow(
      /no usable collider geometry/i,
    );
  });
});

describe("PhysicsWorld (native Rapier engine)", () => {
  it("stops with an actionable error instead of emitting an out-of-range pose", async () => {
    const p = project();
    p.vehicle!.physical = { body: "dynamic", massKg: 10 };
    // Just inside the editor's ±10000 m pose bound: one gravity step pushes
    // the falling body past it.
    const roots = new Map([
      [p.vehicle!.id, boxedRoot(p.vehicle!.id, 1, [0, -9999.999, 0])],
    ]);
    const world = await PhysicsWorld.create(p, roots);
    try {
      world.step();
      expect(() => world.poses()).toThrow(/left the editable workspace/);
      expect(() => world.poses()).toThrow(/not clamped/);
    } finally {
      world.dispose();
    }
  });

  it("reports contacts that exist only on a mounted child's collider", async () => {
    const p = project();
    const vehicle = p.vehicle!;
    vehicle.physical = { body: "dynamic", massKg: 10 };
    const child = makeComponent("camera", { x: 0, y: 0 });
    child.mount = { hostId: vehicle.id, mountId: "roof" };
    const obstacle = makeComponent("lidar", { x: 10, y: 10 });
    p.items = [child, obstacle];
    // The root's own collider floats clear at y≈2; only the mounted child's
    // collider (bottom at y=1) rests on the fixed obstacle (top at y=1).
    const vehicleRoot = new T.Group();
    const topBox = new T.Mesh(new T.BoxGeometry(0.5, 0.5, 0.5));
    topBox.position.y = 2;
    vehicleRoot.add(topBox);
    vehicleRoot.updateMatrixWorld(true);
    const roots = new Map<string, T.Object3D>([
      [vehicle.id, vehicleRoot],
      [child.id, boxedRoot(child.id, 0.5, [0, 1.25, 0])],
      [obstacle.id, boxedRoot(obstacle.id, 1, [0, 0.5, 0])],
    ]);
    const world = await PhysicsWorld.create(p, roots);
    try {
      for (let i = 0; i < 60; i++) world.step();
      expect(world.hasContact(vehicle.id)).toBe(true);
      // The declared total mass is exact and the compound is held up by the
      // child's contact: the body origin stays near its start height.
      expect(world.bodyMass(vehicle.id)).toBeCloseTo(10, 6);
      const pose = world.poses().get(vehicle.id)!;
      expect(Number.isFinite(pose.y)).toBe(true);
      expect(pose.y).toBeGreaterThan(-0.05);
    } finally {
      world.dispose();
    }
    // Repeated cleanup still leaves no poses or contacts exposed.
    world.dispose();
    expect(world.poses().size).toBe(0);
    expect(world.hasContact(vehicle.id)).toBe(false);
  });
});

it.each([1e-308, 1e-40])(
  "refuses positive mass %s that the native solver cannot represent safely",
  async (massKg) => {
    const p = project();
    p.vehicle!.physical = { body: "dynamic", massKg };
    const root = boxedRoot(p.vehicle!.id, 1, [0, 2, 0]);
    await expect(
      PhysicsWorld.create(p, new Map([[p.vehicle!.id, root]])),
    ).rejects.toThrow(/numeric range/);
  },
);

describe("planPhysicsBodies physical material resolution", () => {
  it("resolves the root's preset contact coefficients over run defaults", () => {
    const p = project();
    p.vehicle!.physical = {
      body: "fixed",
      materialPreset: { id: "steel", version: 1 },
    };
    const roots = new Map([[p.vehicle!.id, boxedRoot(p.vehicle!.id, 1)]]);
    const config = {
      ...DEFAULT_PHYSICS_CONFIG,
      defaultFriction: 0.25,
      defaultRestitution: 0.75,
    };
    const plan = planPhysicsBodies(p, roots, config);
    expect(plan.bodies[0].friction).toBeCloseTo(0.45, 12);
    expect(plan.bodies[0].restitution).toBeCloseTo(0.05, 12);

    // Without a preset the same run defaults apply unchanged.
    const plain = project();
    const plainPlan = planPhysicsBodies(
      plain,
      new Map([[plain.vehicle!.id, boxedRoot(plain.vehicle!.id, 1)]]),
      config,
    );
    expect(plainPlan.bodies[0].friction).toBe(0.25);
    expect(plainPlan.bodies[0].restitution).toBe(0.75);
  });

  it("lets manual contact values — including zero — override the preset", () => {
    const p = project();
    p.vehicle!.physical = {
      body: "fixed",
      materialPreset: { id: "rubber", version: 1 },
      friction: 0,
      restitution: 0,
    };
    const roots = new Map([[p.vehicle!.id, boxedRoot(p.vehicle!.id, 1)]]);
    const plan = planPhysicsBodies(p, roots);
    expect(plan.bodies[0].friction).toBe(0);
    expect(plan.bodies[0].restitution).toBe(0);
  });

  it("runs a dynamic root on the density × volume estimate and applies it exactly", async () => {
    const p = project();
    p.vehicle!.physical = {
      body: "dynamic",
      materialPreset: { id: "aluminium", version: 1 },
      volumeM3: 2,
    };
    const roots = new Map([
      [p.vehicle!.id, boxedRoot(p.vehicle!.id, 1, [0, 2, 0])],
    ]);
    const plan = planPhysicsBodies(p, roots);
    expect(plan.bodies[0].fixed).toBe(false);
    expect(plan.bodies[0].massKg).toBe(5400);
    expect(plan.dynamicCount).toBe(1);
    const world = await PhysicsWorld.create(p, roots);
    try {
      world.step();
      expect(world.bodyMass(p.vehicle!.id)).toBeCloseTo(5400, 6);
    } finally {
      world.dispose();
    }
  });

  it("prefers a declared total mass and a manual density over preset estimates", () => {
    const declared = project();
    declared.vehicle!.physical = {
      body: "dynamic",
      massKg: 10,
      materialPreset: { id: "aluminium", version: 1 },
      volumeM3: 2,
    };
    const roots = new Map([
      [declared.vehicle!.id, boxedRoot(declared.vehicle!.id, 1, [0, 2, 0])],
    ]);
    expect(planPhysicsBodies(declared, roots).bodies[0].massKg).toBe(10);

    const override = project();
    override.vehicle!.physical = {
      body: "dynamic",
      materialPreset: { id: "glass", version: 1 },
      densityKgM3: 500,
      volumeM3: 3,
    };
    const overrideRoots = new Map([
      [override.vehicle!.id, boxedRoot(override.vehicle!.id, 1, [0, 2, 0])],
    ]);
    // 500 × 3 = 1500, not the glass preset's 2500 × 3.
    expect(
      planPhysicsBodies(override, overrideRoots).bodies[0].massKg,
    ).toBe(1500);
  });

  it("keeps a preset-only or volume-only dynamic root blocked without a mass", () => {
    const presetOnly = project();
    presetOnly.vehicle!.physical = {
      body: "dynamic",
      materialPreset: { id: "rubber", version: 1 },
    };
    expect(() =>
      planPhysicsBodies(
        presetOnly,
        new Map([
          [presetOnly.vehicle!.id, boxedRoot(presetOnly.vehicle!.id, 1)],
        ]),
      ),
    ).toThrow(/positive total mass/);

    const volumeOnly = project();
    volumeOnly.vehicle!.physical = {
      body: "dynamic",
      volumeM3: 3,
    };
    expect(() =>
      planPhysicsBodies(
        volumeOnly,
        new Map([
          [volumeOnly.vehicle!.id, boxedRoot(volumeOnly.vehicle!.id, 1)],
        ]),
      ),
    ).toThrow(/positive total mass/);
  });

  it("never derives volume from collider shape or scale", () => {
    const p = project();
    p.vehicle!.physical = {
      body: "dynamic",
      densityKgM3: 1000,
      volumeM3: 1,
    };
    // The rendered box is 40 m per side, scaled ×10 — 400 m of collider per
    // axis. The estimate stays the declared 1000 kg, not 6.4e7 kg.
    const roots = new Map([
      [p.vehicle!.id, boxedRoot(p.vehicle!.id, 40, [0, 2, 0], { scale: 10 })],
    ]);
    expect(planPhysicsBodies(p, roots).bodies[0].massKg).toBe(1000);
  });

  it("blocks a density × volume estimate above the mass ceiling without substituting", () => {
    const p = project();
    p.vehicle!.physical = {
      body: "dynamic",
      densityKgM3: 1e6,
      volumeM3: 1e9,
    };
    const roots = new Map([[p.vehicle!.id, boxedRoot(p.vehicle!.id, 1)]]);
    expect(() => planPhysicsBodies(p, roots)).toThrow(
      /density × volume estimate.*numeric range.*no substitute mass/s,
    );
  });

  it("never falls back to the estimate when a declared mass is unusable", () => {
    const p = project();
    p.vehicle!.physical = {
      body: "dynamic",
      massKg: 0,
      materialPreset: { id: "steel", version: 1 },
      volumeM3: 1,
    };
    const roots = new Map([[p.vehicle!.id, boxedRoot(p.vehicle!.id, 1)]]);
    expect(() => planPhysicsBodies(p, roots)).toThrow(/positive total mass/);
  });

  it("ignores mounted member presets, densities and volumes in the host compound", () => {
    const p = project();
    const vehicle = p.vehicle!;
    vehicle.physical = { body: "dynamic", massKg: 1200 };
    const child = makeComponent("camera", { x: 0, y: 0 });
    child.physical = {
      body: "dynamic",
      materialPreset: { id: "rubber", version: 1 },
      volumeM3: 3,
    };
    child.mount = { hostId: vehicle.id, mountId: "roof" };
    p.items = [child];
    const roots = new Map([
      [vehicle.id, boxedRoot(vehicle.id, 2)],
      [child.id, boxedRoot(child.id, 0.5, [0, 1.25, 0])],
    ]);
    const plan = planPhysicsBodies(p, roots);
    expect(plan.bodies).toHaveLength(1);
    // Root profile governs: 1200 kg declared, run-default contacts. The
    // child's rubber preset (1100 × 3 = 3300 kg, μ 0.9, e 0.6) changes none
    // of the aggregate.
    expect(plan.bodies[0].massKg).toBe(1200);
    expect(plan.bodies[0].friction).toBeCloseTo(0.5, 12);
    expect(plan.bodies[0].restitution).toBe(0);
  });
});

describe("PhysicsWorld preset behavior (native Rapier engine)", () => {

  it("bounces rubber visibly higher than steel from the same drop", async () => {
    const peakAfterLanding = async (
      id: "rubber" | "steel",
    ): Promise<number> => {
      const p = project();
      p.vehicle!.physical = {
        body: "dynamic",
        massKg: 1,
        materialPreset: { id, version: 1 },
      };
      const roots = new Map([
        [p.vehicle!.id, boxedRoot(p.vehicle!.id, 0.5, [0, 2, 0])],
      ]);
      const world = await PhysicsWorld.create(p, roots);
      try {
        for (let i = 0; i < 45; i++) world.step();
        let peak = -Infinity;
        for (let i = 0; i < 60; i++) {
          world.step();
          peak = Math.max(peak, world.poses().get(p.vehicle!.id)!.y);
        }
        return peak;
      } finally {
        world.dispose();
      }
    };
    const rubber = await peakAfterLanding("rubber");
    const steel = await peakAfterLanding("steel");
    // Restitution averages with the zero-restitution ground: rubber keeps a
    // real rebound, steel (0.05 → 0.025 effective) settles almost flat.
    expect(rubber).toBeGreaterThan(steel + 0.02);
  });

  it("slides farther on steel than on rubber for the same shove", async () => {
    const slideDistance = async (
      id: "rubber" | "steel",
    ): Promise<number> => {
      const p = project();
      p.vehicle!.physical = {
        body: "dynamic",
        massKg: 5,
        materialPreset: { id, version: 1 },
      };
      const roots = new Map([
        [p.vehicle!.id, boxedRoot(p.vehicle!.id, 0.5, [0, 0.26, 0])],
      ]);
      const world = await PhysicsWorld.create(p, roots);
      try {
        world.world.forEachRigidBody((body) => {
          if (body.isDynamic()) body.setLinvel({ x: 2, y: 0, z: 0 }, true);
        });
        for (let i = 0; i < 120; i++) world.step();
        return Math.abs(world.poses().get(p.vehicle!.id)!.x);
      } finally {
        world.dispose();
      }
    };
    const steel = await slideDistance("steel");
    const rubber = await slideDistance("rubber");
    // Ground friction 0.5 averages with each preset: steel ≈ 0.475 keeps
    // sliding past where rubber ≈ 0.7 has already stopped.
    expect(steel).toBeGreaterThan(rubber + 0.05);
  });
});
