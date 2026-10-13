import { EXTENDED_ASSETS } from "./extendedCatalog";
import type { ComponentAsset, VehicleAsset } from "../model/types";
export type AssetDefinition = {
  id: ComponentAsset;
  name: string;
  category: string;
  aliases: string[];
  width: number;
  height: number;
  description: string;
  collection?: string;
  manufacturer?: string;
  sourceUrl?: string;
  family?: string;
  modelSize?: readonly number[];
};
export const ASSETS: AssetDefinition[] = [
  ...EXTENDED_ASSETS.map((a) => ({ ...a, aliases: [...a.aliases] })),
  {
    id: "ultrasonic",
    name: "Ultrasonic sensor",
    category: "sensors",
    aliases: ["parking", "sonar"],
    width: 48,
    height: 48,
    description: "Close-range proximity",
  },
  {
    id: "gnss",
    name: "GNSS antenna",
    category: "sensors",
    aliases: ["gps", "positioning", "navigation"],
    width: 56,
    height: 48,
    description: "Satellite positioning",
  },
  {
    id: "thermal",
    name: "Thermal camera",
    category: "sensors",
    aliases: ["infrared", "night vision"],
    width: 62,
    height: 48,
    description: "Thermal perception",
  },
  {
    id: "headlamp",
    name: "Headlamp",
    category: "exterior",
    aliases: ["light", "headlight"],
    width: 68,
    height: 42,
    description: "Forward illumination",
  },
  {
    id: "chargeport",
    name: "Charging port",
    category: "exterior",
    aliases: ["charger", "plug", "ccs"],
    width: 48,
    height: 58,
    description: "Charging interface",
  },
  {
    id: "inverter",
    name: "Inverter",
    category: "power",
    aliases: ["power electronics", "dc ac"],
    width: 80,
    height: 60,
    description: "Electric drive conversion",
  },
  {
    id: "lidar",
    name: "Lidar",
    category: "sensors",
    aliases: ["laser", "3d"],
    width: 62,
    height: 62,
    description: "360° spatial perception",
  },
  {
    id: "radar",
    name: "Radar",
    category: "sensors",
    aliases: ["mmwave", "distance"],
    width: 64,
    height: 48,
    description: "Range & velocity sensing",
  },
  {
    id: "camera",
    name: "Camera",
    category: "sensors",
    aliases: ["vision", "optical"],
    width: 62,
    height: 48,
    description: "Visual perception",
  },
  {
    id: "mirror",
    name: "Side mirror",
    category: "exterior",
    aliases: ["rearview"],
    width: 64,
    height: 44,
    description: "Exterior visibility",
  },
  {
    id: "ivi",
    name: "IVI display",
    category: "exterior",
    aliases: ["infotainment", "screen", "cockpit"],
    width: 96,
    height: 60,
    description: "In-vehicle experience",
  },
  {
    id: "wheel",
    name: "Wheel",
    category: "exterior",
    aliases: ["tire", "tyre"],
    width: 62,
    height: 62,
    description: "Wheel & tire assembly",
  },
  {
    id: "battery",
    name: "Battery",
    category: "power",
    aliases: ["energy", "pack"],
    width: 84,
    height: 58,
    description: "Energy storage",
  },
  {
    id: "ecu",
    name: "Control unit",
    category: "power",
    aliases: ["ecu", "compute", "controller"],
    width: 78,
    height: 62,
    description: "Processing & control",
  },
  {
    id: "motor",
    name: "Electric motor",
    category: "power",
    aliases: ["drive", "powertrain"],
    width: 74,
    height: 62,
    description: "Electric propulsion",
  },
];
export const VEHICLES: {
  id: VehicleAsset;
  name: string;
  width: number;
  height: number;
}[] = [
  { id: "car", name: "Passenger car", width: 220, height: 430 },
  { id: "suv", name: "SUV", width: 240, height: 450 },
  { id: "van", name: "Delivery van", width: 240, height: 480 },
  { id: "truck", name: "Truck", width: 240, height: 540 },
  { id: "motorcycle", name: "Motorcycle", width: 150, height: 320 },
  { id: "bicycle", name: "Bicycle", width: 90, height: 200 },
  { id: "escooter", name: "Electric scooter", width: 70, height: 150 },
  { id: "tricycle", name: "Cargo tricycle", width: 110, height: 210 },
  { id: "airplane", name: "Airplane", width: 480, height: 480 },
  { id: "drone", name: "Quadcopter drone", width: 340, height: 340 },
];
/** Catalog entry behind every uploaded GLB platform; per-upload names come from the model store. */
export const CUSTOM_VEHICLE: (typeof VEHICLES)[number] = {
  id: "custom",
  name: "Custom model",
  width: 240,
  height: 420,
};
export function vehicleDefinition(asset: string) {
  return VEHICLES.find((v) => v.id === asset) ?? CUSTOM_VEHICLE;
}
export const COLLECTIONS = [
  { id: "all", name: "All collections" },
  { id: "automotive", name: "Automotive" },
  { id: "compact", name: "Compact & wearable" },
  { id: "robotics", name: "Robotics" },
  { id: "drobotics", name: "D-Robotics ecosystem" },
  { id: "horizon", name: "Horizon Robotics" },
];
export const CATEGORIES = [
  { id: "all", name: "All parts" },
  { id: "sensors", name: "Sensors" },
  { id: "exterior", name: "Cockpit & exterior" },
  { id: "power", name: "Power & control" },
  { id: "wearables", name: "Helmets & wearables" },
  { id: "robots", name: "Robot bodies" },
  { id: "actuation", name: "Actuators & end-effectors" },
  { id: "compute", name: "Compute & control" },
  { id: "accessories", name: "Accessories" },
];
export function searchAssets(
  query: string,
  category: string,
  collection = "all",
): AssetDefinition[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return ASSETS.filter((a) => {
    const haystack = [a.name, a.manufacturer ?? "", a.description, ...a.aliases]
      .join(" ")
      .toLowerCase();
    return (
      (category === "all" || category === a.category) &&
      (collection === "all" || collection === (a.collection ?? "automotive")) &&
      terms.every((term) => haystack.includes(term))
    );
  });
}
export const COMPONENT_IDS = ["custom", ...ASSETS.map((a) => a.id)] as [
  ComponentAsset,
  ...ComponentAsset[],
];
export function supportsCoverage(id: ComponentAsset) {
  return (
    ["lidar", "radar", "camera", "ultrasonic", "thermal"].includes(id) ||
    ["lidar", "radar", "camera", "stereo", "tof", "thermal"].includes(
      assetDefinition(id)?.family ?? "",
    )
  );
}
export function fullCircleCoverage(id: ComponentAsset) {
  return id === "lidar" || id === "compactlidar";
}
/** Uploaded models fall back to neutral library metadata; names come from the model store. */
export const CUSTOM_COMPONENT: AssetDefinition = {
  id: "custom",
  name: "Custom model",
  category: "custom",
  aliases: ["upload", "glb", "import"],
  width: 64,
  height: 64,
  description: "Uploaded GLB model",
};
export function assetDefinition(id: ComponentAsset) {
  return ASSETS.find((a) => a.id === id) ?? CUSTOM_COMPONENT;
}

export function vehicleDimensions(asset: VehicleAsset, view: "top" | "side") {
  const d = vehicleDefinition(asset);
  return view === "top"
    ? { width: d.width, height: d.height }
    : {
        width: d.height,
        height:
          asset === "airplane" || asset === "drone" ? d.width / 2 : d.width,
      };
}
