import * as T from "three";
import type { Vec3 } from "../robotics/types";
import { cross, dot } from "../robotics/math";
export function jointDragValue(
  startValue: number,
  startDirection: Vec3,
  currentDirection: Vec3,
  axis: Vec3,
): number {
  return (
    startValue +
    (Math.atan2(
      dot(axis, cross(startDirection, currentDirection)),
      dot(startDirection, currentDirection),
    ) *
      180) /
      Math.PI
  );
}
export type JointCallbacks = {
  begin: (itemId: string, controlId: string) => boolean;
  preview: (value: number) => void;
  commit: () => void;
  cancel: () => void;
};
export type JointHandle = {
  itemId: string;
  controlId: string;
  unit: "deg" | "mm";
  value: number;
  min: number;
  max: number;
  origin: T.Vector3;
  axis: T.Vector3;
  radius: number;
  scale: number;
  gain: number;
};
export function createRobotJointControls(
  scene: T.Scene,
  camera: T.Camera,
  element: HTMLCanvasElement,
  callbacks: JointCallbacks,
  setOrbit: (enabled: boolean) => void,
) {
  const root = new T.Group();
  root.name = "robot-joint-handle";
  scene.add(root);
  root.visible = false;
  const material = new T.MeshBasicMaterial({
    color: "#246bce",
    depthTest: false,
    transparent: true,
    opacity: 0.9,
  });
  const ring = new T.Mesh(new T.TorusGeometry(1, 0.035, 8, 64), material),
    knob = new T.Mesh(new T.SphereGeometry(0.11, 12, 8), material),
    line = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 2, 8), material);
  line.rotation.z = Math.PI / 2;
  root.add(ring, knob, line);
  root.renderOrder = 999;
  root.traverse((o) => (o.renderOrder = 999));
  let config: JointHandle | null = null,
    active: {
      pointer: number;
      config: JointHandle;
      plane: T.Plane;
      last: T.Vector3;
      value: number;
      start: T.Vector3;
    } | null = null;
  function ray(e: PointerEvent) {
    const r = element.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        (-(e.clientY - r.top) / r.height) * 2 + 1,
      ),
      camera,
    );
    return ray;
  }
  function cancel() {
    if (active) {
      active = null;
      callbacks.cancel();
      setOrbit(true);
    }
  }
  const down = (e: PointerEvent) => {
    if (active) {
      e.stopImmediatePropagation();
      return;
    }
    if (!config || !root.visible || e.button !== 0) return;
    const r = ray(e);
    root.updateMatrixWorld(true);
    if (
      !r.intersectObjects(config.unit === "deg" ? [ring, knob] : [knob, line])
        .length
    )
      return;
    const c = config,
      normal =
        c.unit === "deg"
          ? c.axis.clone()
          : new T.Vector3()
              .subVectors(camera.getWorldPosition(new T.Vector3()), c.origin)
              .normalize();
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, c.origin),
      point = r.ray.intersectPlane(plane, new T.Vector3());
    if (!point || Math.abs(r.ray.direction.dot(normal)) < 1e-5) return;
    if (!callbacks.begin(c.itemId, c.controlId)) return;
    active = {
      pointer: e.pointerId,
      config: c,
      plane,
      last: point.clone().sub(c.origin).normalize(),
      value: c.value,
      start: point.clone(),
    };
    setOrbit(false);
    e.preventDefault();
    e.stopImmediatePropagation();
    element.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const a = active;
    if (!a || a.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    const r = ray(e);
    if (Math.abs(r.ray.direction.dot(a.plane.normal)) < 1e-5) return;
    const point = r.ray.intersectPlane(a.plane, new T.Vector3());
    if (!point) return;
    if (a.config.unit === "deg") {
      const direction = point.sub(a.config.origin).normalize();
      a.value = jointDragValue(
        a.value,
        a.last.toArray(),
        direction.toArray(),
        a.config.axis.toArray(),
      );
      a.last = direction;
    } else {
      a.value +=
        (point.clone().sub(a.start).dot(a.config.axis) * 1000) /
        a.config.scale /
        a.config.gain;
      a.start.copy(point);
    }
    a.value = T.MathUtils.clamp(a.value, a.config.min, a.config.max);
    callbacks.preview(a.value);
  };
  const up = (e: PointerEvent) => {
    if (!active || active.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    active = null;
    update(config);
    callbacks.commit();
    setOrbit(true);
    if (element.hasPointerCapture?.(e.pointerId))
      element.releasePointerCapture(e.pointerId);
  };
  const cancelPointer = (e: PointerEvent) => {
    if (active?.pointer === e.pointerId) cancel();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") cancel();
  };
  element.addEventListener("pointerdown", down, true);
  element.addEventListener("pointermove", move, true);
  element.addEventListener("pointerup", up, true);
  element.addEventListener("pointercancel", cancelPointer);
  element.addEventListener("lostpointercapture", cancelPointer);
  window.addEventListener("blur", cancel);
  window.addEventListener("keydown", key, true);
  function update(next: JointHandle | null) {
    if (!next) {
      cancel();
      config = null;
      root.visible = false;
      return;
    }
    // Keep the latest preview for the next drag, but freeze this drag's plane.
    config = next;
    if (active) return;
    root.visible = true;
    root.position.copy(next.origin);
    root.scale.setScalar(next.radius);
    root.quaternion.setFromUnitVectors(
      new T.Vector3(
        next.unit === "deg" ? 0 : 1,
        0,
        next.unit === "deg" ? 1 : 0,
      ),
      next.axis,
    );
    ring.visible = next.unit === "deg";
    line.visible = next.unit === "mm";
    knob.position.set(1, 0, 0);
  }
  return {
    setVisible(visible: boolean) {
      const previous = root.visible;
      root.visible = visible;
      return previous;
    },
    cancel,
    update,
    dispose() {
      cancel();
      scene.remove(root);
      root.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose();
      });
      material.dispose();
      element.removeEventListener("pointerdown", down, true);
      element.removeEventListener("pointermove", move, true);
      element.removeEventListener("pointerup", up, true);
      element.removeEventListener("pointercancel", cancelPointer);
      element.removeEventListener("lostpointercapture", cancelPointer);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key, true);
    },
  };
}
