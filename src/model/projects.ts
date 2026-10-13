import { createId } from "./id";
import {
  assetDefinition,
  supportsCoverage,
  fullCircleCoverage,
  vehicleDefinition,
  vehicleDimensions,
} from "../assets/catalog";
import { modelMeta } from "../assets/modelStore";
import { mountDefinition, mountPlacement2d } from "../assets/interactions";
import type {
  ComponentAsset,
  ComponentItem,
  NoteItem,
  Point,
  Project,
  VehicleAsset,
  VehicleItem,
  VehicleView,
} from "./types";
export function makeVehicle(
  asset: VehicleAsset = "car",
  view: VehicleView = "top",
  customModelId?: string,
): VehicleItem {
  const definition = vehicleDefinition(asset);
  return {
    id: createId(),
    kind: "vehicle",
    asset,
    view,
    ...(asset === "custom" && customModelId ? { customModelId } : {}),
    x: 430,
    y: 160,
    ...vehicleDimensions(asset, view),
    rotation: 0,
    label:
      asset === "custom"
        ? (modelMeta(customModelId)?.name ?? definition.name)
        : definition.name,
    color: "#CCD7E1",
    locked: true,
  };
}
export function makeComponent(
  asset: ComponentAsset,
  point: Point,
  customModelId?: string,
): ComponentItem {
  const a = assetDefinition(asset);
  return {
    id: createId(),
    kind: "component",
    asset,
    ...(asset === "custom" && customModelId ? { customModelId } : {}),
    ...point,
    width: a.width,
    height: a.height,
    rotation: 0,
    label:
      asset === "custom"
        ? (modelMeta(customModelId)?.name ?? a.name)
        : a.name,
    color: asset === "lidar" ? "#E48937" : "#246BCE",
    locked: false,
    ...(supportsCoverage(asset)
      ? {
          coverage: {
            visible: false,
            radius: a.collection === "compact" ? 65 : 140,
            angle: fullCircleCoverage(asset) ? 360 : 70,
          },
        }
      : {}),
  };
}
export function makeNote(point: Point): NoteItem {
  return {
    id: createId(),
    kind: "note",
    ...point,
    width: 230,
    height: 116,
    rotation: 0,
    label: "Concept note",
    text: "Describe your idea…",
    color: "#FFF2CE",
    locked: false,
  };
}
export function createProject(name = "Untitled concept"): Project {
  const now = new Date().toISOString();
  return {
    schemaVersion: 4,
    groups: [],
    id: createId(),
    name,
    createdAt: now,
    updatedAt: now,
    vehicle: makeVehicle(),
    items: [],
    connections: [],
  };
}
export function createStarterProject(): Project {
  const p = createProject("Urban autonomy");
  const car = p.vehicle!;
  const lidar = {
    ...makeComponent("lidar", { x: 509, y: 325 }),
    label: "Roof lidar",
    coverage: { visible: true, radius: 155, angle: 360 },
    mount: { hostId: car.id, mountId: "roof" },
  };
  const roof = mountDefinition({ asset: "car" }, "roof")!;
  Object.assign(
    lidar,
    mountPlacement2d(car, lidar, car.view, roof, lidar.mount),
  );
  const front = {
    ...makeComponent("radar", { x: 508, y: 181 }),
    label: "Front radar",
    coverage: { visible: true, radius: 132, angle: 76 },
  };
  const left = {
    ...makeComponent("camera", { x: 390, y: 276 }),
    rotation: -90,
    label: "Left camera",
  };
  const right = {
    ...makeComponent("camera", { x: 628, y: 276 }),
    rotation: 90,
    label: "Right camera",
  };
  const ecu = {
    ...makeComponent("ecu", { x: 795, y: 410 }),
    label: "Central compute",
  };
  p.items = [
    lidar,
    front,
    left,
    right,
    ecu,
    {
      ...makeNote({ x: 110, y: 465 }),
      text: "Perception concept\n\n360° awareness for low-speed urban mobility.",
      height: 145,
    },
  ];
  p.connections = [lidar, left, right].map((i, n) => ({
    id: createId(),
    source: i.id,
    target: ecu.id,
    kind: "data" as const,
    ...(n === 0 ? { technology: "Ethernet" } : {}),
    label: n === 0 ? "Sensor fusion" : "",
    arrow: true,
    color: "#8499AB",
  }));
  return p;
}
export function cloneImportedProject(project: Project): Project {
  const now = new Date().toISOString();
  return {
    ...structuredClone(project),
    id: createId(),
    createdAt: now,
    updatedAt: now,
  };
}
