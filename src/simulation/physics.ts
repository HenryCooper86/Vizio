import * as T from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { PhysicalProfile } from "../model/prototyping";
import {
  MAX_PHYSICAL_MASS_KG,
  isSupportedPhysicalMass,
  resolvePhysicalProfile,
} from "../model/physicalMaterials";
import type { Pose3D, Project } from "../model/types";
import { allItems } from "../editor/commands";
import { SAMPLE_STEP } from "./motion";

/**
 * Rigid-body simulation assumptions shared with the UI: friction and bounce
 * defaults are modeling choices, not measured material data.
 */
export const DEFAULT_FRICTION = 0.5;
export const DEFAULT_RESTITUTION = 0;
/** Hard wall-clock bound for one rigid-body run, seconds. */
export const MAX_SIM_SECONDS = 120;
/** Collider ceiling per body; beyond this the compound is unusable live. */
export const MAX_COLLIDERS_PER_BODY = 512;
/**
 * Translation bound mirrored from the applySimulation editor command (poses
 * are clamped to ±10000 there). The solver must never rely on that clamp:
 * poses() stops the run instead of letting renderer and solver diverge.
 */
export const MAX_POSE_COORDINATE = 10000;
const MIN_HALF_EXTENT = 1e-4;
const SHEAR_EPSILON = 1e-6;

export type PhysicsConfig = {
  /** Gravity magnitude in m/s², directed downward. */
  gravity: number;
  defaultFriction: number;
  defaultRestitution: number;
};

export const DEFAULT_PHYSICS_CONFIG: PhysicsConfig = {
  gravity: 9.81,
  defaultFriction: DEFAULT_FRICTION,
  defaultRestitution: DEFAULT_RESTITUTION,
};

export function validateGravity(value: number): number | null {
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

type RapierModule = typeof RAPIER;
let rapierPromise: Promise<RapierModule> | null = null;

/** Lazy, cached WASM load. Never silently falls back to a fake engine. */
export function loadRapier(): Promise<RapierModule> {
  if (!rapierPromise)
    // One catch for the whole import+init chain: a rejected init must clear
    // the cache too, or every retry would replay the same cached failure.
    rapierPromise = import("@dimforge/rapier3d-compat")
      .then(async (mod) => {
        const RAPIER = (mod.default ?? mod) as RapierModule;
        await RAPIER.init();
        return RAPIER;
      })
      .catch((error: unknown) => {
        rapierPromise = null;
        throw Error(
          `The rigid-body engine (Rapier WASM) failed to load: ${
            error instanceof Error ? error.message : String(error)
          }. Check your connection or retry; motion scenarios stay available.`,
        );
      });
  return rapierPromise;
}

/** World-space oriented box from one rendered mesh instance. */
type WorldBox = {
  center: T.Vector3;
  half: T.Vector3;
  quaternion: T.Quaternion;
};
/** Box expressed in a rigid body's local frame (rotation baked, scale baked). */
export type LocalBox = {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
};

const scratchCenter = new T.Vector3();
const scratchHalf = new T.Vector3();
const scratchCorner = new T.Vector3();
const scratchMatrix = new T.Matrix4();
const instanceWorld = new T.Matrix4();
const columnX = new T.Vector3();
const columnY = new T.Vector3();
const columnZ = new T.Vector3();

/**
 * Oriented-box compound from the currently rendered meshes, mirroring the
 * collision display filter: invisible subtrees, noPick helpers (coverage
 * discs), and explosion decorations carry no geometry contract. Instanced
 * meshes contribute one box per instance, using the actual render transform.
 */
export function collectWorldBoxes(root: T.Object3D): WorldBox[] {
  root.updateMatrixWorld(true);
  const boxes: WorldBox[] = [];
  const visit = (object: T.Object3D) => {
    if (
      !object.visible ||
      object.userData.noPick ||
      object.userData.explosionExclude
    )
      return;
    const mesh = object as T.Mesh;
    if (mesh.isMesh) {
      const geometry = mesh.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      if (box && !box.isEmpty()) {
        box.getCenter(scratchCenter);
        box.getSize(scratchHalf).multiplyScalar(0.5);
        const instanced = mesh as unknown as T.InstancedMesh;
        const count = instanced.isInstancedMesh ? instanced.count : 1;
        for (let instance = 0; instance < count; instance++) {
          let matrix = mesh.matrixWorld;
          if (instanced.isInstancedMesh) {
            instanced.getMatrixAt(instance, instanceWorld);
            matrix = scratchMatrix.multiplyMatrices(
              mesh.matrixWorld,
              instanceWorld,
            );
          }
          const worldBox = worldBoxFromMatrix(
            matrix,
            scratchCenter,
            scratchHalf,
          );
          // Filter on the world-space result, not the local geometry: a
          // tiny-coordinate model scaled up to a visible size must survive,
          // while degenerate or non-finite world extents never reach the
          // solver.
          if (
            worldBox.half.x > MIN_HALF_EXTENT &&
            worldBox.half.y > MIN_HALF_EXTENT &&
            worldBox.half.z > MIN_HALF_EXTENT &&
            Number.isFinite(worldBox.center.x) &&
            Number.isFinite(worldBox.center.y) &&
            Number.isFinite(worldBox.center.z)
          )
            boxes.push(worldBox);
        }
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  return boxes;
}

function worldBoxFromMatrix(
  matrix: T.Matrix4,
  localCenter: T.Vector3,
  localHalf: T.Vector3,
): WorldBox {
  const e = matrix.elements;
  columnX.set(e[0], e[1], e[2]);
  columnY.set(e[4], e[5], e[6]);
  columnZ.set(e[8], e[9], e[10]);
  const sx = columnX.length(),
    sy = columnY.length(),
    sz = columnZ.length();
  const sheared =
    !(sx > 1e-12 && sy > 1e-12 && sz > 1e-12) ||
    Math.abs(columnX.dot(columnY)) > SHEAR_EPSILON * sx * sy ||
    Math.abs(columnX.dot(columnZ)) > SHEAR_EPSILON * sx * sz ||
    Math.abs(columnY.dot(columnZ)) > SHEAR_EPSILON * sy * sz;
  const center = new T.Vector3().copy(localCenter).applyMatrix4(matrix);
  if (sheared) {
    // No valid oriented frame: fall back to the conservative world AABB.
    const min = new T.Vector3(Infinity, Infinity, Infinity);
    const max = new T.Vector3(-Infinity, -Infinity, -Infinity);
    for (const ox of [-1, 1])
      for (const oy of [-1, 1])
        for (const oz of [-1, 1]) {
          scratchCorner
            .set(
              localCenter.x + ox * localHalf.x,
              localCenter.y + oy * localHalf.y,
              localCenter.z + oz * localHalf.z,
            )
            .applyMatrix4(matrix);
          min.min(scratchCorner);
          max.max(scratchCorner);
        }
    return {
      center: center.copy(min).add(max).multiplyScalar(0.5).clone(),
      half: max.sub(min).multiplyScalar(0.5),
      quaternion: new T.Quaternion(),
    };
  }
  columnX.divideScalar(sx);
  columnY.divideScalar(sy);
  columnZ.divideScalar(sz);
  // A mirrored transform (negative determinant, e.g. scale.x = -1) leaves a
  // left-handed basis that cannot become a quaternion. A cuboid is symmetric
  // about every axis, so flipping one axis describes the same box with a
  // right-handed frame.
  if (columnX.dot(scratchCorner.crossVectors(columnY, columnZ)) < 0)
    columnX.negate();
  return {
    center,
    half: new T.Vector3(localHalf.x * sx, localHalf.y * sy, localHalf.z * sz),
    quaternion: new T.Quaternion().setFromRotationMatrix(
      scratchMatrix.makeBasis(columnX, columnY, columnZ),
    ),
  };
}

export type PhysicsBodyPlan = {
  rootId: string;
  label: string;
  fixed: boolean;
  /** Effective total mass incl. mounted components — declared, or the
   * density × volume estimate from the root's physical profile; null when
   * not dynamic. */
  massKg: number | null;
  friction: number;
  restitution: number;
  members: string[];
  baseScale: number;
  pose: Pose3D;
  boxes: LocalBox[];
};

export type PhysicsPlan = {
  bodies: PhysicsBodyPlan[];
  dynamicCount: number;
  blocked: { rootId: string; label: string; reason: string }[];
};

function mountChildren(project: Project): Map<string, string[]> {
  const childrenOf = new Map<string, string[]>();
  for (const item of project.items) {
    if (item.kind !== "component" || !item.mount) continue;
    const list = childrenOf.get(item.mount.hostId) ?? [];
    list.push(item.id);
    childrenOf.set(item.mount.hostId, list);
  }
  return childrenOf;
}

function mountedDescendants(
  childrenOf: Map<string, string[]>,
  rootId: string,
): string[] {
  const out: string[] = [];
  const visited = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length) {
    const id = queue.shift()!;
    for (const child of childrenOf.get(id) ?? []) {
      if (visited.has(child)) continue;
      visited.add(child);
      out.push(child);
      queue.push(child);
    }
  }
  return out;
}

/**
 * Plans rigid bodies from the rendered scene: every mount tree is one rigid
 * compound on its free root, preserving member offsets; locked roots or
 * locked mounted members keep the whole mounted compound fixed; dynamic roots
 * need an explicit positive total mass — declared on the root, or its
 * material density times the declared total material volume — and member
 * profiles never alter the aggregate; no mass is ever guessed from shape or
 * scale. Contact coefficients resolve manual override, then the root's
 * physical material preset, then the run defaults. Articulated robots
 * contribute their current frozen shapes only; this mode has no joint
 * dynamics.
 *
 * Malformed input fails loudly with the baseline untouched: custom uploads
 * still pending or missing, geometry with no usable collider boxes, and
 * mounted items whose host chain never resolves (cycles or missing hosts) are
 * rejected instead of simulated as placeholders.
 */
export function planPhysicsBodies(
  project: Project,
  roots: ReadonlyMap<string, T.Object3D>,
  config: PhysicsConfig = DEFAULT_PHYSICS_CONFIG,
): PhysicsPlan {
  const items = new Map(allItems(project).map((i) => [i.id, i]));
  const childrenOf = mountChildren(project);
  const covered = new Set<string>();
  const blocked: PhysicsPlan["blocked"] = [];
  const bodies: PhysicsBodyPlan[] = [];
  const rejected: string[] = [];
  let dynamicCount = 0;
  for (const item of allItems(project)) {
    if (item.kind === "note" || (item.kind === "component" && item.mount))
      continue;
    const members = [item.id, ...mountedDescendants(childrenOf, item.id)];
    if (!roots.has(item.id)) continue;
    covered.add(item.id);
    const physical: PhysicalProfile | undefined =
      item.kind === "vehicle" || item.kind === "component"
        ? item.physical
        : undefined;
    const memberItems = members
      .map((id) => items.get(id))
      .filter((i): i is NonNullable<typeof i> => !!i);
    const locked = memberItems.some((m) => m.locked);
    const wantsDynamic = physical?.body === "dynamic" && !locked;
    // Only the free root's profile governs the whole compound: presets,
    // overrides and density × volume resolve once, here, at plan time.
    const resolved = resolvePhysicalProfile(physical);
    const massKg = resolved.massKg;
    const rootObj = roots.get(item.id)!;
    rootObj.updateMatrixWorld(true);
    const bodyQuat = new T.Quaternion();
    rootObj.matrixWorld.decompose(new T.Vector3(), bodyQuat, new T.Vector3());
    const bodyPos = new T.Vector3().setFromMatrixPosition(rootObj.matrixWorld);
    const invQuat = bodyQuat.clone().invert();
    const boxes: LocalBox[] = [];
    const unloaded: string[] = [];
    for (const memberId of members) {
      const memberRoot = roots.get(memberId);
      const memberItem = items.get(memberId);
      if (memberRoot && memberItem) covered.add(memberId);
      if (!memberRoot) continue;
      const geometryState = memberRoot.userData.simulationGeometry;
      if (geometryState === "pending" || geometryState === "missing")
        unloaded.push(`${memberItem?.label ?? memberId} (${geometryState})`);
      for (const box of collectWorldBoxes(memberRoot)) {
        const local = box.center.clone().sub(bodyPos).applyQuaternion(invQuat);
        const rotation = invQuat.clone().multiply(box.quaternion);
        boxes.push({
          cx: local.x,
          cy: local.y,
          cz: local.z,
          hx: box.half.x,
          hy: box.half.y,
          hz: box.half.z,
          qx: rotation.x,
          qy: rotation.y,
          qz: rotation.z,
          qw: rotation.w,
        });
      }
    }
    if (unloaded.length)
      rejected.push(
        `"${item.label}" waits on custom model geometry: ${unloaded.join(", ")}. Wait for the upload to finish or remove the placeholder before simulating.`,
      );
    if (!boxes.length) {
      rejected.push(
        `"${item.label}" has no usable collider geometry in the current view.`,
      );
      continue;
    }
    let fixed = true;
    if (wantsDynamic) {
      if (massKg === undefined || !Number.isFinite(massKg) || massKg <= 0) {
        rejected.push(
          `"${item.label}" is marked Dynamic without a positive total mass (kg). Set a total mass — or a material density plus an explicit total material volume — in the Inspector before running; nothing is guessed.`,
        );
      } else if (!isSupportedPhysicalMass(massKg)) {
        rejected.push(
          `"${item.label}" has a total mass of ${massKg.toExponential(3)} kg (${resolved.massSource === "density-volume" ? "density × volume estimate" : "declared"}) outside the physics solver's numeric range (≤${MAX_PHYSICAL_MASS_KG.toExponential(0)} kg, representable in f32). The stored profile values are kept; no substitute mass is used.`,
        );
      } else {
        fixed = false;
        dynamicCount++;
      }
    } else if (physical?.body === "dynamic" && locked) {
      blocked.push({
        rootId: item.id,
        label: item.label,
        reason: "a locked member keeps the whole mounted compound fixed",
      });
    }
    bodies.push({
      rootId: item.id,
      label: item.label,
      fixed,
      massKg: fixed ? null : massKg!,
      friction: resolved.friction ?? config.defaultFriction,
      restitution: resolved.restitution ?? config.defaultRestitution,
      members,
      baseScale: rootObj.scale.x,
      pose: worldPose(rootObj),
      boxes,
    });
  }
  const orphaned = project.items
    .filter(
      (i) =>
        i.kind === "component" &&
        i.mount &&
        roots.has(i.id) &&
        !covered.has(i.id),
    )
    .map((i) => `"${i.label}"`);
  if (orphaned.length)
    rejected.push(
      `Mounted ${orphaned.join(", ")} ${orphaned.length === 1 ? "does" : "do"} not resolve to a free host (cycle or missing host). Fix the mount before simulating.`,
    );
  if (rejected.length)
    throw Error(
      `Rigid-body setup stopped without changing the design: ${rejected.join(" ")}`,
    );
  return { bodies, dynamicCount, blocked };
}

function worldPose(object: T.Object3D): Pose3D {
  const position = new T.Vector3();
  const quaternion = new T.Quaternion();
  const scale = new T.Vector3();
  object.updateMatrixWorld(true);
  object.matrixWorld.decompose(position, quaternion, scale);
  const euler = new T.Euler().setFromQuaternion(quaternion, "XYZ");
  return {
    x: position.x,
    y: position.y,
    z: position.z,
    rx: T.MathUtils.radToDeg(euler.x),
    ry: T.MathUtils.radToDeg(euler.y),
    rz: T.MathUtils.radToDeg(euler.z),
    scale: scale.x,
  };
}

/**
 * Mass properties for a compound of boxes using its resolved total mass:
 * volume-weighted center of mass and a parallel-axis inertia sum, then a
 * principal-axis decomposition so Rapier gets a non-degenerate rotational
 * inertia for asymmetric compounds. Overlapping boxes double-count volume,
 * so the distribution is approximate; the supplied total remains unchanged.
 * Density-derived totals are estimates, not measured masses.
 */
export function massProperties(
  massKg: number,
  boxes: readonly LocalBox[],
): {
  com: [number, number, number];
  principal: [number, number, number];
  frame: [number, number, number, number];
} {
  let volume = 0;
  for (const b of boxes) volume += 8 * b.hx * b.hy * b.hz;
  if (!(volume > 0))
    throw Error("No measurable geometry for the rigid body's compound.");
  const fraction = massKg / volume;
  const com = [0, 0, 0];
  // Inertia about the body origin, row-major symmetric 3x3.
  const inertia = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const rotation = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (const b of boxes) {
    const m = fraction * 8 * b.hx * b.hy * b.hz;
    com[0] += m * b.cx;
    com[1] += m * b.cy;
    com[2] += m * b.cz;
    quaternionToMatrix3(b, rotation);
    // Solid cuboid inertia about its own center (full sizes are 2h), rotated
    // into body axes: S = R·diag(d)·Rᵀ, accumulated per entry.
    const dx = (m / 3) * (b.hy * b.hy + b.hz * b.hz);
    const dy = (m / 3) * (b.hx * b.hx + b.hz * b.hz);
    const dz = (m / 3) * (b.hx * b.hx + b.hy * b.hy);
    const diag = [dx, dy, dz];
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        let sum = 0;
        for (let k = 0; k < 3; k++)
          sum += rotation[i * 3 + k] * diag[k] * rotation[j * 3 + k];
        inertia[i * 3 + j] += sum;
      }
    // Parallel-axis term m(|l|²E − l·lᵀ) about the body origin.
    const r2 = b.cx * b.cx + b.cy * b.cy + b.cz * b.cz;
    inertia[0] += m * (r2 - b.cx * b.cx);
    inertia[4] += m * (r2 - b.cy * b.cy);
    inertia[8] += m * (r2 - b.cz * b.cz);
    inertia[1] -= m * b.cx * b.cy;
    inertia[2] -= m * b.cx * b.cz;
    inertia[5] -= m * b.cy * b.cz;
  }
  inertia[3] = inertia[1];
  inertia[6] = inertia[2];
  inertia[7] = inertia[5];
  for (let i = 0; i < 3; i++) com[i] /= massKg;
  // Shift from the body origin to the center of mass.
  const c2 = com[0] * com[0] + com[1] * com[1] + com[2] * com[2];
  inertia[0] -= massKg * (c2 - com[0] * com[0]);
  inertia[4] -= massKg * (c2 - com[1] * com[1]);
  inertia[8] -= massKg * (c2 - com[2] * com[2]);
  inertia[1] += massKg * com[0] * com[1];
  inertia[2] += massKg * com[0] * com[2];
  inertia[5] += massKg * com[1] * com[2];
  inertia[3] = inertia[1];
  inertia[6] = inertia[2];
  inertia[7] = inertia[5];
  const { values, vectors } = eigenSymmetric3(inertia);
  const principal: [number, number, number] = [
    Math.max(values[0], 1e-9),
    Math.max(values[1], 1e-9),
    Math.max(values[2], 1e-9),
  ];
  // eigenSymmetric3 returns eigenvectors in COLUMNS (v[i*3+k] is component i
  // of eigenvector k); the Jacobi sweeps accumulate proper rotations, so the
  // column basis is right-handed and converts to a quaternion directly.
  const basis = new T.Matrix4().makeBasis(
    new T.Vector3(vectors[0], vectors[3], vectors[6]),
    new T.Vector3(vectors[1], vectors[4], vectors[7]),
    new T.Vector3(vectors[2], vectors[5], vectors[8]),
  );
  const frame = new T.Quaternion().setFromRotationMatrix(basis);
  return {
    com: [com[0], com[1], com[2]],
    principal,
    frame: [frame.x, frame.y, frame.z, frame.w],
  };
}

/** Row-major 3x3 rotation matrix of a box-local quaternion. */
function quaternionToMatrix3(b: LocalBox, out: number[]) {
  const { qx: x, qy: y, qz: z, qw: w } = b;
  const xx = x * x,
    yy = y * y,
    zz = z * z;
  const xy = x * y,
    xz = x * z,
    yz = y * z;
  const wx = w * x,
    wy = w * y,
    wz = w * z;
  out[0] = 1 - 2 * (yy + zz);
  out[1] = 2 * (xy - wz);
  out[2] = 2 * (xz + wy);
  out[3] = 2 * (xy + wz);
  out[4] = 1 - 2 * (xx + zz);
  out[5] = 2 * (yz - wx);
  out[6] = 2 * (xz - wy);
  out[7] = 2 * (yz + wx);
  out[8] = 1 - 2 * (xx + yy);
}

/** Cyclic Jacobi eigendecomposition of a symmetric 3x3 (row-major). */
export function eigenSymmetric3(m: readonly number[]): {
  values: number[];
  vectors: number[];
} {
  const a = [...m];
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 64; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++)
      for (let q = p + 1; q < 3; q++) off += a[p * 3 + q] * a[p * 3 + q];
    if (off <= 1e-28) break;
    for (let p = 0; p < 3; p++)
      for (let q = p + 1; q < 3; q++) {
        const apq = a[p * 3 + q];
        if (Math.abs(apq) <= 1e-30) continue;
        const app = a[p * 3 + p];
        const aqq = a[q * 3 + q];
        const theta = 0.5 * Math.atan2(2 * apq, aqq - app);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        for (let k = 0; k < 3; k++) {
          const akp = a[k * 3 + p];
          const akq = a[k * 3 + q];
          a[k * 3 + p] = c * akp - s * akq;
          a[k * 3 + q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p * 3 + k];
          const aqk = a[q * 3 + k];
          a[p * 3 + k] = c * apk - s * aqk;
          a[q * 3 + k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k * 3 + p];
          const vkq = v[k * 3 + q];
          v[k * 3 + p] = c * vkp - s * vkq;
          v[k * 3 + q] = s * vkp + c * vkq;
        }
      }
  }
  return { values: [a[0], a[4], a[8]], vectors: v };
}

type DynamicEntry = {
  plan: PhysicsBodyPlan;
  body: RAPIER.RigidBody;
};

/** A live Rapier world built from one plan; dispose() frees the WASM world. */
export class PhysicsWorld {
  private disposed = false;
  private dynamics: DynamicEntry[] = [];
  private readonly RAPIER: RapierModule;
  readonly world: RAPIER.World;
  readonly plan: PhysicsPlan;
  readonly config: PhysicsConfig;

  private constructor(
    RAPIER: RapierModule,
    world: RAPIER.World,
    plan: PhysicsPlan,
    config: PhysicsConfig,
  ) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.plan = plan;
    this.config = config;
    try {
      for (const bodyPlan of plan.bodies) {
        if (bodyPlan.boxes.length > MAX_COLLIDERS_PER_BODY)
          throw Error(
            `"${bodyPlan.label}" resolves to ${bodyPlan.boxes.length} collider boxes (max ${MAX_COLLIDERS_PER_BODY}); simplify the model to simulate it.`,
          );
        const desc = bodyPlan.fixed
          ? this.RAPIER.RigidBodyDesc.fixed()
          : this.RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true);
        desc
          .setTranslation(bodyPlan.pose.x, bodyPlan.pose.y, bodyPlan.pose.z)
          .setRotation(eulerToQuaternion(bodyPlan.pose));
        const body = this.world.createRigidBody(desc);
        if (!bodyPlan.fixed) this.dynamics.push({ plan: bodyPlan, body });
        for (const box of bodyPlan.boxes) {
          this.world.createCollider(
            this.RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz)
              .setTranslation(box.cx, box.cy, box.cz)
              .setRotation({ x: box.qx, y: box.qy, z: box.qz, w: box.qw })
              .setDensity(0)
              .setFriction(bodyPlan.friction)
              .setRestitution(bodyPlan.restitution),
            body,
          );
        }
        if (!bodyPlan.fixed) {
          // Applied after the colliders exist: Rapier recomputes mass from
          // attached colliders, so this pins the resolved total on the next step.
          const { com, principal, frame } = massProperties(
            bodyPlan.massKg!,
            bodyPlan.boxes,
          );
          body.setAdditionalMassProperties(
            bodyPlan.massKg!,
            { x: com[0], y: com[1], z: com[2] },
            { x: principal[0], y: principal[1], z: principal[2] },
            { x: frame[0], y: frame[1], z: frame[2], w: frame[3] },
            true,
          );
        }
      }
      // Static ground under the staged design, matching the rendered floor.
      const ground = this.world.createRigidBody(
        this.RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
      );
      this.world.createCollider(
        this.RAPIER.ColliderDesc.cuboid(500, 0.5, 500)
          .setFriction(this.config.defaultFriction)
          .setRestitution(this.config.defaultRestitution),
        ground,
      );
    } catch (error) {
      // Never leak a half-built WASM world when a body is rejected.
      this.dispose();
      throw error;
    }
  }

  static async create(
    project: Project,
    roots: ReadonlyMap<string, T.Object3D>,
    config: PhysicsConfig = DEFAULT_PHYSICS_CONFIG,
  ): Promise<PhysicsWorld> {
    const plan = planPhysicsBodies(project, roots, config);
    const RAPIER = await loadRapier();
    const world = new RAPIER.World(new RAPIER.Vector3(0, -config.gravity, 0));
    world.timestep = SAMPLE_STEP;
    return new PhysicsWorld(RAPIER, world, plan, config);
  }

  /** Effective total mass of a dynamic root, as seen by the engine.
   * Rapier commits newly assigned mass properties on its first step. */
  bodyMass(rootId: string): number | null {
    const entry = this.dynamics.find((d) => d.plan.rootId === rootId);
    return entry ? entry.body.mass() : null;
  }

  /** True when any collider of the body currently touches another body. */
  hasContact(rootId: string): boolean {
    const entry = this.dynamics.find((d) => d.plan.rootId === rootId);
    if (!entry) return false;
    // A compound's contact can live on a mounted child's collider alone.
    let touching = false;
    for (let i = 0; i < entry.body.numColliders() && !touching; i++)
      this.world.contactPairsWith(entry.body.collider(i), () => {
        touching = true;
      });
    return touching;
  }

  setGravity(magnitude: number) {
    const valid = validateGravity(magnitude);
    if (valid === null) return;
    this.config.gravity = valid;
    this.world.gravity = new this.RAPIER.Vector3(0, -valid, 0);
  }

  /** Advance exactly one fixed step. */
  step() {
    if (this.disposed) return;
    this.world.step();
  }

  /**
   * Free-root world poses after the last step (dynamic bodies only). Throws
   * — stopping the run — when a body reaches a non-finite or out-of-range
   * pose: the editor clamps poses to ±MAX_POSE_COORDINATE, so emitting such a
   * frame would silently desynchronize the renderer from the solver.
   */
  poses(): Map<string, Pose3D> {
    const out = new Map<string, Pose3D>();
    if (this.disposed) return out;
    const quaternion = new T.Quaternion();
    const euler = new T.Euler();
    for (const { plan, body } of this.dynamics) {
      const t = body.translation();
      const r = body.rotation();
      quaternion.set(r.x, r.y, r.z, r.w);
      euler.setFromQuaternion(quaternion, "XYZ");
      const rx = T.MathUtils.radToDeg(euler.x);
      const ry = T.MathUtils.radToDeg(euler.y);
      const rz = T.MathUtils.radToDeg(euler.z);
      if (![t.x, t.y, t.z, rx, ry, rz].every(Number.isFinite))
        throw Error(
          `Rigid-body run stopped: "${plan.label}" reached a non-finite pose; the solver diverged instead of producing a frame. Simplify the compound's contact geometry before retrying.`,
        );
      if (
        Math.abs(t.x) > MAX_POSE_COORDINATE ||
        Math.abs(t.y) > MAX_POSE_COORDINATE ||
        Math.abs(t.z) > MAX_POSE_COORDINATE
      )
        throw Error(
          `Rigid-body run stopped: "${plan.label}" left the editable workspace (position ${t.x.toFixed(1)}, ${t.y.toFixed(1)}, ${t.z.toFixed(1)} m; poses stay within ±${MAX_POSE_COORDINATE} m). Move the design closer to the origin or support the body — the pose was not clamped.`,
        );
      out.set(plan.rootId, {
        x: t.x,
        y: t.y,
        z: t.z,
        rx,
        ry,
        rz,
        scale: plan.baseScale,
      });
    }
    return out;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.dynamics = [];
    this.world.free();
  }
}

const eulerToQuaternion = (pose: Pose3D) => {
  const quaternion = new T.Quaternion().setFromEuler(
    new T.Euler(
      T.MathUtils.degToRad(pose.rx),
      T.MathUtils.degToRad(pose.ry),
      T.MathUtils.degToRad(pose.rz),
      "XYZ",
    ),
  );
  return { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w };
};
