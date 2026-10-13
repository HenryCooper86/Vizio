import { identityFrame, subtract } from "../math";
import type {
  RobotAssembly,
  RobotPart,
  RobotControl,
  RobotSolid,
  Vec3,
} from "../types";
export function assembly(
  asset: string,
  width: number,
  height: number,
  side = false,
) {
  const parts: RobotPart[] = [],
    controls: RobotControl[] = [],
    origins = new Map<string, Vec3>();
  function part(
    id: string,
    label: string,
    parentId: string | null,
    origin: Vec3,
    solids: RobotSolid[],
  ) {
    const local = solids.map((s) => ({
      ...s,
      frame: { ...s.frame, position: subtract(s.frame.position, origin) },
    }));
    parts.push({
      id,
      label,
      parentId,
      rest: {
        ...identityFrame(),
        position: parentId ? subtract(origin, origins.get(parentId)!) : origin,
      },
      drives: [],
      solids: local,
    });
    origins.set(id, origin);
    return id;
  }
  function control(
    partId: string,
    id: string,
    label: string,
    axis: Vec3,
    min: number,
    max: number,
    unit: "deg" | "mm" = "deg",
    neutral = 0,
    gain = 1,
  ) {
    controls.push({ id, label, ownerPartId: partId, unit, min, max, neutral });
    drive(partId, id, axis, gain);
  }
  function drive(partId: string, controlId: string, axis: Vec3, gain = 1) {
    const p = parts.find((p) => p.id === partId)!;
    p.drives = [...p.drives, { controlId, axis, gain }];
  }
  function finish(): RobotAssembly {
    return {
      asset,
      version: 1,
      parts,
      controls,
      view: {
        right: side ? [0, 0, -1] : [1, 0, 0],
        up: [0, 1, 0],
        depth: side ? [1, 0, 0] : [0, 0, -1],
        origin: [50, 50],
        unitsPerMeter: [86 / width, 90 / height],
      },
    };
  }
  return { part, control, drive, finish };
}
