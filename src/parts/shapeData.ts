// The parts' shapes by part type (R169), each file made from its makers'
// documents: the boards from their layout files, the modules and devices
// from their datasheet drawings. See shapes.ts for the format and the frame.

import type { PartShape } from "./shapes";
import { BOARD_SHAPES } from "./shapeData/boards";
import { DEVICE_SHAPES } from "./shapeData/devices";
import { MODULE_SHAPES } from "./shapeData/modules";
import { CONTROL_SHAPES } from "./shapeData/controls";
import { VISION_SHAPES } from "./shapeData/vision";
import { WEARABLE_SHAPES } from "./shapeData/wearable";
import { SCREEN_SHAPES } from "./shapeData/screens";
import { POWER_SHAPES } from "./shapeData/power";

export const SHAPES: Readonly<Record<string, PartShape>> = { ...BOARD_SHAPES, ...MODULE_SHAPES, ...DEVICE_SHAPES, ...CONTROL_SHAPES, ...VISION_SHAPES, ...WEARABLE_SHAPES, ...SCREEN_SHAPES, ...POWER_SHAPES };

export function shapeOf(type: string): PartShape | null {
  return SHAPES[type] ?? null;
}
