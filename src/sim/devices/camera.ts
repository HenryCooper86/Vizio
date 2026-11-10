// The camera model, one factory for every camera part (the def's `camera`
// field gives the frame size, rate and whether it also measures distance).
// It describes the scene it sees; `scene.ts` turns that into pixels, in the
// page and in the lab, so no frame bytes cross the bridge.
//
// Knobs: `light` (0-100 %, the scene's brightness) and, on a depth camera,
// `distance` (cm, how far away the round object is). The frame counter runs
// from the model's clock at the part's frame rate.

import type { CameraFrame, DeviceFactory, SceneKnob } from "../types";

export const DEFAULT_LIGHT = 80;
export const DEFAULT_DISTANCE_CM = 100;
export const MIN_DISTANCE_CM = 10;
export const MAX_DISTANCE_CM = 450;

export const camera: DeviceFactory = (ctx) => {
  const spec = ctx.def.camera;
  if (!spec) throw new Error(`${ctx.def.id} has no camera spec`);
  const width = spec.width.value;
  const height = spec.height.value;
  const fps = spec.fps.value;
  let light = DEFAULT_LIGHT;
  let distance = DEFAULT_DISTANCE_CM;

  const frame = (t: number): CameraFrame => ({
    width,
    height,
    light,
    distanceCm: spec.depth ? distance : null,
    counter: Math.floor((Math.max(0, t) * fps) / 1000),
  });

  return {
    type: ctx.def.id,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      const knobs: SceneKnob[] = [{ id: "light", kind: "range", min: 0, max: 100, step: 1, value: light, unit: "%" }];
      if (spec.depth)
        knobs.push({
          id: "distance",
          kind: "range",
          min: MIN_DISTANCE_CM,
          max: MAX_DISTANCE_CM,
          step: 1,
          value: distance,
          unit: "cm",
        });
      return knobs;
    },
    setScene(id, value) {
      if (typeof value !== "number" || !Number.isFinite(value)) return;
      if (id === "light") light = Math.min(100, Math.max(0, value));
      else if (id === "distance" && spec.depth) distance = Math.min(MAX_DISTANCE_CM, Math.max(MIN_DISTANCE_CM, value));
    },
    write() {},
    read: () => null,
    frame,
    tick() {},
    visual: (t) => ({ kind: "camera", frame: frame(t) }),
  };
};
