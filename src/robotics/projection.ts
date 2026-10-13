import type { ComponentItem } from "../model/types";
import type { Bounds } from "../editor/geometry";
import type {
  RobotAssembly,
  RobotArticulation,
  RobotSolid,
  Vec3,
} from "./types";
import { cross, dot, normalize, subtract, transformPoint } from "./math";
import { evaluateRobot } from "./kinematics";
import { solidFaces } from "./primitives";
import { robotAssembly } from "./registry";
export type RobotProjection = {
  faces: {
    partId: string;
    solidId: string;
    points: [number, number][];
    depth: number;
    normal: Vec3;
    finish: RobotSolid["finish"];
  }[];
  bounds: Bounds;
};
const cache = new WeakMap<
  RobotAssembly,
  {
    neutral?: RobotProjection;
    poses: WeakMap<RobotArticulation, RobotProjection>;
  }
>();
export function projectRobotPoint(
  rig: RobotAssembly,
  point: Vec3,
): [number, number] {
  return [
    rig.view.origin[0] + dot(point, rig.view.right) * rig.view.unitsPerMeter[0],
    rig.view.origin[1] - dot(point, rig.view.up) * rig.view.unitsPerMeter[1],
  ];
}
export function projectRobot(
  rig: RobotAssembly,
  state?: RobotArticulation,
): RobotProjection {
  let cached = cache.get(rig);
  if (!cached) {
    cached = { poses: new WeakMap() };
    cache.set(rig, cached);
  }
  const previous = state ? cached.poses.get(state) : cached.neutral;
  if (previous) return previous;
  const evaluated = evaluateRobot(rig, state),
    faces: RobotProjection["faces"] = [],
    all: [number, number][] = [];
  for (const part of rig.parts)
    for (const solid of part.solids)
      solidFaces(solid).forEach((face, index) => {
        const world = face.map((p) =>
          transformPoint(evaluated.frames.get(part.id)!, p),
        );
        const points = world.map((p) => projectRobotPoint(rig, p));
        all.push(...points);
        const normal = normalize(
          cross(subtract(world[1], world[0]), subtract(world[2], world[0])),
        );
        if (dot(normal, rig.view.depth) <= 1e-8) return;
        faces.push({
          partId: part.id,
          solidId: solid.id + ":" + index,
          points,
          normal,
          finish: solid.finish,
          depth:
            world.reduce((sum, p) => sum + dot(p, rig.view.depth), 0) /
            world.length,
        });
      });
  faces.sort(
    (a, b) =>
      a.depth - b.depth ||
      a.partId.localeCompare(b.partId) ||
      a.solidId.localeCompare(b.solidId),
  );
  const x = Math.min(...all.map((p) => p[0])),
    y = Math.min(...all.map((p) => p[1]));
  const result = {
    faces,
    bounds: {
      x,
      y,
      width: Math.max(...all.map((p) => p[0])) - x,
      height: Math.max(...all.map((p) => p[1])) - y,
    },
  };
  if (state) cached.poses.set(state, result);
  else cached.neutral = result;
  return result;
}
export function robotLocalBounds(item: ComponentItem): Bounds | undefined {
  const rig = robotAssembly(item.asset);
  if (!rig) return;
  const b = projectRobot(rig, item.articulation).bounds;
  return {
    x: (b.x * item.width) / 100,
    y: (b.y * item.height) / 100,
    width: (b.width * item.width) / 100,
    height: (b.height * item.height) / 100,
  };
}
