// The sensor each camera part carries, as libcamera and picamera2 name it
// (lower case, `Model: imx708`), for `camera.list`'s `model`. Each is the
// sensor the part's own description names (src/parts/defs/<id>.ts); a part
// whose description names no single sensor (the RealSense D457, the S100
// camera board's GMSL channels) answers its catalog name instead.

import type { PartDef } from "../../src/parts/types";

const SENSOR: Readonly<Record<string, string>> = Object.freeze({
  // "a 12-megapixel Sony IMX708 camera with autofocus"
  "pi-camera-module-3": "imx708",
  // "an 8-megapixel Sony IMX219 rolling-shutter camera"
  "rdk-x3-camera-rs800w": "imx219",
  "rdk-x5-camera-rs800w": "imx219",
  // "an 8-megapixel Sony IMX219 camera"
  "yahboom-imx219-camera": "imx219",
  // "a 4-megapixel GC4663 rolling-shutter camera"
  "rdk-x3-camera-rs400w": "gc4663",
  // "two synchronised 2-megapixel SmartSens SC230AI rolling-shutter cameras"
  "rdk-stereo-camera": "sc230ai",
});

/** The sensor's name, or the part's catalog name where its description names none. */
export function cameraModel(def: Pick<PartDef, "id" | "name">): string {
  return Object.hasOwn(SENSOR, def.id) ? SENSOR[def.id] : def.name;
}
