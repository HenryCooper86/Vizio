import * as T from "three";
import { modelBounds } from "./explosion";
import { boundsOverlap } from "../editor/selection";
import type { Bounds } from "../editor/geometry";

/** Rendered canvas viewport in client pixel coordinates. */
export type ScreenViewport = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** Corner order is the 3-bit index over (min/max) per axis. */
function boxCorners(box: T.Box3): T.Vector3[] {
  return Array.from({ length: 8 }, (_, i) => {
    const point = new T.Vector3(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z,
    );
    return point;
  });
}

/** The 12 box edges: corner pairs that differ in exactly one axis bit. */
const BOX_EDGES: readonly (readonly [number, number])[] = (() => {
  const edges: [number, number][] = [];
  for (let a = 0; a < 8; a++)
    for (const bit of [1, 2, 4]) {
      const b = a ^ bit;
      if (b > a) edges.push([a, b]);
    }
  return edges;
})();

/**
 * Project visible geometry bounds into the viewport. Layer masks are tested
 * on meshes, not structural parents: collision isolation can render a robot
 * limb while its root is on another layer. Clip box edges to the camera's
 * near/far depth interval before perspective division. This remains a
 * conservative whole-asset test; occlusion is not resolved.
 */
export function projectedScreenBounds(
  root: T.Object3D,
  camera: T.PerspectiveCamera,
  viewport: ScreenViewport,
): Bounds | null {
  if (viewport.width <= 0 || viewport.height <= 0) return null;
  const box = modelBounds(root, camera.layers);
  if (box.isEmpty()) return null;
  camera.updateMatrixWorld();
  const corners = boxCorners(box);
  for (const corner of corners) corner.applyMatrix4(camera.matrixWorldInverse);
  const near = -camera.near,
    far = -camera.far;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const projected = new T.Vector3();
  for (const [a, b] of BOX_EDGES) {
    const start = corners[a],
      end = corners[b];
    const dz = end.z - start.z;
    let from = 0,
      to = 1;
    if (dz === 0) {
      if (start.z > near || start.z < far) continue;
    } else {
      const nearAt = (near - start.z) / dz;
      const farAt = (far - start.z) / dz;
      from = Math.max(0, Math.min(nearAt, farAt));
      to = Math.min(1, Math.max(nearAt, farAt));
      if (from > to) continue;
    }
    for (let endpoint = 0; endpoint < 2; endpoint++) {
      projected
        .copy(start)
        .lerp(end, endpoint === 0 ? from : to)
        .applyMatrix4(camera.projectionMatrix);
      minX = Math.min(minX, projected.x);
      maxX = Math.max(maxX, projected.x);
      minY = Math.min(minY, projected.y);
      maxY = Math.max(maxY, projected.y);
    }
  }
  if (minX === Infinity) return null;
  const left = viewport.left + ((minX + 1) / 2) * viewport.width;
  const right = viewport.left + ((maxX + 1) / 2) * viewport.width;
  const top = viewport.top + ((1 - maxY) / 2) * viewport.height;
  const bottom = viewport.top + ((1 - minY) / 2) * viewport.height;
  if (
    right < viewport.left ||
    left > viewport.left + viewport.width ||
    bottom < viewport.top ||
    top > viewport.top + viewport.height
  )
    return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Root ids whose visible projected bounds touch the drag rectangle. */
export function marqueeSelection(
  roots: ReadonlyMap<string, T.Object3D>,
  camera: T.PerspectiveCamera,
  viewport: ScreenViewport,
  rectangle: Bounds,
): string[] {
  const ids: string[] = [];
  for (const [id, root] of roots) {
    const bounds = projectedScreenBounds(root, camera, viewport);
    if (bounds && boundsOverlap(rectangle, bounds)) ids.push(id);
  }
  return ids;
}
