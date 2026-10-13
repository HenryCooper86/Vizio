export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];
export type Frame = { position: Vec3; rotation: Quat };
export type RobotArticulation = { version: 1; values: Record<string, number> };
export type RobotPartSelection = { itemId: string; partId: string };
export type RobotControl = {
  id: string;
  label: string;
  ownerPartId: string;
  unit: "deg" | "mm";
  min: number;
  max: number;
  neutral: number;
};
export type RobotDrive = { controlId: string; axis: Vec3; gain: number };
export type RobotSolid = {
  smooth?: boolean;
  id: string;
  frame: Frame;
  shape:
    | { kind: "box"; size: Vec3 }
    | { kind: "cylinder"; radius: number; length: number; segments: number }
    | { kind: "polyhedron"; faces: readonly (readonly Vec3[])[] };
  finish: "shell" | "accent" | "metal" | "dark" | "glass" | "rubber";
};
export type RobotPart = {
  id: string;
  label: string;
  parentId: string | null;
  rest: Frame;
  drives: readonly RobotDrive[];
  solids: readonly RobotSolid[];
};
export type RobotAssembly = {
  asset: string;
  version: 1;
  parts: readonly RobotPart[];
  controls: readonly RobotControl[];
  view: {
    right: Vec3;
    up: Vec3;
    depth: Vec3;
    origin: readonly [number, number];
    unitsPerMeter: readonly [number, number];
  };
};
export type RobotEvaluation = {
  frames: ReadonlyMap<string, Frame>;
  controls: ReadonlyMap<string, { frame: Frame; axis: Vec3 }>;
};
