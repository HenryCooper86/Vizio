import { robotAssembly } from "./registry";
import type { RobotArticulation } from "./types";
import type { ComponentItem } from "../model/types";
export function readArticulation(
  asset: string,
  input: unknown,
): RobotArticulation | undefined {
  if (input === undefined) return undefined;
  const rig = robotAssembly(asset);
  if (!rig || !input || typeof input !== "object" || Array.isArray(input))
    throw Error("This component does not support that robot pose.");
  const raw = input as Record<string, unknown>;
  if (
    raw.version !== 1 ||
    Object.keys(raw).some((k) => k !== "version" && k !== "values") ||
    !raw.values ||
    typeof raw.values !== "object" ||
    Array.isArray(raw.values)
  )
    throw Error("Unsupported robot pose format.");
  const entries = Object.entries(raw.values);
  if (entries.length > 64) throw Error("Too many robot joint values.");
  const controls = new Map(rig.controls.map((c) => [c.id, c])),
    values: Record<string, number> = {};
  for (const [id, v] of entries) {
    const c = controls.get(id);
    if (!c || typeof v !== "number" || !Number.isFinite(v))
      throw Error("The robot pose contains an invalid joint value.");
    const n = Math.min(c.max, Math.max(c.min, v));
    if (n !== c.neutral) values[id] = n;
  }
  return Object.keys(values).length ? { version: 1, values } : undefined;
}
function replacePose(
  item: ComponentItem,
  articulation: RobotArticulation | undefined,
): ComponentItem {
  if (JSON.stringify(item.articulation) === JSON.stringify(articulation))
    return item;
  const { articulation: _, ...base } = item;
  return { ...base, ...(articulation ? { articulation } : {}) };
}
export function editRobotJoint(
  item: ComponentItem,
  controlId: string,
  value: number,
): ComponentItem {
  if (
    item.locked ||
    !Number.isFinite(value) ||
    !robotAssembly(item.asset)?.controls.some((c) => c.id === controlId)
  )
    return item;
  return replacePose(
    item,
    readArticulation(item.asset, {
      version: 1,
      values: { ...item.articulation?.values, [controlId]: value },
    }),
  );
}
export function resetRobotPose(
  item: ComponentItem,
  controlIds?: string[],
): ComponentItem {
  const rig = robotAssembly(item.asset);
  if (item.locked || !rig || !item.articulation) return item;
  if (controlIds?.some((id) => !rig.controls.some((c) => c.id === id)))
    return item;
  const values = { ...item.articulation.values };
  for (const id of controlIds ?? Object.keys(values)) delete values[id];
  return replacePose(
    item,
    readArticulation(item.asset, { version: 1, values }),
  );
}
export function robotPoseSummary(item: ComponentItem) {
  const rig = robotAssembly(item.asset);
  return (
    rig?.controls.flatMap((c) =>
      Object.hasOwn(item.articulation?.values ?? {}, c.id)
        ? [
            {
              label: `${rig.parts.find((p) => p.id === c.ownerPartId)?.label} · ${c.label}`,
              value: item.articulation!.values[c.id],
              unit: c.unit,
            },
          ]
        : [],
    ) ?? []
  );
}
