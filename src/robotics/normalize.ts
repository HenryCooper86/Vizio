import {
  composeFrame,
  identityFrame,
  inverseFrame,
  transformPoint,
} from "./math";
import { evaluateRobot } from "./kinematics";
import { solidFaces } from "./primitives";
import type { Frame, RobotAssembly, Vec3 } from "./types";
/** Bake a neutral envelope once. Articulated links remain rigid at every pose. */
export function normalizeAssembly(
  rig: RobotAssembly,
  size: Vec3,
  envelope?: { min: readonly number[]; max: readonly number[] },
): RobotAssembly {
  const neutral = evaluateRobot(rig),
    points = rig.parts.flatMap((p) =>
      p.solids.flatMap((s) =>
        solidFaces(s)
          .flat()
          .map((v) => transformPoint(neutral.frames.get(p.id)!, v)),
      ),
    );
  const lo =
      envelope?.min ??
      [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i]))),
    hi =
      envelope?.max ??
      [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i]))),
    factor = size.map((s, i) => s / (hi[i] - lo[i]));
  const normalized = (p: Vec3): Vec3 =>
    [0, 1, 2].map(
      (i) => (p[i] - (hi[i] + lo[i]) / 2) * factor[i],
    ) as unknown as Vec3;
  const frames = new Map<string, Frame>(
    [...neutral.frames].map(([id, f]) => [
      id,
      { ...f, position: normalized(f.position) },
    ]),
  );
  return {
    ...rig,
    parts: rig.parts.map((p) => {
      const oldFrame = neutral.frames.get(p.id)!,
        nextFrame = frames.get(p.id)!,
        oldParent = p.parentId
          ? neutral.frames.get(p.parentId)!
          : identityFrame(),
        nextParent = p.parentId ? frames.get(p.parentId)! : identityFrame();
      const drives = composeFrame(
        inverseFrame(p.rest),
        composeFrame(inverseFrame(oldParent), oldFrame),
      );
      const rest = composeFrame(
        composeFrame(inverseFrame(nextParent), nextFrame),
        inverseFrame(drives),
      );
      const inv = inverseFrame(nextFrame);
      return {
        ...p,
        rest,
        solids: p.solids.map((s) => ({
          ...s,
          frame: identityFrame(),
          shape: {
            kind: "polyhedron" as const,
            faces: solidFaces(s).map((face) =>
              face.map((v) =>
                transformPoint(inv, normalized(transformPoint(oldFrame, v))),
              ),
            ),
          },
        })),
      };
    }),
  };
}
