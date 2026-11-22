// The colour a ready part glows in: one hue per part where the part has a
// look of its own (a LiDAR, a camera, a supply), the kind's colour otherwise.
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
  "lcd-1602-i2c": "ice",
  "max7219-matrix": "amber",
  "hc05-bluetooth": "bluetooth",
  "aa-pack-4": "green",
  "aa-pack-6": "green",
  "lipo-2s": "green",
  "lipo-3s": "green",
  "battery-9v": "green",
  lm2596: "green",
  "dc-power-supply-12v": "green",
  "rdk-x5-power-adapter": "green",
  "rdk-x5-poe-module": "green",
};

// A ready part must never look wrong, so no glow is a red or an orange (the
// app's danger and warning colours). The Drivers' kind colour is a crimson,
// right for their icon and edge but not for a glow: every driver glows lime.
// Motors and servos take their kind's blue.
const BY_KIND: Readonly<Partial<Record<Category, GlowHue>>> = { Drivers: "lime" };

/** The hue a part type glows in, or null for a part that takes its kind's colour. */
export const glowHue = (type: string): GlowHue | null => {
  const category = getPart(type)?.category;
  return BY_PART[type] ?? (category ? BY_KIND[category] : undefined) ?? null;
};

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
  "n20-encoder-motor": "spin",
  "ld19-lidar": "spin",
  sg90: "sway",
  mg90s: "sway",
  mg996r: "sway",
  sts3215: "sway",
  "ssd1306-oled-i2c": "blink",
  "lcd-1602-i2c": "blink",
  "max7219-matrix": "blink",
  "hc05-bluetooth": "blink",
  nrf24l01: "blink",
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
