import {
  robotMountFrame,
  robotMountDelta2d,
  robotMountRotation,
} from "../robotics/mounts";
import {
  frameEuler,
  rotateVector,
  inverseFrame,
  identityFrame,
} from "../robotics/math";
import {
  ASSETS,
  assetDefinition,
  vehicleDefinition,
  type AssetDefinition,
} from "./catalog";
import { roboticsMounts } from "./roboticsMounts";
import { modelMeta } from "./modelStore";
import type {
  BaseItem,
  ComponentAsset,
  ComponentItem,
  Point,
  Pose3D,
  Project,
  VehicleItem,
  VehicleView,
} from "../model/types";

/**
 * Interaction metadata: where components attach (mounts), how they wire
 * together (ports and connection mediums), and the pure math that derives a
 * mounted component's 2D placement and 3D pose from its host.
 *
 * Conventions — 2D anchors are the mounted component's center in host 0–100
 * space; top views face up (front is small y), side views face right (front
 * is large x). Component hosts such as helmets use the side anchors because
 * their single 2D drawing is a side profile. 3D anchor poses live in the
 * host's local space (meters, forward −Z, up +Y) and compose with the host's
 * `pose3d`.
 */

export type ConnectionKind =
  "power" | "data" | "control" | "wireless" | "mechanical";
export const CONNECTION_KINDS: ConnectionKind[] = [
  "power",
  "data",
  "control",
  "wireless",
  "mechanical",
];

export const TECHNOLOGIES: Record<ConnectionKind, string[]> = {
  power: ["12 V DC", "48 V DC", "USB Type-C PD"],
  data: ["CAN", "Ethernet", "USB 3", "MIPI CSI-2", "GMSL2", "LVDS", "HDMI"],
  control: ["LIN", "PWM"],
  wireless: ["Wi-Fi", "Bluetooth/BLE", "LTE/5G"],
  mechanical: ["Bracket", "Linkage"],
};

export type MountPoint = {
  id: string;
  label: string;
  accepts: ComponentAsset[];
  anchor: { top: Point; side: Point };
  orientation: { top: number; side: number };
  pose: { x: number; y: number; z: number; rx: number; ry: number; rz: number };
};

export type PortDefinition = {
  id: string;
  label: string;
  direction: "in" | "out" | "bus";
  kind: ConnectionKind;
  /** Declared supported mediums; absent means capability is unknown. */
  technologies?: string[];
  /** Optional feeds (such as battery charging) are not required during operation. */
  optional?: boolean;
};

export type MountBinding = {
  hostId: string;
  mountId: string;
  adjust2d?: { dx: number; dy: number; rotation: number };
  adjust3d?: {
    x: number;
    y: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
  };
};

function acceptsWhere(
  ...filters: ((a: AssetDefinition) => boolean)[]
): ComponentAsset[] {
  const ids = new Set<ComponentAsset>();
  for (const a of ASSETS) if (filters.some((f) => f(a))) ids.add(a.id);
  return [...ids];
}

const isSensor = (a: AssetDefinition) => a.category === "sensors";
const isCamera = (a: AssetDefinition) =>
  a.id === "camera" ||
  (a.category === "sensors" &&
    ["camera", "stereo", "tof", "thermal"].includes(a.family ?? ""));
/** Camera-family hardware: the GMSL2/MIPI imaging sources of a concept. */
export const isCameraAsset = (id: string) =>
  id === "camera" || isCamera(assetDefinition(id as ComponentAsset));
const isCompactSensor = (a: AssetDefinition) =>
  a.collection === "compact" &&
  (a.category === "sensors" || a.category === "power");
const isCompute = (a: AssetDefinition) =>
  a.category === "compute" && !["case", "carrier"].includes(a.family ?? "");

const sensors = acceptsWhere(isSensor);
const cameras = acceptsWhere(isCamera);
const helmetSensors = acceptsWhere(isSensor, isCompactSensor, isCompute);
const droneSensors = acceptsWhere(isSensor, isCompactSensor);
const cargoElectronics = acceptsWhere(isSensor, isCompactSensor, isCompute);

/** Presets the mount editor offers; matches the catalog's compatibility lists. */
export const MOUNT_ACCEPT_CHOICES: {
  id: string;
  label: string;
  accepts: ComponentAsset[];
}[] = [
  { id: "sensors", label: "Sensors", accepts: sensors },
  { id: "cameras", label: "Cameras", accepts: cameras },
  {
    id: "electronics",
    label: "Sensors, compact & compute",
    accepts: cargoElectronics,
  },
];

function vehicleMounts(size: [number, number, number]): MountPoint[] {
  const [w, h, l] = size;
  return [
    {
      id: "roof",
      label: "Roof",
      accepts: sensors,
      anchor: { top: { x: 50, y: 47 }, side: { x: 52, y: 14 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: h * 0.93, z: l * 0.05, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "windshield",
      label: "Windshield",
      accepts: cameras,
      anchor: { top: { x: 50, y: 24 }, side: { x: 66, y: 30 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: h * 0.62, z: -l * 0.18, rx: 24, ry: 0, rz: 0 },
    },
    {
      id: "grille",
      label: "Front grille",
      accepts: sensors,
      anchor: { top: { x: 50, y: 7 }, side: { x: 90, y: 55 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: h * 0.34, z: -l / 2, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "trunk",
      label: "Trunk lid",
      accepts: sensors,
      anchor: { top: { x: 50, y: 82 }, side: { x: 16, y: 32 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: h * 0.78, z: l * 0.42, rx: -12, ry: 180, rz: 0 },
    },
    {
      id: "mirror-left",
      label: "Left mirror",
      accepts: cameras,
      anchor: { top: { x: 36, y: 42 }, side: { x: 62, y: 42 } },
      orientation: { top: -90, side: 0 },
      pose: { x: -w / 2, y: h * 0.55, z: -l * 0.16, rx: 0, ry: -90, rz: 0 },
    },
    {
      id: "mirror-right",
      label: "Right mirror",
      accepts: cameras,
      anchor: { top: { x: 64, y: 42 }, side: { x: 70, y: 42 } },
      orientation: { top: 90, side: 0 },
      pose: { x: w / 2, y: h * 0.55, z: -l * 0.16, rx: 0, ry: 90, rz: 0 },
    },
  ];
}

function helmetMounts(size: [number, number, number]): MountPoint[] {
  const [w, h, l] = size;
  return [
    {
      id: "front",
      label: "Front",
      accepts: helmetSensors,
      anchor: { top: { x: 50, y: 20 }, side: { x: 82, y: 42 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: h * 0.05, z: -l * 0.53, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "top",
      label: "Top",
      accepts: helmetSensors,
      anchor: { top: { x: 50, y: 8 }, side: { x: 48, y: 10 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: h * 0.55, z: -l * 0.05, rx: -18, ry: 0, rz: 0 },
    },
    {
      id: "left",
      label: "Left side",
      accepts: helmetSensors,
      anchor: { top: { x: 22, y: 45 }, side: { x: 24, y: 44 } },
      orientation: { top: -90, side: -90 },
      pose: { x: -w * 0.55, y: h * 0.02, z: -l * 0.06, rx: 0, ry: -90, rz: 0 },
    },
    {
      id: "right",
      label: "Right side",
      accepts: helmetSensors,
      anchor: { top: { x: 78, y: 45 }, side: { x: 38, y: 32 } },
      orientation: { top: 90, side: 90 },
      pose: { x: w * 0.55, y: h * 0.02, z: -l * 0.06, rx: 0, ry: 90, rz: 0 },
    },
    {
      id: "rear",
      label: "Rear",
      accepts: helmetSensors,
      anchor: { top: { x: 50, y: 84 }, side: { x: 13, y: 46 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: h * 0.08, z: l * 0.52, rx: 0, ry: 180, rz: 0 },
    },
  ];
}

export const MOUNTS: Record<string, MountPoint[]> = {
  ...roboticsMounts(
    sensors,
    acceptsWhere(isSensor, isCompute, (a) => a.id === "robotbattery"),
  ),
  car: vehicleMounts([2.38, 1.5, 4.32]),
  suv: vehicleMounts([2.48, 1.85, 4.52]),
  van: vehicleMounts([2.4, 2.1, 4.9]),
  truck: vehicleMounts([2.5, 2.6, 6.4]),
  motorcycle: [
    {
      id: "handlebar",
      label: "Handlebar",
      accepts: sensors,
      anchor: { top: { x: 50, y: 24 }, side: { x: 64, y: 38 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 1.0, z: -0.55, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "front-fork",
      label: "Front fork",
      accepts: sensors,
      anchor: { top: { x: 50, y: 8 }, side: { x: 90, y: 50 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.72, z: -1.0, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "rear",
      label: "Rear",
      accepts: sensors,
      anchor: { top: { x: 50, y: 88 }, side: { x: 12, y: 55 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: 0.95, z: 0.85, rx: 0, ry: 180, rz: 0 },
    },
  ],
  bicycle: [
    {
      id: "handlebar",
      label: "Handlebar",
      accepts: sensors,
      anchor: { top: { x: 50, y: 26 }, side: { x: 70, y: 31 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 1.09, z: -0.4, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "front-fork",
      label: "Front fork",
      accepts: sensors,
      anchor: { top: { x: 50, y: 10 }, side: { x: 88, y: 52 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.8, z: -0.6, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "rear-rack",
      label: "Rear rack",
      accepts: sensors,
      anchor: { top: { x: 50, y: 78 }, side: { x: 26, y: 44 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: 0.98, z: 0.5, rx: 0, ry: 180, rz: 0 },
    },
  ],
  escooter: [
    {
      id: "handlebar",
      label: "Handlebar",
      accepts: sensors,
      anchor: { top: { x: 50, y: 15 }, side: { x: 88, y: 23 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 1.02, z: -0.48, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "stem",
      label: "Steering stem",
      accepts: sensors,
      anchor: { top: { x: 50, y: 26 }, side: { x: 87, y: 48 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.72, z: -0.46, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "deck",
      label: "Deck",
      accepts: droneSensors,
      anchor: { top: { x: 50, y: 53 }, side: { x: 50, y: 64 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: 0.26, z: 0.06, rx: -90, ry: 0, rz: 0 },
    },
  ],
  tricycle: [
    {
      id: "handlebar",
      label: "Handlebar",
      accepts: sensors,
      anchor: { top: { x: 50, y: 27 }, side: { x: 69, y: 33 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 1.12, z: -0.55, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "front-fork",
      label: "Front fork",
      accepts: sensors,
      anchor: { top: { x: 50, y: 9 }, side: { x: 84, y: 55 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.8, z: -0.7, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "cargo-bed",
      label: "Cargo bed",
      accepts: cargoElectronics,
      anchor: { top: { x: 50, y: 70 }, side: { x: 34, y: 48 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: 0.64, z: 0.5, rx: 0, ry: 180, rz: 0 },
    },
  ],
  airplane: [
    {
      id: "nose",
      label: "Nose",
      accepts: sensors,
      anchor: { top: { x: 50, y: 6 }, side: { x: 92, y: 46 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.9, z: -4.6, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "tail",
      label: "Tail",
      accepts: sensors,
      anchor: { top: { x: 50, y: 92 }, side: { x: 8, y: 30 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: 1.4, z: 4.4, rx: 0, ry: 180, rz: 0 },
    },
    {
      id: "wing-left",
      label: "Left wing",
      accepts: sensors,
      anchor: { top: { x: 14, y: 46 }, side: { x: 44, y: 40 } },
      orientation: { top: -90, side: 0 },
      pose: { x: -5.4, y: 0.55, z: 0.4, rx: 0, ry: -90, rz: 0 },
    },
    {
      id: "wing-right",
      label: "Right wing",
      accepts: sensors,
      anchor: { top: { x: 86, y: 46 }, side: { x: 56, y: 40 } },
      orientation: { top: 90, side: 0 },
      pose: { x: 5.4, y: 0.55, z: 0.4, rx: 0, ry: 90, rz: 0 },
    },
    {
      id: "belly",
      label: "Belly",
      accepts: sensors,
      anchor: { top: { x: 50, y: 58 }, side: { x: 50, y: 72 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: 0.15, z: 0.4, rx: -90, ry: 0, rz: 0 },
    },
  ],
  drone: [
    {
      id: "nose",
      label: "Nose",
      accepts: droneSensors,
      anchor: { top: { x: 50, y: 12 }, side: { x: 86, y: 50 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.12, z: -0.32, rx: 0, ry: 0, rz: 0 },
    },
    {
      id: "top",
      label: "Top",
      accepts: droneSensors,
      anchor: { top: { x: 50, y: 50 }, side: { x: 50, y: 16 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.24, z: 0, rx: -12, ry: 0, rz: 0 },
    },
    {
      id: "belly",
      label: "Belly",
      accepts: droneSensors,
      anchor: { top: { x: 50, y: 62 }, side: { x: 50, y: 84 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: -0.06, z: 0, rx: -90, ry: 0, rz: 0 },
    },
    {
      id: "rear",
      label: "Rear",
      accepts: droneSensors,
      anchor: { top: { x: 50, y: 90 }, side: { x: 14, y: 50 } },
      orientation: { top: 180, side: 180 },
      pose: { x: 0, y: 0.12, z: 0.32, rx: 0, ry: 180, rz: 0 },
    },
  ],
  motorcyclehelmet: helmetMounts([0.27, 0.29, 0.35]),
  bicyclehelmet: helmetMounts([0.23, 0.17, 0.29]),
  openfacehelmet: helmetMounts([0.26, 0.27, 0.33]),
  // Uploaded platforms are normalized to a 4.5 m envelope, so the shared car
  // mount layout offers sensible suggested positions on any custom model.
  custom: vehicleMounts([1.9, 1.5, 4.5]),
};

const powerIn = (label = "Power in"): PortDefinition => ({
  id: "power-in",
  label,
  direction: "in",
  kind: "power",
});
const powerOut = (label = "Power out"): PortDefinition => ({
  id: "power-out",
  label,
  direction: "out",
  kind: "power",
});
const dataOut = (id: string, label: string): PortDefinition => ({
  id,
  label,
  direction: "out",
  kind: "data",
});
const dataBus = (
  id: string,
  label: string,
  technologies?: string[],
): PortDefinition => ({
  id,
  label,
  direction: "bus",
  kind: "data",
  ...(technologies ? { technologies } : {}),
});

const PORT_OVERRIDES: Record<string, PortDefinition[]> = {
  humanoid: [powerIn("Robot supply"), dataBus("bus", "Robot data")],
  robotdog: [powerIn("Robot supply"), dataBus("bus", "Robot data")],
  deliveryrobot: [powerIn("Robot supply"), dataBus("bus", "Robot data")],
  trackedrover: [powerIn("Robot supply"), dataBus("bus", "Robot data")],
  robotarm: [powerIn("Arm supply"), dataBus("bus", "Arm data")],
  robotichand: [powerIn(), dataBus("bus", "Hand data")],
  robotgripper: [
    powerIn(),
    { id: "command", label: "Grip command", kind: "control", direction: "in" },
    dataOut("feedback", "Grip feedback"),
  ],
  jointactuator: [
    powerIn("Drive power"),
    {
      id: "command",
      label: "Motion command",
      kind: "control",
      direction: "in",
    },
    dataOut("feedback", "Joint feedback"),
  ],
  motorcontroller: [
    powerIn("Supply"),
    powerOut("Drive power"),
    dataBus("bus", "Controller data"),
    {
      id: "command",
      label: "Motion command",
      kind: "control",
      direction: "out",
    },
  ],
  rotaryencoder: [powerIn(), dataOut("feedback", "Position feedback")],
  forcetorquesensor: [powerIn(), dataOut("feedback", "Force/torque data")],
  robotbattery: [
    { ...powerIn("Charge input (optional)"), optional: true },
    powerOut("Pack output"),
    dataOut("status", "Battery status"),
  ],
  chargingdock: [
    powerIn("Dock supply"),
    powerOut("Charge output"),
    dataBus("bus", "Dock data"),
  ],
  battery: [powerOut("Pack output")],
  compactbattery: [powerOut("Pack output")],
  ecu: [powerIn(), dataBus("can", "CAN bus", ["CAN"])],
  rdkx5: [
    powerIn("USB Type-C PD"),
    dataBus("ethernet", "Ethernet", ["Ethernet"]),
  ],
  rdkx3: [powerIn("USB Type-C PD"), dataBus("usb", "USB 3", ["USB 3"])],
  rdks100: [powerIn("USB Type-C PD"), dataBus("can", "CAN bus", ["CAN"])],
  horizonmono6: [
    powerIn("Vehicle power"),
    {
      id: "gmsl",
      label: "GMSL2 camera in",
      kind: "data",
      direction: "in",
      technologies: ["GMSL2"],
    },
    dataBus("ethernet", "Ethernet", ["Ethernet"]),
  ],
  ivi: [powerIn(), dataBus("can", "CAN bus", ["CAN"])],
  inverter: [powerIn("DC link"), powerOut("AC output")],
  chargeport: [powerOut("Charge output")],
};

function portsForAsset(a: AssetDefinition): PortDefinition[] | null {
  if (PORT_OVERRIDES[a.id]) return PORT_OVERRIDES[a.id];
  if (a.category === "sensors" || a.family === "imu" || a.family === "gnss")
    return [powerIn(), dataOut("video", "Sensor data")];
  if (isCompute(a) || a.family === "flight")
    return [powerIn(), dataBus("bus", "Data bus")];
  if (a.category === "power") return [powerIn()];
  return null;
}

export const PORTS: Record<string, PortDefinition[]> = Object.fromEntries(
  ASSETS.flatMap((a) => {
    const ports = portsForAsset(a);
    return ports ? ([[a.id, ports]] as [string, PortDefinition[]][]) : [];
  }),
);
/** Uploaded components wire like generic electronics: power in, one data output. */
PORTS.custom = [powerIn(), dataOut("data", "Data out")];

export function portsOf(asset: string): PortDefinition[] {
  return PORTS[asset] ?? [];
}

export type HostItem = Pick<
  BaseItem,
  "id" | "x" | "y" | "width" | "height" | "rotation"
> & {
  pose3d?: Pose3D;
  articulation?: import("../robotics/types").RobotArticulation;
  asset: string;
  kind?: "vehicle" | "component";
  view?: VehicleView;
  customModelId?: string;
};

/** The vehicle or component item a binding may attach to, if it hosts mounts. */
export function resolveHost(project: Project, hostId: string): HostItem | null {
  const candidates: (VehicleItem | ComponentItem)[] = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items.filter((i): i is ComponentItem => i.kind === "component"),
  ];
  const item = candidates.find((i) => i.id === hostId);
  if (!item) return null;
  return item.kind === "vehicle" || MOUNTS[item.asset]
    ? {
        ...item,
        asset: item.asset as string,
        kind: item.kind,
        view: item.kind === "vehicle" ? item.view : undefined,
        customModelId:
          item.kind === "vehicle" || item.kind === "component"
            ? item.customModelId
            : undefined,
      }
    : null;
}

export function mountOccupancy(
  project: Project,
  hostId: string,
): Map<string, string> {
  const occupancy = new Map<string, string>();
  for (const item of project.items)
    if (item.kind === "component" && item.mount?.hostId === hostId)
      occupancy.set(item.mount.mountId, item.id);
  return occupancy;
}

/** Free mounts on a host that accept the asset, in catalog order. */
export function findCompatibleMounts(
  project: Project,
  hostId: string,
  asset: ComponentAsset,
): MountPoint[] {
  const host = resolveHost(project, hostId);
  if (!host) return [];
  const occupied = mountOccupancy(project, hostId);
  return hostMounts(host).filter(
    (m) => m.accepts.includes(asset) && !occupied.has(m.id),
  );
}

/**
 * Mount layout of a host: catalog mounts for built-ins, the platform's
 * saved layout for uploads, and the shared normalized-envelope defaults
 * until the owner edits them.
 */
export type CustomMounts = ReadonlyMap<string, MountPoint[] | undefined>;
export function hostMounts(
  host: {
    asset: string;
    customModelId?: string;
  },
  customMounts?: CustomMounts,
): MountPoint[] {
  if (host.asset !== "custom") return MOUNTS[host.asset] ?? [];
  if (customMounts)
    return customMounts.get(host.customModelId ?? "") ?? MOUNTS.custom;
  return modelMeta(host.customModelId)?.mounts ?? MOUNTS.custom;
}

export function mountDefinition(
  host: { asset: string; customModelId?: string },
  mountId: string,
  customMounts?: CustomMounts,
): MountPoint | null {
  return hostMounts(host, customMounts).find((m) => m.id === mountId) ?? null;
}

export function normalizeAngle(degrees: number): number {
  let r = ((degrees % 360) + 360) % 360;
  if (r > 180) r -= 360;
  return r;
}

/**
 * The 2D placement of a mounted component: the mount anchor (a child-center
 * position in host 0–100 space) scaled through the host's box and rotated by
 * the host's rotation, plus orientation and any user adjustment. Component
 * hosts use the side anchors because their 2D art is a side profile.
 */
export function mountPlacement2d(
  host: HostItem,
  child: { width: number; height: number },
  view: VehicleView | "component",
  mount: MountPoint,
  binding: MountBinding,
): { x: number; y: number; rotation: number } {
  const delta =
    host.kind === "component"
      ? robotMountDelta2d(host.asset, mount.id, host.articulation)
      : undefined;
  const original = view === "top" ? mount.anchor.top : mount.anchor.side;
  const anchor = {
    x: original.x + (delta?.dx ?? 0),
    y: original.y + (delta?.dy ?? 0),
  };
  const angle = ((delta?.rotation ?? 0) * Math.PI) / 180;
  const dx = binding.adjust2d?.dx ?? 0,
    dy = binding.adjust2d?.dy ?? 0;
  const orientation =
    view === "top" ? mount.orientation.top : mount.orientation.side;
  const lx = (anchor.x / 100 - 0.5) * host.width;
  const ly = (anchor.y / 100 - 0.5) * host.height;
  const t = (host.rotation * Math.PI) / 180;
  const cx = host.x + host.width / 2;
  const cy = host.y + host.height / 2;
  const wx = cx + lx * Math.cos(t) - ly * Math.sin(t);
  const wy = cy + lx * Math.sin(t) + ly * Math.cos(t);
  return {
    x: wx - child.width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: wy - child.height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle),
    rotation: normalizeAngle(
      host.rotation +
        orientation +
        (delta?.rotation ?? 0) +
        (binding.adjust2d?.rotation ?? 0),
    ),
  };
}

type Quat = [number, number, number, number];

function eulerDegToQuat(rx: number, ry: number, rz: number): Quat {
  const x = (rx * Math.PI) / 360;
  const y = (ry * Math.PI) / 360;
  const z = (rz * Math.PI) / 360;
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  // Matches three.js Euler 'XYZ': q = qx * qy * qz.
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function quatRotate(
  q: Quat,
  v: [number, number, number],
): [number, number, number] {
  const [x, y, z, w] = q;
  // v' = v + 2w(q̂×v) + 2q̂×(q̂×v)
  const cxx = y * v[2] - z * v[1];
  const cyy = z * v[0] - x * v[2];
  const czz = x * v[1] - y * v[0];
  const dxx = y * czz - z * cyy;
  const dyy = z * cxx - x * czz;
  const dzz = x * cyy - y * cxx;
  return [
    v[0] + 2 * w * cxx + 2 * dxx,
    v[1] + 2 * w * cyy + 2 * dyy,
    v[2] + 2 * w * czz + 2 * dzz,
  ];
}

/** Matches three.js Euler order 'XYZ' (see Euler.setFromRotationMatrix). */
function quatToEulerDeg(q: Quat): { rx: number; ry: number; rz: number } {
  const [x, y, z, w] = q;
  const sinry = 2 * (x * z + w * y);
  const ry = Math.asin(Math.max(-1, Math.min(1, sinry)));
  const gimbal = Math.abs(sinry) > 0.9999999;
  const rx = gimbal
    ? Math.atan2(2 * (y * z - w * x), 1 - 2 * (x * x + y * y))
    : Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + y * y));
  const rz = gimbal
    ? 0
    : Math.atan2(2 * (w * z - x * y), 1 - 2 * (y * y + z * z));
  const deg = (r: number) => (r * 180) / Math.PI;
  return { rx: deg(rx), ry: deg(ry), rz: deg(rz) };
}

/**
 * The 3D pose of a mounted component: the anchor pose (position and rotation
 * in host-local space) composed with the host's pose3d, plus any user
 * adjustment rotated into the host frame. The child keeps its own scale.
 */
export function mountPose3d(
  host: Pose3D,
  childScale: number,
  mount: MountPoint,
  binding: MountBinding,
  robotHost?: HostItem,
): Pose3D {
  const originalMount = mount;
  const frame =
    robotHost?.kind === "component"
      ? robotMountFrame(robotHost.asset, mount.id, robotHost.articulation)
      : undefined;
  if (frame && robotHost?.kind === "component" && robotHost.articulation)
    mount = { ...mount, pose: frameEuler(frame) };
  const qHost = eulerDegToQuat(host.rx, host.ry, host.rz);
  const qMount = eulerDegToQuat(mount.pose.rx, mount.pose.ry, mount.pose.rz);
  const a = binding.adjust3d;
  const qAdjust = a ? eulerDegToQuat(a.rx, a.ry, a.rz) : ([0, 0, 0, 1] as Quat);
  const deltaRotation =
    robotHost?.kind === "component" && robotHost.articulation
      ? robotMountRotation(
          robotHost.asset,
          originalMount.id,
          robotHost.articulation,
        )
      : undefined;
  const adjustment = deltaRotation
    ? rotateVector(deltaRotation, [a?.x ?? 0, a?.y ?? 0, a?.z ?? 0])
    : [a?.x ?? 0, a?.y ?? 0, a?.z ?? 0];
  const offset: [number, number, number] = [
    mount.pose.x + adjustment[0],
    mount.pose.y + adjustment[1],
    mount.pose.z + adjustment[2],
  ];
  const rotated = quatRotate(qHost, [
    offset[0] * host.scale,
    offset[1] * host.scale,
    offset[2] * host.scale,
  ]);
  const euler = quatToEulerDeg(quatMul(quatMul(qHost, qMount), qAdjust));
  return {
    x: host.x + rotated[0],
    y: host.y + rotated[1],
    z: host.z + rotated[2],
    rx: normalizeAngle(euler.rx),
    ry: normalizeAngle(euler.ry),
    rz: normalizeAngle(euler.rz),
    scale: childScale,
  };
}

export function clampRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Recompute every bound item's derived 2D placement and 3D pose caches from
 * its host, mount, and adjustments. Deterministic, so repeated application is
 * stable and undo restores assemblies exactly.
 */
export function recomputeBindings(
  project: Project,
  customMounts?: CustomMounts,
): Project {
  if (!project.items.some((i) => i.kind === "component" && i.mount))
    return project;
  const hostById = new Map<
    string,
    Project["items"][number] | NonNullable<Project["vehicle"]>
  >();
  for (const i of project.items) hostById.set(i.id, i);
  if (project.vehicle) hostById.set(project.vehicle.id, project.vehicle);
  const resolved = new Set<string>();
  for (const start of project.items) {
    // Resolve hosts before children regardless of canvas stacking order. Walk
    // iteratively so long imported assemblies cannot exhaust the call stack.
    const chain: Project["items"] = [];
    const visiting = new Set<string>();
    let cursor = hostById.get(start.id);
    while (cursor && cursor.kind !== "vehicle" && !resolved.has(cursor.id)) {
      if (visiting.has(cursor.id)) {
        // Invalid cycles are normally pruned by schema validation. Leave a
        // raw cyclic assembly unchanged rather than deriving unstable caches.
        for (const item of chain) resolved.add(item.id);
        chain.length = 0;
        break;
      }
      visiting.add(cursor.id);
      chain.push(cursor);
      cursor =
        cursor.kind === "component" && cursor.mount
          ? hostById.get(cursor.mount.hostId)
          : undefined;
    }
    for (const item of chain.reverse()) {
      resolved.add(item.id);
      const nextItem = (() => {
        if (item.kind !== "component" || !item.mount) return item;
        const host = hostById.get(item.mount.hostId);
        if (!host || host.kind === "note") return item;
        const mount = mountDefinition(host, item.mount.mountId, customMounts);
        if (!mount) return item;
        const placement = mountPlacement2d(
          host,
          item,
          host.kind === "vehicle" ? host.view : "component",
          mount,
          item.mount,
        );
        const pose3d = host.pose3d
          ? mountPose3d(
              host.pose3d,
              item.pose3d?.scale ?? 1,
              mount,
              item.mount,
              host,
            )
          : undefined;
        const next = {
          ...item,
          x: clampRange(placement.x, -100000, 100000),
          y: clampRange(placement.y, -100000, 100000),
          rotation: placement.rotation,
          ...(pose3d ? { pose3d } : {}),
        };
        return JSON.stringify(next) === JSON.stringify(item) ? item : next;
      })();
      hostById.set(item.id, nextItem);
    }
  }
  return {
    ...project,
    items: project.items.map((item) => hostById.get(item.id) as typeof item),
  };
}

/** The clamped 2D adjustment that places a mounted item at a requested placement. */
export function bindingAdjust2d(
  host: HostItem,
  child: { width: number; height: number },
  view: VehicleView | "component",
  mount: MountPoint,
  requested: { x: number; y: number; rotation: number },
): NonNullable<MountBinding["adjust2d"]> {
  const base = mountPlacement2d(host, child, view, mount, {
    hostId: host.id,
    mountId: mount.id,
  });
  const delta =
    host.kind === "component"
      ? robotMountDelta2d(host.asset, mount.id, host.articulation)
      : undefined;
  const a = (-(delta?.rotation ?? 0) * Math.PI) / 180,
    dx = requested.x - base.x,
    dy = requested.y - base.y;
  return {
    dx: clampRange(dx * Math.cos(a) - dy * Math.sin(a), -2000, 2000),
    dy: clampRange(dx * Math.sin(a) + dy * Math.cos(a), -2000, 2000),
    rotation: clampRange(
      normalizeAngle(requested.rotation - base.rotation),
      -360,
      360,
    ),
  };
}

function quatConj(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

/**
 * The clamped 3D adjustment that places a mounted item at a requested pose,
 * expressed in the host's local frame so it survives later host motion.
 */
export function bindingAdjust3d(
  host: Pose3D,
  mount: MountPoint,
  requested: Pose3D,
  robotHost?: HostItem,
): NonNullable<MountBinding["adjust3d"]> {
  const frame =
    robotHost?.kind === "component" && robotHost.articulation
      ? robotMountFrame(robotHost.asset, mount.id, robotHost.articulation)
      : undefined;
  if (frame) mount = { ...mount, pose: frameEuler(frame) };
  const qHost = eulerDegToQuat(host.rx, host.ry, host.rz);
  const world: [number, number, number] = [
    requested.x - host.x,
    requested.y - host.y,
    requested.z - host.z,
  ];
  const local = quatRotate(quatConj(qHost), world);
  const qBase = quatMul(
    qHost,
    eulerDegToQuat(mount.pose.rx, mount.pose.ry, mount.pose.rz),
  );
  const qAdj = quatMul(
    quatConj(qBase),
    eulerDegToQuat(requested.rx, requested.ry, requested.rz),
  );
  const e = quatToEulerDeg(qAdj);
  const offset: [number, number, number] = [
    local[0] / host.scale - mount.pose.x,
    local[1] / host.scale - mount.pose.y,
    local[2] / host.scale - mount.pose.z,
  ];
  const rotation =
    robotHost?.kind === "component" && robotHost.articulation
      ? robotMountRotation(robotHost.asset, mount.id, robotHost.articulation)
      : undefined;
  const adjust = rotation
    ? rotateVector(
        inverseFrame({ ...identityFrame(), rotation }).rotation,
        offset,
      )
    : offset;
  return {
    x: clampRange(adjust[0], -2000, 2000),
    y: clampRange(adjust[1], -2000, 2000),
    z: clampRange(adjust[2], -2000, 2000),
    rx: clampRange(e.rx, -360, 360),
    ry: clampRange(e.ry, -360, 360),
    rz: clampRange(e.rz, -360, 360),
  };
}

/**
 * The nearest host with a free compatible mount whose inflated bounds
 * contain the point, or null. Guides the mount chooser after an add.
 */
export function hostNear(
  project: Project,
  point: Point,
  asset: ComponentAsset,
  radius = 70,
): string | null {
  let best: { id: string; distance: number } | null = null;
  const candidates: (VehicleItem | ComponentItem)[] = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items.filter((i): i is ComponentItem => i.kind === "component"),
  ];
  for (const host of candidates) {
    if (!MOUNTS[host.asset]) continue;
    if (!findCompatibleMounts(project, host.id, asset).length) continue;
    const distance = Math.max(
      host.x - point.x,
      point.x - (host.x + host.width),
      host.y - point.y,
      point.y - (host.y + host.height),
      0,
    );
    if (distance > radius) continue;
    if (!best || distance < best.distance) best = { id: host.id, distance };
  }
  return best?.id ?? null;
}

/** A host with a free compatible mount, for placement offers in 3D. */
export function hostWithFreeMount(
  project: Project,
  asset: ComponentAsset,
): string | null {
  const candidates: (VehicleItem | ComponentItem)[] = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items.filter((i): i is ComponentItem => i.kind === "component"),
  ];
  for (const host of candidates) {
    if (!MOUNTS[host.asset]) continue;
    if (findCompatibleMounts(project, host.id, asset).length) return host.id;
  }
  return null;
}

/** Display name for a host, used by the inspector, chooser, and summaries. */
export function hostDisplayName(project: Project, hostId: string): string {
  const host = resolveHost(project, hostId);
  if (!host) return "host";
  if (host.id === project.vehicle?.id)
    return (
      project.vehicle.label ||
      (project.vehicle.asset === "custom"
        ? modelMeta(project.vehicle.customModelId)?.name
        : undefined) ||
      vehicleDefinition(host.asset).name ||
      "platform"
    );
  return (
    project.items.find((i) => i.id === host.id)?.label ||
    ASSETS.find((a) => a.id === host.asset)?.name ||
    "host"
  );
}
