// Where the camera goes to show a whole robot (R193): pure maths, no three.js.
// The stage measures the robot's bounding box once it is posed; this turns the
// box and the view's aspect into a camera position that fits it with a margin.

export type Vec3 = [number, number, number];

/** How much room is left round the robot: its bounding sphere fills this share of the narrower field of view. */
export const FIT_MARGIN = 1.12;

/** The centre and the radius of the sphere round an axis-aligned box. */
export function boundingSphere(min: Vec3, max: Vec3): { center: Vec3; radius: number } {
  const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
  return { center, radius };
}

/** How far from the centre a camera must stand for a sphere to fit the narrower of its two fields of view. */
export function fitDistance(radius: number, vfovDeg: number, aspect: number, margin = FIT_MARGIN): number {
  const v = (vfovDeg * Math.PI) / 180;
  const h = 2 * Math.atan(Math.tan(v / 2) * Math.max(0.1, aspect));
  const narrow = Math.min(v, h);
  return (Math.max(radius, 1e-6) * margin) / Math.sin(narrow / 2);
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The camera for a robot: looking at the box's centre from the direction a
 * view setup gives (its home minus its target, which keeps each robot's good
 * side), at the least distance at which all eight corners of the box are in
 * view with `margin` to spare (y is up). Tighter than the bounding sphere,
 * which leaves a long, thin robot small.
 */
export function fitCamera(
  min: Vec3,
  max: Vec3,
  direction: Vec3,
  vfovDeg: number,
  aspect: number,
  margin = FIT_MARGIN,
): { position: Vec3; target: Vec3; distance: number } {
  const { center } = boundingSphere(min, max);
  const u = unit(direction);
  // The camera's right and up, for a camera that looks along -u with y up (straight above or below: x as right).
  const right = unit(Math.abs(u[1]) > 0.999 ? [1, 0, 0] : cross([0, 1, 0], u));
  const up = cross(u, right);
  const tv = Math.tan((vfovDeg * Math.PI) / 360);
  const th = tv * Math.max(0.1, aspect);
  let distance = 1e-6;
  for (const x of [min[0], max[0]])
    for (const y of [min[1], max[1]])
      for (const z of [min[2], max[2]]) {
        const o: Vec3 = [x - center[0], y - center[1], z - center[2]];
        // Visible when |o·right| <= (d - o·u) * tan(h/2), and the same upward.
        distance = Math.max(distance, dot(o, u) + (margin * Math.abs(dot(o, right))) / th, dot(o, u) + (margin * Math.abs(dot(o, up))) / tv);
      }
  const position: Vec3 = [center[0] + u[0] * distance, center[1] + u[1] * distance, center[2] + u[2] * distance];
  return { position, target: center, distance };
}
