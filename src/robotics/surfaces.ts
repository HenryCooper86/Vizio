import { add, fromTo, identityFrame, scale, subtract } from "./math";
import type { RobotSolid, Vec3 } from "./types";
type Finish = RobotSolid["finish"];
function skin(
  id: string,
  rings: Vec3[][],
  position: Vec3,
  finish: Finish,
): RobotSolid {
  const faces: Vec3[][] = [rings[0], [...rings[rings.length - 1]].reverse()];
  for (let r = 1; r < rings.length; r++)
    for (let i = 0; i < rings[r].length; i++) {
      const j = (i + 1) % rings[r].length;
      faces.push([rings[r - 1][i], rings[r][i], rings[r][j], rings[r - 1][j]]);
    }
  return {
    id,
    finish,
    frame: { ...identityFrame(), position },
    shape: { kind: "polyhedron", faces },
  };
}
/** Rounded rectangular housing; taper narrows the bottom while keeping the top envelope. */
export function shell(
  id: string,
  size: Vec3,
  position: Vec3 = [0, 0, 0],
  finish: Finish = "shell",
  taper = 1,
): RobotSolid {
  const [w, h, d] = size,
    b = Math.min(w, h, d) * 0.16;
  const rings = [
    [-h / 2, b, taper],
    [-h / 2 + b, 0, taper],
    [h / 2 - b, 0, 1],
    [h / 2, b, 1],
  ].map(([y, inset, t]) => {
    const x = (w * t) / 2 - inset,
      z = d / 2 - inset,
      r = Math.min(x, z) * 0.28;
    const ring: Vec3[] = [];
    for (let corner = 0; corner < 4; corner++)
      for (let step = 0; step <= 2; step++) {
        const angle = (corner * Math.PI) / 2 + (step * Math.PI) / 4;
        const sx = corner === 0 || corner === 3 ? 1 : -1,
          sz = corner < 2 ? 1 : -1;
        ring.push([
          sx * (x - r) + Math.cos(angle) * r,
          y,
          sz * (z - r) + Math.sin(angle) * r,
        ]);
      }
    return ring;
  });
  return skin(id, rings, position, finish);
}
/** Compact rounded joint/bumper. Ring caps avoid degenerate pole triangles. */
export function ellipsoid(
  id: string,
  size: Vec3,
  position: Vec3 = [0, 0, 0],
  finish: Finish = "dark",
): RobotSolid {
  const rings = Array.from({ length: 9 }, (_, r) => {
    const angle = -Math.PI / 2 + ((r + 0.15) * Math.PI) / 8.3;
    return Array.from({ length: 16 }, (_, i): Vec3 => [
      (Math.cos((i * Math.PI) / 8) * Math.cos(angle) * size[0]) / 2,
      (Math.sin(angle) * size[1]) / 2,
      (Math.sin((i * Math.PI) / 8) * Math.cos(angle) * size[2]) / 2,
    ]);
  });
  // Exact authoring envelope, with broad smooth rings and a tiny planar pole cap.
  for (let axis = 0; axis < 3; axis++) {
    const max = Math.max(...rings.flat().map((v) => Math.abs(v[axis])));
    for (const ring of rings)
      for (let i = 0; i < ring.length; i++)
        ring[i] = ring[i].map((v, a) =>
          a === axis ? (v * size[axis]) / 2 / max : v,
        ) as unknown as Vec3;
  }
  return { ...skin(id, rings, position, finish), smooth: true };
}
export function taperedLink(
  id: string,
  a: Vec3,
  b: Vec3,
  start: number,
  end: number,
  finish: Finish = "shell",
): RobotSolid {
  const length = Math.hypot(...subtract(b, a)),
    bevel = Math.min(length * 0.1, start * 0.4, end * 0.4);
  const rings = [
    [-length / 2, start * 0.7],
    [-length / 2 + bevel, start],
    [length / 2 - bevel, end],
    [length / 2, end * 0.7],
  ].map(([y, r]) =>
    Array.from({ length: 16 }, (_, i): Vec3 => [
      Math.cos((i * Math.PI) / 8) * r,
      y,
      Math.sin((i * Math.PI) / 8) * r,
    ]),
  );
  const result = skin(id, rings, scale(add(a, b), 0.5), finish);
  result.frame.rotation = fromTo([0, 1, 0], subtract(b, a));
  return { ...result, smooth: true };
}

/** Extruded stadium profile: flat ground run with rounded sprocket ends. */
export function trackBelt(
  id: string,
  size: Vec3,
  position: Vec3 = [0, 0, 0],
  finish: Finish = "rubber",
): RobotSolid {
  const radius = size[1] / 2,
    run = (size[2] - size[1]) / 2;
  const profile: Vec3[] = [];
  for (let half = 0; half < 2; half++)
    for (let i = 0; i <= 12; i++) {
      const angle = (half + i / 12) * Math.PI;
      profile.push([
        Math.cos(angle) * radius,
        0,
        Math.sin(angle) * radius + (half === 0 ? run : -run),
      ]);
    }
  const result = skin(
    id,
    [-size[0] / 2, size[0] / 2].map((y) =>
      profile.map((p) => [p[0], y, p[2]] as Vec3),
    ),
    position,
    finish,
  );
  result.frame.rotation = fromTo([0, 1, 0], [1, 0, 0]);
  return result;
}
