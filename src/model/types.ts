import type { BehaviorModel } from "../behavior/types";
import type { InterfaceDeclaration } from "./interfaces";
import type { RobotArticulation } from "../robotics/types";
import type { ExtendedComponentAsset } from "../assets/extendedCatalog";
import type { ConnectionKind, MountBinding } from "../assets/interactions";
import type { ConceptReview } from "./review";
import type {
  HardwareProfile,
  PhysicalProfile,
  MotionScenario,
} from "./prototyping";
import type { AssetMaterials, PartMaterials } from "./materials";
export type VehicleAsset =
  | "car"
  | "suv"
  | "van"
  | "truck"
  | "motorcycle"
  | "bicycle"
  | "escooter"
  | "tricycle"
  | "airplane"
  | "drone"
  | "custom";
export type ComponentAsset =
  | ExtendedComponentAsset
  | "lidar"
  | "radar"
  | "camera"
  | "mirror"
  | "ivi"
  | "wheel"
  | "battery"
  | "ecu"
  | "motor"
  | "ultrasonic"
  | "gnss"
  | "thermal"
  | "headlamp"
  | "chargeport"
  | "inverter"
  | "custom";
export type VisualStyle = "realistic" | "cad" | "stylized";
export type VehicleView = "top" | "side";
export type Point = { x: number; y: number };
export type Viewport = Point & { zoom: number };
export type Coverage = { visible: boolean; radius: number; angle: number };
export type Pose3D = {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
};
export type ItemGroup = { id: string; name: string };
/** A logical assembly boundary maps to a real component port, not a synthetic wire endpoint. */
export type AssemblyBoundaryPort = {
  id: string;
  label: string;
  itemId: string;
  portId: string;
};
export type AssemblyInstance = {
  id: string;
  name: string;
  itemIds: string[];
  ports: AssemblyBoundaryPort[];
};
export type BaseItem = {
  pose3d?: Pose3D;
  groupId?: string;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  label: string;
  color: string;
  locked: boolean;
};
export type VehicleItem = BaseItem & {
  kind: "vehicle";
  asset: VehicleAsset;
  view: VehicleView;
  customModelId?: string;
  /** Saved per-region visual overrides; the 2D layout color stays `color`. */
  materials?: AssetMaterials;
  physical?: PhysicalProfile;
};
export type ComponentItem = BaseItem & {
  articulation?: RobotArticulation;
  kind: "component";
  asset: ComponentAsset;
  coverage?: Coverage;
  mount?: MountBinding;
  customModelId?: string;
  /** Saved per-region visual overrides; the 2D layout color stays `color`. */
  materials?: AssetMaterials;
  /** Saved per-part visual overrides keyed by rig part id; parts inherit
   * unset fields from `materials`. Robot components only. */
  partMaterials?: PartMaterials;
  hardware?: HardwareProfile;
  physical?: PhysicalProfile;
};
export type NoteItem = BaseItem & { kind: "note"; text: string };
export type Item = VehicleItem | ComponentItem | NoteItem;
export type Connection = {
  id: string;
  source: string;
  target: string;
  kind: ConnectionKind;
  technology?: string;
  sourcePort?: string;
  targetPort?: string;
  label: string;
  arrow: boolean;
  color: string;
  declaration?: InterfaceDeclaration;
};
export type PresentationView = {
  camera: {
    position: [number, number, number];
    target: [number, number, number];
  };
  explosion: { amount: number; mode: "materials" | "assembly" };
  grid: boolean;
  orbit: boolean;
};
export type PresentationScene = PresentationView & {
  id: string;
  name: string;
  caption: string;
  duration: number;
};
/** Per-concept advisory preferences; travels with the document. */
export type AdvisorySettings = {
  disabledPacks?: string[];
  mipiMaxLength?: number;
};
export type Project = {
  behavior?: { models: BehaviorModel[] };
  motion?: { scenarios: MotionScenario[] };
  budget?: { durationHours: number };
  review?: ConceptReview;
  assemblies?: AssemblyInstance[];
  presentation?: { scenes: PresentationScene[] };
  /** Advisory check settings: silenced rule packs and the MIPI run limit. */
  advisories?: AdvisorySettings;
  schemaVersion: 5;
  visualStyle?: VisualStyle;
  groups: ItemGroup[];
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  vehicle: VehicleItem | null;
  items: (ComponentItem | NoteItem)[];
  connections: Connection[];
};
export type Tool = "select" | "pan" | "connect" | "note";
