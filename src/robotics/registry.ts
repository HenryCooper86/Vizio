// Released authoring bounds are fixed: reshaping a shell must not move saved joint pivots.
import referenceEnvelopes from "./reference-envelopes.json";
import { normalizeAssembly } from "./normalize";
import type { Vec3 } from "./types";
const sizes: Record<string, Vec3> = {
  humanoid: [0.64, 1.65, 0.38],
  robotdog: [0.48, 0.58, 0.95],
  deliveryrobot: [0.62, 0.75, 0.8],
  trackedrover: [0.7, 0.48, 0.96],
  robotarm: [0.58, 1.05, 0.7],
  robotichand: [0.14, 0.22, 0.055],
  robotgripper: [0.14, 0.12, 0.075],
  jointactuator: [0.11, 0.11, 0.07],
  motorcontroller: [0.13, 0.04, 0.09],
  rotaryencoder: [0.05, 0.05, 0.04],
  forcetorquesensor: [0.085, 0.04, 0.085],
  robotbattery: [0.2, 0.09, 0.14],
  chargingdock: [0.65, 0.4, 0.55],
};
import { humanoid } from "./assemblies/humanoid";
import { quadruped } from "./assemblies/quadruped";
import { mobile } from "./assemblies/mobile";
import { arm } from "./assemblies/arm";
import { hand, gripper, rotary } from "./assemblies/tools";
import { fixed } from "./assemblies/fixed";
import type { RobotAssembly } from "./types";
const rigs = new Map<string, RobotAssembly>(
  [
    humanoid(),
    quadruped(),
    mobile(),
    mobile(true),
    arm(),
    hand(),
    gripper(),
    rotary(),
    rotary(true),
    ...[
      "motorcontroller",
      "forcetorquesensor",
      "robotbattery",
      "chargingdock",
    ].map(fixed),
  ].map((r) => [
    r.asset,
    normalizeAssembly(
      r,
      sizes[r.asset],
      referenceEnvelopes[r.asset as keyof typeof referenceEnvelopes],
    ),
  ]),
);
export const robotAssembly = (asset: string): RobotAssembly | undefined =>
  rigs.get(asset);
