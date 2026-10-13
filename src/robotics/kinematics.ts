import { axisAngle, composeFrame, identityFrame, scale } from "./math";
import type {
  Frame,
  RobotArticulation,
  RobotAssembly,
  RobotEvaluation,
} from "./types";
const orders = new WeakMap<RobotAssembly, RobotAssembly["parts"]>();
function order(rig: RobotAssembly) {
  let result = orders.get(rig);
  if (result) return result;
  const pending = new Map(rig.parts.map((p) => [p.id, p])),
    done = new Set<string>(),
    sorted = [];
  while (pending.size) {
    let progress = false;
    for (const [id, p] of pending)
      if (p.parentId === null || done.has(p.parentId)) {
        sorted.push(p);
        done.add(id);
        pending.delete(id);
        progress = true;
      }
    if (!progress) throw Error("Robot assembly has cyclic or missing parents");
  }
  result = sorted;
  orders.set(rig, result);
  return result;
}
export function validateRobotAssembly(rig: RobotAssembly): void {
  const ids = new Set(rig.parts.map((p) => p.id)),
    controls = new Map(rig.controls.map((c) => [c.id, c]));
  if (ids.size !== rig.parts.length || controls.size !== rig.controls.length)
    throw Error("Duplicate robot IDs");
  const validFrame = (f: Frame) =>
    [...f.position, ...f.rotation].every(Number.isFinite) &&
    Math.abs(Math.hypot(...f.rotation) - 1) < 1e-6;
  for (const c of rig.controls)
    if (
      !ids.has(c.ownerPartId) ||
      ![c.min, c.max, c.neutral].every(Number.isFinite) ||
      c.min > c.neutral ||
      c.max < c.neutral ||
      c.min >= c.max
    )
      throw Error("Invalid joint control");
  for (const p of rig.parts) {
    if (!validFrame(p.rest)) throw Error("Invalid part frame");
    for (const d of p.drives)
      if (
        !controls.has(d.controlId) ||
        !Number.isFinite(d.gain) ||
        !d.axis.every(Number.isFinite) ||
        Math.abs(Math.hypot(...d.axis) - 1) > 1e-6
      )
        throw Error("Invalid joint drive");
    for (const s of p.solids) {
      if (!validFrame(s.frame)) throw Error("Invalid solid frame");
      const dims =
        s.shape.kind === "box"
          ? s.shape.size
          : s.shape.kind === "cylinder"
            ? [s.shape.radius, s.shape.length]
            : [1];
      if (
        s.shape.kind === "polyhedron" &&
        (!s.shape.faces.length ||
          s.shape.faces.some(
            (f) => f.length < 3 || !f.flat().every(Number.isFinite),
          ))
      )
        throw Error("Invalid solid faces");
      if (dims.some((n) => !Number.isFinite(n) || n <= 0))
        throw Error("Invalid solid geometry");
    }
  }
  orders.delete(rig);
  order(rig);
}
export function evaluateRobot(
  rig: RobotAssembly,
  state?: RobotArticulation,
): RobotEvaluation {
  const frames = new Map<string, Frame>(),
    controls = new Map<
      string,
      { frame: Frame; axis: readonly [number, number, number] }
    >(),
    defs = new Map(rig.controls.map((c) => [c.id, c]));
  for (const p of order(rig)) {
    let f = composeFrame(
      p.parentId ? frames.get(p.parentId)! : identityFrame(),
      p.rest,
    );
    for (const d of p.drives) {
      const c = defs.get(d.controlId)!;
      if (p.id === c.ownerPartId && !controls.has(c.id))
        controls.set(c.id, { frame: f, axis: d.axis });
      const raw = state?.values[c.id],
        value =
          typeof raw === "number" && Number.isFinite(raw)
            ? Math.min(c.max, Math.max(c.min, raw))
            : c.neutral;
      f = composeFrame(
        f,
        c.unit === "deg"
          ? { position: [0, 0, 0], rotation: axisAngle(d.axis, value * d.gain) }
          : {
              position: scale(d.axis, (value * d.gain) / 1000),
              rotation: [0, 0, 0, 1],
            },
      );
    }
    frames.set(p.id, f);
  }
  return { frames, controls };
}
