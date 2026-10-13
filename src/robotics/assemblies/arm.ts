import { assembly } from "./builder";
import { block, cylinder, beam } from "../primitives";
import type { Vec3 } from "../types";
export function arm() {
  const r = assembly("robotarm", 0.7, 1.05, true),
    p = (x: number, y: number, z = 0): Vec3 => [x, y - 0.525, z];
  r.part("base", "Base", null, p(0, 0.07, 0.18), [
    cylinder("base", 0.21, 0.1, p(0, 0.05, 0.18), "accent"),
    cylinder("ring", 0.16, 0.05, p(0, 0.12, 0.18), "metal"),
  ]);
  r.part("shoulder", "Shoulder", "base", p(0, 0.21, 0.18), [
    block("column", [0.19, 0.18, 0.19], p(0, 0.21, 0.18)),
    cylinder("joint", 0.115, 0.23, p(0, 0.29, 0.18), "dark", [1, 0, 0]),
  ]);
  r.control("shoulder", "base.yaw", "Base yaw", [0, 1, 0], -180, 180);
  r.part("upper-arm", "Upper arm", "shoulder", p(0, 0.29, 0.18), [
    beam("link", p(0, 0.33, 0.18), p(0, 0.81, -0.06), 0.075),
    block("panel", [0.13, 0.2, 0.08], p(0, 0.59, 0.065), "accent"),
  ]);
  r.control(
    "upper-arm",
    "shoulder.pitch",
    "Shoulder pitch",
    [1, 0, 0],
    -90,
    90,
  );
  r.part("forearm", "Forearm", "upper-arm", p(0, 0.85, -0.08), [
    cylinder("elbow", 0.095, 0.18, p(0, 0.85, -0.08), "dark", [1, 0, 0]),
    beam("link", p(0, 0.85, -0.1), p(0, 0.72, -0.34), 0.059, "metal"),
  ]);
  r.control("forearm", "elbow.flexion", "Elbow flexion", [1, 0, 0], 0, 140);
  r.part("wrist", "Wrist", "forearm", p(0, 0.7, -0.36), [
    cylinder("wrist", 0.064, 0.15, p(0, 0.67, -0.36), "accent"),
    block("collar", [0.095, 0.065, 0.095], p(0, 0.57, -0.36), "dark"),
  ]);
  r.control("wrist", "wrist.pitch", "Wrist pitch", [1, 0, 0], -90, 90);
  r.part("tool", "Tool flange", "wrist", p(0, 0.535, -0.36), [
    cylinder("flange", 0.065, 0.027, p(0, 0.53, -0.36), "metal"),
  ]);
  r.control("tool", "wrist.roll", "Wrist roll", [0, 1, 0], -180, 180);
  return r.finish();
}
