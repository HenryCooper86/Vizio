import * as T from "three";
import { OBB } from "three/addons/math/OBB.js";
import { robotAssembly } from "../robotics/registry";
import type { ComponentItem, Project, VehicleItem } from "../model/types";

export type CollisionTarget = {
  itemId: string;
  partId?: string;
  label: string;
};
export type CollisionFinding = {
  id: string;
  a: CollisionTarget;
  b: CollisionTarget;
};

/**
 * World-space slack in meters. Mesh bounds that penetrate less than this are
 * reported as touching, not colliding: mounted faces and floating-point noise
 * must not flag, real interpenetration must. Scale is metric (vehicles ~4.5 m,
 * the smallest catalog parts ~8 mm), so 0.1 mm sits far below any real overlap.
 */
export const TOUCH_TOLERANCE = 1e-4;

/** Relative column correlation above which a transform counts as sheared. */
const SHEAR_EPSILON = 1e-6;
export type CollisionInspection = {
  findings: CollisionFinding[];
  volumes: readonly { target: CollisionTarget; obb: OBB }[];
};

type CollisionItem = {
  id: string;
  label: string;
  mountHostId?: string;
  partLabel: Map<string, string>;
  partParent: Map<string, string | null>;
};

type MeshRef = {
  mesh: T.Mesh;
  instance?: number;
  partId?: string;
  fallbackName: string;
};

type Volume = {
  key: string;
  target: CollisionTarget;
  item: CollisionItem;
  /** World bounds of the mesh's local bounding box, not its exact surface. */
  obb: OBB;
  /** Same bounds shrunk by half the touch tolerance for the SAT narrow phase. */
  probe: OBB;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

/** Checkable placements: the vehicle and every component; notes are prose. */
function checkableItems(project: Project): CollisionItem[] {
  const raw: (VehicleItem | ComponentItem)[] = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items.filter((i): i is ComponentItem => i.kind === "component"),
  ];
  // Disambiguate duplicated display names the way revision diffs do: expose a
  // short id prefix only when another checkable item shares the label.
  const idsByLabel = new Map<string, string[]>();
  for (const item of raw) {
    const base = item.label || item.asset;
    const ids = idsByLabel.get(base);
    if (ids) ids.push(item.id);
    else idsByLabel.set(base, [item.id]);
  }
  const labels = new Map<string, string>();
  for (const [base, ids] of idsByLabel) {
    if (ids.length === 1) {
      labels.set(ids[0], base);
      continue;
    }
    for (const id of ids) {
      let length = Math.min(8, id.length);
      while (
        length < id.length &&
        ids.some(
          (other) => other !== id && other.startsWith(id.slice(0, length)),
        )
      )
        length++;
      labels.set(id, `${base} [${id.slice(0, length)}]`);
    }
  }
  return raw.map((item) => {
    const parts = robotAssembly(item.asset)?.parts ?? [];
    return {
      id: item.id,
      label: labels.get(item.id)!,
      mountHostId: item.kind === "component" ? item.mount?.hostId : undefined,
      partLabel: new Map(parts.map((p) => [p.id, p.label])),
      partParent: new Map(parts.map((p) => [p.id, p.parentId])),
    };
  });
}

/**
 * Collect displayed meshes: helper sprites, coverage discs, and hidden
 * subtrees carry no geometry contract, so invisible or excluded branches
 * (including flagged ancestors) are pruned exactly like display bounds.
 */
function collectMeshes(root: T.Object3D): MeshRef[] {
  const meshes: MeshRef[] = [];
  const visit = (
    object: T.Object3D,
    partId: string | undefined,
    fallbackName: string,
  ) => {
    if (
      !object.visible ||
      object.userData.noPick ||
      object.userData.explosionExclude
    )
      return;
    const ownPartId = object.userData.robotPartId;
    const nextPartId = typeof ownPartId === "string" ? ownPartId : partId;
    const nextName = object.name || fallbackName;
    if ((object as T.Mesh).isMesh) {
      const mesh = object as T.Mesh;
      const count = (mesh as T.InstancedMesh).isInstancedMesh
        ? (mesh as T.InstancedMesh).count
        : 1;
      for (let instance = 0; instance < count; instance++)
        meshes.push({
          mesh,
          ...((mesh as T.InstancedMesh).isInstancedMesh ? { instance } : {}),
          partId: nextPartId,
          fallbackName: nextName,
        });
    }
    for (const child of object.children) visit(child, nextPartId, nextName);
  };
  visit(root, undefined, "");
  return meshes;
}

const localCenter = new T.Vector3();
const localHalf = new T.Vector3();
const worldCenter = new T.Vector3();
const columnX = new T.Vector3();
const columnY = new T.Vector3();
const columnZ = new T.Vector3();
const corner = new T.Vector3();
const instanceMatrix = new T.Matrix4();
const instanceWorld = new T.Matrix4();

/**
 * Build one mesh's world-space bounds. The center is transformed by the full
 * world matrix (OBB.applyMatrix4 would skip the rotation), and the box frame
 * is taken from the orthonormalized matrix columns so uniform and non-uniform
 * scales stay exact. Sheared frames have no valid oriented box, so they fall
 * back to a conservative world AABB rather than a silently wrong OBB.
 */
function buildVolume(ref: MeshRef, item: CollisionItem): Volume | undefined {
  const { mesh } = ref;
  mesh.updateWorldMatrix(true, false);
  const geometry = mesh.geometry;
  // Shared with display bounds: compute once, reuse the cached box afterwards.
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box || box.isEmpty()) return undefined;
  box.getCenter(localCenter);
  box.getSize(localHalf).multiplyScalar(0.5);
  if (localHalf.x <= 0 || localHalf.y <= 0 || localHalf.z <= 0)
    return undefined;
  let matrix = mesh.matrixWorld;
  if (ref.instance !== undefined) {
    (mesh as T.InstancedMesh).getMatrixAt(ref.instance, instanceMatrix);
    matrix = instanceWorld.multiplyMatrices(mesh.matrixWorld, instanceMatrix);
  }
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
  const obb = new OBB();
  worldCenter.copy(localCenter).applyMatrix4(matrix);
  if (sheared) {
    const min = new T.Vector3(Infinity, Infinity, Infinity);
    const max = new T.Vector3(-Infinity, -Infinity, -Infinity);
    for (const ox of [-1, 1])
      for (const oy of [-1, 1])
        for (const oz of [-1, 1]) {
          corner
            .set(
              localCenter.x + ox * localHalf.x,
              localCenter.y + oy * localHalf.y,
              localCenter.z + oz * localHalf.z,
            )
            .applyMatrix4(matrix);
          min.min(corner);
          max.max(corner);
        }
    obb.center.copy(min).add(max).multiplyScalar(0.5);
    obb.halfSize.copy(max).sub(min).multiplyScalar(0.5);
    obb.rotation.identity();
  } else {
    obb.center.copy(worldCenter);
    obb.halfSize.set(localHalf.x * sx, localHalf.y * sy, localHalf.z * sz);
    obb.rotation.set(
      e[0] / sx,
      e[4] / sy,
      e[8] / sz,
      e[1] / sx,
      e[5] / sy,
      e[9] / sz,
      e[2] / sx,
      e[6] / sy,
      e[10] / sz,
    );
  }
  // Each face is inset by half the tolerance. Rotated boxes can therefore
  // have a slightly larger effective slack along a shared separating axis.
  const shrink = TOUCH_TOLERANCE / 2;
  if (
    obb.halfSize.x <= shrink ||
    obb.halfSize.y <= shrink ||
    obb.halfSize.z <= shrink
  )
    return undefined;
  const probe = new OBB();
  probe.center.copy(obb.center);
  probe.rotation.copy(obb.rotation);
  probe.halfSize.set(
    obb.halfSize.x - shrink,
    obb.halfSize.y - shrink,
    obb.halfSize.z - shrink,
  );
  const r = obb.rotation.elements,
    h = obb.halfSize,
    ex = Math.abs(r[0]) * h.x + Math.abs(r[3]) * h.y + Math.abs(r[6]) * h.z,
    ey = Math.abs(r[1]) * h.x + Math.abs(r[4]) * h.y + Math.abs(r[7]) * h.z,
    ez = Math.abs(r[2]) * h.x + Math.abs(r[5]) * h.y + Math.abs(r[8]) * h.z;
  // Only catalog rigs own selectable parts; uploaded extras are not robot identities.
  const partId = item.partParent.size ? ref.partId : undefined;
  return {
    key: JSON.stringify([item.id, partId ?? null]),
    target: {
      itemId: item.id,
      ...(partId ? { partId } : {}),
      label: partId
        ? `${item.label} · ${item.partLabel.get(partId) ?? (ref.fallbackName || partId)}`
        : item.label,
    },
    item,
    obb,
    probe,
    minX: obb.center.x - ex,
    maxX: obb.center.x + ex,
    minY: obb.center.y - ey,
    maxY: obb.center.y + ey,
    minZ: obb.center.z - ez,
    maxZ: obb.center.z + ez,
  };
}

/**
 * True when a pair of semantic targets is declared attached rather than
 * colliding: meshes within one item or one robot part, robot parts joined by
 * a direct joint (parent/child), and a component mounted on its declared
 * host. Siblings that share a host and indirect ancestors stay checkable.
 */
function pairSuppressed(a: Volume, b: Volume): boolean {
  if (a.item === b.item) {
    const pa = a.target.partId,
      pb = b.target.partId;
    if (!pa || !pb) return true;
    const parentA = a.item.partParent.get(pa);
    const parentB = b.item.partParent.get(pb);
    if (parentA === undefined || parentB === undefined) return false;
    return parentA === pb || parentB === pa;
  }
  return a.item.mountHostId === b.item.id || b.item.mountHostId === a.item.id;
}

/**
 * Approximate mesh-bounds collision check for placed designs: intersecting
 * oriented mesh bounds (Three.js OBB) between semantic targets — items and,
 * for robots, distinct non-adjacent parts. Broad phase sweeps world AABBs;
 * findings dedupe mesh hits into one pair and sort by stable id. This is a
 * design-review approximation, not exact CAD or physics interference.
 */
export function inspectCollisions(
  project: Project,
  roots: ReadonlyMap<string, T.Object3D>,
): CollisionInspection {
  const items = checkableItems(project);
  const volumes: Volume[] = [];
  for (const item of items) {
    const root = roots.get(item.id);
    if (!root) continue;
    for (const ref of collectMeshes(root)) {
      const volume = buildVolume(ref, item);
      if (volume) volumes.push(volume);
    }
  }
  volumes.sort((a, b) => a.minX - b.minX);
  const findings = new Map<string, CollisionFinding>();
  for (let i = 0; i < volumes.length; i++) {
    const a = volumes[i];
    for (let j = i + 1; j < volumes.length; j++) {
      const b = volumes[j];
      if (b.minX > a.maxX) break;
      if (
        b.minY > a.maxY ||
        a.minY > b.maxY ||
        b.minZ > a.maxZ ||
        a.minZ > b.maxZ
      )
        continue;
      if (a.key === b.key || pairSuppressed(a, b)) continue;
      const key = JSON.stringify(
        a.key < b.key ? [a.key, b.key] : [b.key, a.key],
      );
      if (findings.has(key)) continue;
      if (a.probe.intersectsOBB(b.probe))
        findings.set(
          key,
          a.key < b.key
            ? { id: key, a: a.target, b: b.target }
            : { id: key, a: b.target, b: a.target },
        );
    }
  }
  return {
    findings: [...findings.values()].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    ),
    volumes,
  };
}

/** Collision-only consumers do not need to retain the inspection geometry. */
export function findCollisions(
  project: Project,
  roots: ReadonlyMap<string, T.Object3D>,
): CollisionFinding[] {
  return inspectCollisions(project, roots).findings;
}
