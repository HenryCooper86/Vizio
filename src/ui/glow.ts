// The colour a ready part glows in: one hue per part where the part has a
// look of its own (a LiDAR, a camera, a servo), the kind's colour otherwise.
// The hue's hex comes from the theme's palette, deep on the light canvas and
// bright on the dark one, so a band reads in both (ruling R102, tuned after
// the first deploy). Screen only; exports never glow.

import { getPart } from "../parts/catalog";
import type { Category } from "../parts/types";
import { LIGHT, type GlowHue, type Palette } from "./palette";

const BY_PART: Readonly<Record<string, GlowHue>> = {
  "ld19-lidar": "teal",
  "hc-sr04": "sky",
  "mpu6050-gy521": "violet",
  tcrt5000: "amber",
  "pi-camera-module-3": "pink",
  "rdk-x5-camera-rs800w": "pink",
  "rdk-x3-camera-rs400w": "pink",
  "rdk-x3-camera-rs800w": "pink",
  "rdk-stereo-camera": "pink",
  "yahboom-imx219-camera": "pink",
  "realsense-d457": "pink",
  "ssd1306-oled-i2c": "ice",
  "hc05-bluetooth": "bluetooth",
  sg90: "orange",
  mg996r: "orange",
  sts3215: "orange",
  "tt-gear-motor": "ember",
  "nema17-stepper": "ember",
  "aa-pack-4": "green",
  "aa-pack-6": "green",
  "lipo-2s": "green",
  lm2596: "green",
  "dc-power-supply-12v": "green",
  "rdk-x5-power-adapter": "green",
  "rdk-x5-poe-module": "green",
};

/** The hue a part type glows in, or null for a part that takes its kind's colour. */
export const glowHue = (type: string): GlowHue | null => BY_PART[type] ?? null;

/** The glow colour of a part type in a theme; an unknown type gets the Helpers colour. */
export function glowColor(type: string, palette: Palette = LIGHT): string {
  const hue = glowHue(type);
  return hue ? palette.glow[hue] : palette.kind[getPart(type)?.category ?? "Helpers"].color;
}

/** How a ready part's icon moves: a gear spins, a servo sways, a sensor blinks, a board or supply breathes. */
export type IconMotion = "spin" | "sway" | "blink" | "breathe";

// Parts whose icon has a motion of its own; everything else moves by kind.
const MOTION_BY_PART: Readonly<Record<string, IconMotion>> = {
  "tt-gear-motor": "spin",
  "nema17-stepper": "spin",
  "ld19-lidar": "spin",
  sg90: "sway",
  mg996r: "sway",
  sts3215: "sway",
  "ssd1306-oled-i2c": "blink",
  "hc05-bluetooth": "blink",
};

// The motion a kind's icons share; the Helpers (a button, relay, shifter or
// adapter) stay still, since they have nothing of their own to show running.
const MOTION_BY_KIND: Readonly<Partial<Record<Category, IconMotion>>> = {
  Sensors: "blink",
  Boards: "breathe",
  Power: "breathe",
  Drivers: "breathe",
};

/** The motion a ready part's icon makes on screen (R120), or null for one that stays still. */
export function iconMotion(type: string): IconMotion | null {
  const own = MOTION_BY_PART[type];
  if (own) return own;
  const def = getPart(type);
  return def ? (MOTION_BY_KIND[def.category] ?? null) : null;
}
