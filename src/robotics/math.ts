import type { Frame, Quat, Vec3 } from "./types";
export const identityFrame = (): Frame => ({
  position: [0, 0, 0],
  rotation: [0, 0, 0, 1],
});
export const add = (a: Vec3, b: Vec3): Vec3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const subtract = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const scale = (a: Vec3, s: number): Vec3 => [
  a[0] * s,
  a[1] * s,
  a[2] * s,
];
export const dot = (a: Vec3, b: Vec3) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const normalize = (a: Vec3): Vec3 =>
  scale(a, 1 / (Math.hypot(...a) || 1));
export function quatMultiply(a: Quat, b: Quat): Quat {
  const [x, y, z, w] = a,
    [X, Y, Z, W] = b;
  return [
    w * X + x * W + y * Z - z * Y,
    w * Y - x * Z + y * W + z * X,
    w * Z + x * Y - y * X + z * W,
    w * W - x * X - y * Y - z * Z,
  ];
}
export function axisAngle(axis: Vec3, degrees: number): Quat {
  const a = normalize(axis),
    half = (degrees * Math.PI) / 360,
    s = Math.sin(half);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(half)];
}
export function rotateVector(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]],
    uv = cross(u, v);
  return add(v, add(scale(uv, 2 * q[3]), scale(cross(u, uv), 2)));
}
export const transformPoint = (f: Frame, p: Vec3) =>
  add(f.position, rotateVector(f.rotation, p));
export const composeFrame = (a: Frame, b: Frame): Frame => ({
  position: transformPoint(a, b.position),
  rotation: quatMultiply(a.rotation, b.rotation),
});
export function inverseFrame(f: Frame): Frame {
  const q: Quat = [
    -f.rotation[0],
    -f.rotation[1],
    -f.rotation[2],
    f.rotation[3],
  ];
  return { position: rotateVector(q, scale(f.position, -1)), rotation: q };
}
export function fromTo(a: Vec3, b: Vec3): Quat {
  const A = normalize(a),
    B = normalize(b),
    d = dot(A, B);
  if (d < -0.999999)
    return axisAngle(
      Math.abs(A[0]) < 0.9 ? cross(A, [1, 0, 0]) : cross(A, [0, 0, 1]),
      180,
    );
  const c = cross(A, B),
    n = Math.hypot(...c, 1 + d);
  return n ? [c[0] / n, c[1] / n, c[2] / n, (1 + d) / n] : [0, 0, 0, 1];
}
export function eulerFrame(position: Vec3, rx = 0, ry = 0, rz = 0): Frame {
  return {
    position,
    rotation: quatMultiply(
      quatMultiply(axisAngle([1, 0, 0], rx), axisAngle([0, 1, 0], ry)),
      axisAngle([0, 0, 1], rz),
    ),
  };
}
export function frameEuler(f: Frame) {
  const [x, y, z, w] = f.rotation,
    s = 2 * (x * z + w * y),
    ry = Math.asin(Math.max(-1, Math.min(1, s))),
    g = Math.abs(s) > 0.9999999;
  return {
    x: f.position[0],
    y: f.position[1],
    z: f.position[2],
    rx:
      ((g
        ? Math.atan2(2 * (y * z - w * x), 1 - 2 * (x * x + y * y))
        : Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + y * y))) *
        180) /
      Math.PI,
    ry: (ry * 180) / Math.PI,
    rz:
      ((g ? 0 : Math.atan2(2 * (w * z - x * y), 1 - 2 * (y * y + z * z))) *
        180) /
      Math.PI,
  };
}
