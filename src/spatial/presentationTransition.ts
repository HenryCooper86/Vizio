import { Quaternion, Vector3 } from "three";
import type { PresentationView } from "../model/types";

const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t;
const copy = (view: PresentationView): PresentationView => ({
  ...view,
  camera: {
    position: [...view.camera.position],
    target: [...view.camera.target],
  },
  explosion: { ...view.explosion },
});

/** Absolute times make the destination independent of frame rate and viewport size. */
export class PresentationTransition {
  private move?: {
    from: PresentationView;
    to: PresentationView;
    time: number;
    duration: number;
  };
  get active() {
    return !!this.move;
  }
  start(
    from: PresentationView,
    to: PresentationView,
    time: number,
    duration = 700,
  ) {
    this.move = {
      from: copy(from),
      to: copy(to),
      time,
      duration: Number.isFinite(duration) ? Math.max(0, duration) : 700,
    };
  }
  cancel() {
    this.move = undefined;
  }
  sample(time: number): PresentationView | undefined {
    if (!this.move) return;
    const { from, to, time: start, duration } = this.move;
    const progress = duration
      ? Math.min(1, Math.max(0, (time - start) / duration))
      : 1;
    if (progress === 1) {
      this.cancel();
      return copy(to);
    }
    const t = ease(progress);
    const target = new Vector3()
      .fromArray(from.camera.target)
      .lerp(new Vector3().fromArray(to.camera.target), t);
    const fromOffset = new Vector3()
      .fromArray(from.camera.position)
      .sub(new Vector3().fromArray(from.camera.target));
    const toOffset = new Vector3()
      .fromArray(to.camera.position)
      .sub(new Vector3().fromArray(to.camera.target));
    const fromDistance = Math.max(0.000001, fromOffset.length());
    const toDistance = Math.max(0.000001, toOffset.length());
    if (fromOffset.lengthSq() === 0) fromOffset.set(0, 0, 1);
    if (toOffset.lengthSq() === 0) toOffset.copy(fromOffset);
    fromOffset.normalize();
    toOffset.normalize();
    // Quaternion interpolation follows an arc even for antipodal directions,
    // avoiding the zero-radius midpoint of Cartesian camera interpolation.
    const rotation = new Quaternion().setFromUnitVectors(fromOffset, toOffset);
    const partialRotation = new Quaternion().slerp(rotation, t);
    const position = fromOffset
      .applyQuaternion(partialRotation)
      .multiplyScalar(mix(fromDistance, toDistance, t))
      .add(target);
    // Switching layouts at zero avoids snapping between unrelated part offsets.
    const explosion =
      from.explosion.mode === to.explosion.mode
        ? {
            mode: to.explosion.mode,
            amount: mix(from.explosion.amount, to.explosion.amount, t),
          }
        : progress < 0.5
          ? {
              mode: from.explosion.mode,
              amount: from.explosion.amount * (1 - ease(progress * 2)),
            }
          : {
              mode: to.explosion.mode,
              amount: to.explosion.amount * ease(progress * 2 - 1),
            };
    return {
      camera: {
        position: position.toArray(),
        target: target.toArray(),
      },
      explosion,
      grid: to.grid,
      orbit: to.orbit,
    };
  }
}
