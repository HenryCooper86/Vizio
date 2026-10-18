import { describe, expect, it } from "vitest";
import * as T from "three";
import { marqueeSelection, projectedScreenBounds } from "./selection";

const viewport = { left: 0, top: 0, width: 800, height: 600 };

function cameraLookingFrom(position: [number, number, number]) {
  const camera = new T.PerspectiveCamera(
    45,
    viewport.width / viewport.height,
    0.1,
    100,
  );
  camera.position.set(...position);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

function boxRoot(min: [number, number, number], max: [number, number, number]) {
  const root = new T.Group();
  const size = new T.Vector3(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const mesh = new T.Mesh(new T.BoxGeometry(size.x, size.y, size.z));
  mesh.position.set(
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  );
  root.add(mesh);
  root.updateMatrixWorld(true);
  return root;
}

function screenPoint(camera: T.PerspectiveCamera, point: T.Vector3) {
  const projected = point.clone().project(camera);
  return {
    x: ((projected.x + 1) / 2) * viewport.width,
    y: ((1 - projected.y) / 2) * viewport.height,
  };
}

describe("projectedScreenBounds", () => {
  it("projects posed model bounds and ignores helper geometry", () => {
    const camera = cameraLookingFrom([4, 3, 6]);
    const root = boxRoot([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]);
    root.position.set(1, 0.5, 0);
    root.rotation.y = Math.PI / 6;
    root.updateMatrixWorld(true);
    const expected = new T.Box3().setFromObject(root);
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      const corner = screenPoint(
        camera,
        new T.Vector3(
          i & 1 ? expected.max.x : expected.min.x,
          i & 2 ? expected.max.y : expected.min.y,
          i & 4 ? expected.max.z : expected.min.z,
        ),
      );
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
    // Helper/coverage geometry must not widen the selectable rectangle.
    const helper = new T.Mesh(new T.BoxGeometry(20, 20, 20));
    helper.userData.noPick = true;
    helper.userData.explosionExclude = true;
    helper.position.set(-30, 0, 0);
    root.add(helper);
    root.updateMatrixWorld(true);
    const bounds = projectedScreenBounds(root, camera, viewport)!;
    expect(bounds).toBeDefined();
    expect(bounds.x).toBeCloseTo(minX, 6);
    expect(bounds.y).toBeCloseTo(minY, 6);
    expect(bounds.x + bounds.width).toBeCloseTo(maxX, 6);
    expect(bounds.y + bounds.height).toBeCloseTo(maxY, 6);
  });

  it("excludes invisible geometry and subtrees hidden from the camera", () => {
    const camera = cameraLookingFrom([4, 3, 6]);
    const invisible = boxRoot([-1, -1, -1], [1, 1, 1]);
    invisible.visible = false;
    expect(projectedScreenBounds(invisible, camera, viewport)).toBeNull();
    const isolated = boxRoot([-1, -1, -1], [1, 1, 1]);
    isolated.traverse((object) => object.layers.disable(0));
    expect(projectedScreenBounds(isolated, camera, viewport)).toBeNull();
    expect(projectedScreenBounds(new T.Group(), camera, viewport)).toBeNull();
  });

  it("selects a visible limb even when its structural parent has no camera layer", () => {
    const camera = cameraLookingFrom([0, 0, 10]);
    const root = boxRoot([-1, -1, -1], [1, 1, 1]);
    root.layers.disable(0);
    const topLeft = screenPoint(camera, new T.Vector3(-1, 1, 1));
    const bottomRight = screenPoint(camera, new T.Vector3(1, -1, 1));
    const bounds = projectedScreenBounds(root, camera, viewport)!;
    expect(bounds.x).toBeCloseTo(topLeft.x, 6);
    expect(bounds.y).toBeCloseTo(topLeft.y, 6);
    expect(bounds.width).toBeCloseTo(bottomRight.x - topLeft.x, 6);
    expect(bounds.height).toBeCloseTo(bottomRight.y - topLeft.y, 6);
  });

  it("clips boxes that straddle the near plane to finite on-screen bounds", () => {
    const camera = new T.PerspectiveCamera(
      45,
      viewport.width / viewport.height,
      0.1,
      100,
    );
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld(true);
    // The box reaches from behind the near plane to well in front of it.
    const root = boxRoot([-1, -1, 0.05], [1, 1, -4]);
    const bounds = projectedScreenBounds(root, camera, viewport)!;
    expect(bounds).toBeDefined();
    for (const value of [
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
    ] as const) {
      expect(Number.isFinite(value)).toBe(true);
      expect(Math.abs(value)).toBeLessThan(1e7);
    }
    // Every in-front sample of the box projects inside the clipped rectangle.
    for (let ix = 0; ix <= 10; ix++)
      for (let iy = 0; iy <= 10; iy++)
        for (let iz = 0; iz <= 10; iz++) {
          const z = 0.05 + (iz / 10) * (-4 - 0.05);
          if (z > -camera.near) continue;
          const point = screenPoint(
            camera,
            new T.Vector3(-1 + (ix / 10) * 2, -1 + (iy / 10) * 2, z),
          );
          expect(point.x).toBeGreaterThanOrEqual(bounds.x - 1e-6);
          expect(point.x).toBeLessThanOrEqual(bounds.x + bounds.width + 1e-6);
          expect(point.y).toBeGreaterThanOrEqual(bounds.y - 1e-6);
          expect(point.y).toBeLessThanOrEqual(bounds.y + bounds.height + 1e-6);
        }
  });

  it("excludes boxes behind the camera or outside the frustum", () => {
    const camera = new T.PerspectiveCamera(
      45,
      viewport.width / viewport.height,
      0.1,
      100,
    );
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld(true);
    expect(
      projectedScreenBounds(boxRoot([-1, -1, 1], [1, 1, 3]), camera, viewport),
    ).toBeNull();
    expect(
      projectedScreenBounds(
        boxRoot([50, -1, -20], [51, 1, -21]),
        camera,
        viewport,
      ),
    ).toBeNull();
    expect(
      projectedScreenBounds(
        boxRoot([-1, 60, -20], [1, 61, -21]),
        camera,
        viewport,
      ),
    ).toBeNull();
  });

  it("rejects far-clipped assets and clips the visible portion of a depth-straddling box", () => {
    const camera = new T.PerspectiveCamera(
      45,
      viewport.width / viewport.height,
      0.1,
      10,
    );
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld(true);
    expect(
      projectedScreenBounds(
        boxRoot([-1, -1, -31], [1, 1, -29]),
        camera,
        viewport,
      ),
    ).toBeNull();
    const bounds = projectedScreenBounds(
      boxRoot([1, -1, -30], [10, 1, -9]),
      camera,
      viewport,
    )!;
    const left = screenPoint(camera, new T.Vector3(1, 0, -10)).x;
    const right = screenPoint(camera, new T.Vector3(10, 0, -9)).x;
    expect(bounds.x).toBeCloseTo(left, 6);
    expect(bounds.width).toBeCloseTo(right - left, 6);
  });
});

describe("marqueeSelection", () => {
  it("selects touching roots in document order and skips excluded ones", () => {
    const camera = cameraLookingFrom([0, 2, 10]);
    const left = boxRoot([-2, -0.5, -0.5], [-1, 0.5, 0.5]),
      right = boxRoot([1, -0.5, -0.5], [2, 0.5, 0.5]),
      hidden = boxRoot([4, -0.5, -0.5], [5, 0.5, 0.5]);
    hidden.visible = false;
    const roots = new Map<string, T.Object3D>([
      ["left", left],
      ["right", right],
      ["hidden", hidden],
    ]);
    const leftRect = projectedScreenBounds(left, camera, viewport)!,
      rightRect = projectedScreenBounds(right, camera, viewport)!;
    // A rectangle ending exactly on the right root's edge still selects it.
    const touching = {
      x: leftRect.x - 5,
      y: leftRect.y - 5,
      width: rightRect.x - leftRect.x + 5,
      height: 10,
    };
    expect(marqueeSelection(roots, camera, viewport, touching)).toEqual([
      "left",
      "right",
    ]);
    const away = { x: 10, y: 10, width: 5, height: 5 };
    expect(marqueeSelection(roots, camera, viewport, away)).toEqual([]);
  });
});
