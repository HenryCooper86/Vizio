export type VehicleAsset =
  "car" | "suv" | "van" | "truck" | "motorcycle" | "airplane" | "drone";
export type ComponentAsset =
  | "lidar"
  | "radar"
  | "camera"
  | "mirror"
  | "ivi"
  | "wheel"
  | "battery"
  | "ecu"
  | "motor";
export type VehicleView = "top" | "side";
export type Point = { x: number; y: number };
export type Viewport = Point & { zoom: number };
export type Coverage = { visible: boolean; radius: number; angle: number };
export type BaseItem = {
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
};
export type ComponentItem = BaseItem & {
  kind: "component";
  asset: ComponentAsset;
  coverage?: Coverage;
};
export type NoteItem = BaseItem & { kind: "note"; text: string };
export type Item = VehicleItem | ComponentItem | NoteItem;
export type Connection = {
  id: string;
  source: string;
  target: string;
  label: string;
  arrow: boolean;
  color: string;
};
export type Project = {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  vehicle: VehicleItem | null;
  items: (ComponentItem | NoteItem)[];
  connections: Connection[];
};
export type Tool = "select" | "pan" | "connect" | "note";
