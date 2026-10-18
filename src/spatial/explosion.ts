import * as T from "three";

export type ExplosionMode = "materials" | "assembly";
export function normalizedExplosion(amount: number) {
  return Number.isFinite(amount) ? T.MathUtils.clamp(amount, 0, 1) : 0;
}

function modelMeshes(root: T.Object3D, layers?: T.Layers) {
  const meshes: T.Mesh[] = [];
  function visit(object: T.Object3D) {
    if (
      !object.visible ||
      object.userData.noPick ||
      object.userData.explosionExclude
    )
      return;
    if ((object as T.Mesh).isMesh && (!layers || object.layers.test(layers)))
      meshes.push(object as T.Mesh);
    object.children.forEach(visit);
  }
  visit(root);
  return meshes;
}
function meshesBounds(meshes: T.Mesh[]) {
  const bounds = new T.Box3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    let box: T.Box3 | null;
    if (mesh instanceof T.InstancedMesh) {
      if (!mesh.boundingBox) mesh.computeBoundingBox();
      box = mesh.boundingBox;
    } else {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      box = mesh.geometry.boundingBox;
    }
    if (box) bounds.union(box.clone().applyMatrix4(mesh.matrixWorld));
  }
  return bounds;
}
/** Displayed geometry only: coverage discs must not distort framing or selection. */
export function modelBounds(root: T.Object3D, layers?: T.Layers) {
  return meshesBounds(modelMeshes(root, layers));
}

type Pose = {
  object: T.Object3D;
  position: T.Vector3;
  quaternion: T.Quaternion;
  scale: T.Vector3;
  matrix: T.Matrix4;
};
type Movement = { object: T.Object3D; offset: T.Vector3 };

function fallbackDirection(index: number, count: number) {
  const y = count === 1 ? 0 : 1 - (2 * (index + 0.5)) / count;
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  const radius = Math.sqrt(1 - y * y);
  return new T.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
}
function offsetFrom(
  center: T.Vector3,
  origin: T.Vector3,
  size: number,
  index: number,
  count: number,
) {
  const direction = center.clone().sub(origin);
  if (direction.length() < size * 0.05)
    direction.copy(fallbackDirection(index, count));
  return direction.normalize().multiplyScalar(size * (0.45 + index * 0.06));
}

/** Presentation transforms are private to the renderer, never stored in a project. */
export class ExplosionLayout {
  private poses: Pose[] = [];
  private materials: Movement[] = [];
  private assembly: Movement[] = [];

  /** Call after restore, once authored geometry or an item's source pose changes. */
  capture(roots: T.Object3D[]) {
    this.poses = [];
    this.materials = [];
    this.assembly = [];
    const sceneBounds = new T.Box3();
    const bounds = roots.map((root) => {
      root.updateWorldMatrix(true, true);
      root.traverse((object) =>
        this.poses.push({
          object,
          position: object.position.clone(),
          quaternion: object.quaternion.clone(),
          scale: object.scale.clone(),
          matrix: object.matrix.clone(),
        }),
      );
      const bound = modelBounds(root);
      sceneBounds.union(bound);
      return bound;
    });
    const sceneCenter = sceneBounds.getCenter(new T.Vector3());
    const sceneSize = Math.max(
      sceneBounds.getSize(new T.Vector3()).length(),
      0.01,
    );
    roots.forEach((root, rootIndex) => {
      if (roots.length > 1)
        this.assembly.push({
          object: root,
          offset: offsetFrom(
            bounds[rootIndex].getCenter(new T.Vector3()),
            sceneCenter,
            sceneSize,
            rootIndex,
            roots.length,
          ),
        });
      const meshes = modelMeshes(root);
      const semantic = new Map<T.Material, string>();
      // Procedural models cache their materials by color/finish; authored models
      // carry the same semantic finish in the material name or userData.
      root.traverse((object) => {
        const cache = object.userData.materials;
        if (cache instanceof Map)
          for (const [key, material] of cache)
            if (typeof key === "string")
              semantic.set(material, key.split("-").pop()!);
      });
      const groups = new Map<string, T.Mesh[]>();
      for (const mesh of meshes) {
        const materialList = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        const key = materialList
          .map((material) =>
            String(
              material.userData.finish ??
                semantic.get(material) ??
                (material.name
                  ? material.name.toLowerCase().split(/[._ -]/)[0]
                  : material.uuid),
            ),
          )
          .join("|");
        const group = groups.get(key) ?? [];
        group.push(mesh);
        groups.set(key, group);
      }
      // One shared material may still contain real independently modeled parts.
      // A single mesh is left intact: no invented internal structure.
      const layers =
        groups.size === 1 ? meshes.map((mesh) => [mesh]) : [...groups.values()];
      if (layers.length < 2) return;
      const center = bounds[rootIndex].getCenter(new T.Vector3());
      const size = Math.max(
        bounds[rootIndex].getSize(new T.Vector3()).length(),
        0.001,
      );
      layers.forEach((layer, index) => {
        const offset = offsetFrom(
          meshesBounds(layer).getCenter(new T.Vector3()),
          center,
          size,
          index,
          layers.length,
        );
        layer.forEach((object) => this.materials.push({ object, offset }));
      });
    });
  }

  restore() {
    for (const pose of this.poses) {
      pose.object.position.copy(pose.position);
      pose.object.quaternion.copy(pose.quaternion);
      pose.object.scale.copy(pose.scale);
      pose.object.matrix.copy(pose.matrix);
      pose.object.matrixWorldNeedsUpdate = true;
    }
  }

  apply(value: number, mode: ExplosionMode) {
    this.restore();
    const amount = normalizedExplosion(value);
    if (!amount) return;
    const movements = mode === "assembly" ? this.assembly : this.materials;
    // Capture targets before moving parents, then apply in hierarchy order so
    // nested meshes receive precisely one world-space translation each.
    const targets = movements.map(({ object, offset }) => ({
      object,
      target: object
        .getWorldPosition(new T.Vector3())
        .addScaledVector(offset, amount),
    }));
    const depth = (object: T.Object3D): number =>
      object.parent ? 1 + depth(object.parent) : 0;
    targets.sort((a, b) => depth(a.object) - depth(b.object));
    for (const { object, target } of targets) {
      if (object.parent) {
        object.parent.updateWorldMatrix(true, false);
        object.parent.worldToLocal(target);
      }
      object.position.copy(target);
      if (object.matrixAutoUpdate) object.updateMatrix();
      else {
        object.matrix.setPosition(target);
        object.matrixWorldNeedsUpdate = true;
      }
      object.updateWorldMatrix(false, true);
    }
  }
}
