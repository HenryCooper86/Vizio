import type { ComponentAsset } from "../model/types";
import type { MountPoint } from "./interactions";

/** Illustrative attachment locations relative to each centered physical envelope. */
export function roboticsMounts(
  sensors: ComponentAsset[],
  electronics: ComponentAsset[],
): Record<string, MountPoint[]> {
  const tools: ComponentAsset[] = [
    "robotichand",
    "robotgripper",
    "forcetorquesensor",
  ];
  const mount = (
    id: string,
    label: string,
    accepts: ComponentAsset[],
    x: number,
    y: number,
    px: number,
    py: number,
    pz: number,
    rotation = 0,
  ): MountPoint => ({
    id,
    label,
    accepts,
    anchor: { top: { x, y }, side: { x, y } },
    orientation: { top: rotation, side: rotation },
    pose: { x: px, y: py, z: pz, rx: 0, ry: 0, rz: rotation },
  });
  return {
    humanoid: [
      mount("head", "Head sensor", sensors, 50, 13, 0, 0.72, -0.2),
      mount("chest", "Chest electronics", electronics, 50, 35, 0, 0.33, -0.16),
      mount("back", "Backpack", electronics, 60, 44, 0, 0.24, 0.19),
      mount(
        "left-wrist",
        "Left wrist",
        tools,
        21,
        64,
        -0.29,
        -0.14,
        -0.04,
        180,
      ),
      mount(
        "right-wrist",
        "Right wrist",
        tools,
        79,
        64,
        0.29,
        -0.14,
        -0.04,
        180,
      ),
      mount(
        "shoulder",
        "Shoulder joint",
        ["jointactuator", "rotaryencoder"],
        28,
        31,
        -0.25,
        0.4,
        0,
      ),
    ],
    robotdog: [
      mount("front", "Front sensor", sensors, 87, 40, 0, 0.17, -0.49),
      mount("deck", "Payload deck", electronics, 47, 28, 0, 0.3, 0),
      mount("rear", "Rear payload", electronics, 18, 37, 0, 0.17, 0.43),
      mount(
        "hip",
        "Hip joint",
        ["jointactuator", "rotaryencoder"],
        69,
        51,
        0.23,
        0.13,
        0.27,
      ),
    ],
    deliveryrobot: [
      mount("mast", "Sensor mast", sensors, 60, 14, 0, 0.38, -0.045),
      mount("front", "Front sensor", sensors, 55, 59, 0, 0.03, -0.405),
      mount("cargo", "Cargo lid", electronics, 49, 34, 0, 0.25, 0),
      mount("rear", "Rear electronics", electronics, 24, 61, 0, 0, 0.38),
    ],
    trackedrover: [
      mount("front", "Front sensor", sensors, 82, 41, 0, 0.06, -0.485),
      mount("deck", "Payload deck", electronics, 51, 27, 0, 0.22, 0),
      mount("rear", "Rear electronics", electronics, 22, 39, 0, 0.06, 0.43),
    ],
    robotarm: [
      mount("tool", "Wrist tool flange", tools, 77, 48, 0, 0.24, -0.28, 180),
      mount("wrist-camera", "Wrist camera", sensors, 70, 34, 0.075, 0.36, -0.2),
      mount("base", "Base electronics", electronics, 34, 82, 0, -0.42, 0.25),
    ],
    jointactuator: [
      mount("shaft", "Shaft feedback", ["rotaryencoder"], 50, 40, 0, 0.055, 0),
    ],
    forcetorquesensor: [
      mount(
        "tool",
        "Tool flange",
        ["robotichand", "robotgripper"],
        50,
        40,
        0,
        0.024,
        0,
      ),
    ],
  };
}
