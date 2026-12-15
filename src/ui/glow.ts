// The colour a ready part glows in: one hue per part where the part has a
// look of its own (a LiDAR, a camera, a supply), the kind's colour otherwise.
// The hue's hex comes from the theme's palette, deep on the light canvas and
// bright on the dark one, so a band reads in both (ruling R102, tuned after
// the first deploy). Screen only; exports never glow.

import { getPart } from "../parts/catalog";
import type { Category } from "../parts/types";
import type { SimVisual } from "../sim/types";
import { LIGHT, type GlowHue, type Palette } from "./palette";

const BY_PART: Readonly<Record<string, GlowHue>> = {
  "ld19-lidar": "teal",
  "hc-sr04": "sky",
  "mpu6050-gy521": "violet",
  bno085: "violet",
  tcrt5000: "amber",
  "pi-camera-module-3": "pink",
  "rdk-x5-camera-rs800w": "pink",
  "rdk-x3-camera-rs400w": "pink",
  "rdk-x3-camera-rs800w": "pink",
  "rdk-stereo-camera": "pink",
  "yahboom-imx219-camera": "pink",
  "arducam-mini-2mp-plus": "pink",
  "realsense-d457": "pink",
  "ssd1306-oled-i2c": "ice",
  "ssd1306-oled-128x32-i2c": "ice",
  "sh1106-oled-i2c": "ice",
  "waveshare-oled-049-i2c": "ice",
  "lcd-1602-i2c": "ice",
  "st7735r-tft-128x160": "ice",
  "st7789-tft-240x240": "ice",
  "gc9a01-tft-round": "ice",
  "ili9341-tft-touch": "ice",
  "ssd1351-oled-128x128": "ice",
  "ssd1331-oled-96x64": "ice",
  "sharp-memory-lcd-144x168": "ice",
  "max7219-matrix": "amber",
  "neopixel-ring-16": "amber",
  "max7219-digits": "amber",
  "tm1637-display": "amber",
  "ht16k33-alphanumeric": "amber",
  "epaper-2in13-v4": "ice",
  "hc05-bluetooth": "bluetooth",
  "aa-pack-4": "green",
  "aa-pack-6": "green",
  "lipo-1s": "green",
  "tp4056-module": "green",
  mt3608: "green",
  "lipo-2s": "green",
  "lipo-3s": "green",
  "battery-9v": "green",
  lm2596: "green",
  "pololu-s9v11f5": "green",
  "pololu-s9v11f3s5": "green",
  "husb238-pd": "green",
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

/** How a part's icon moves while its device runs: a motor or LiDAR spins. */
export type IconMotion = "spin";

// Parts whose icon turns while the console has them turning (R120, amended by R195): every
// other icon stays still, its state being the console's badge above it and the wires into it.
const SPINS: ReadonlySet<string> = new Set(["tt-gear-motor", "n20-encoder-motor", "ld19-lidar"]);

/** The motion a part's icon can make (R195), or null for one that stays still. */
export function iconMotion(type: string): IconMotion | null {
  return SPINS.has(type) ? "spin" : null;
}

/**
 * The diagram's one tempo (R195): every moving thing is a whole number of beats or an even share of
 * one, so nothing beats against anything else. The same value is `--beat` in styles.css.
 */
export const BEAT_S = 1.6;

/** A turn's length in seconds at a speed (-1..1): one beat at full speed, in steps of a tenth, so a reading that wavers doesn't restart the turn. */
export function spinSeconds(speed: number): number {
  const step = Math.max(1, Math.round(Math.min(1, Math.abs(speed)) * 10));
  return Math.round((BEAT_S * 10 * 100) / step) / 100;
}

/** An icon that runs now: its motion, how long a turn takes, and whether it turns backwards. */
export type IconRun = { motion: IconMotion; seconds: number; reverse: boolean };

/** Slower than this is standing still: no turn is drawn. */
const STILL = 0.05;

/**
 * How a part's icon runs now, from its device's state in the console (R195): only while the part is
 * actually doing something (a motor turns at a speed, a LiDAR sweeps). Null when it isn't, and
 * always without the console: being ready is the glow's to say, not the icon's.
 */
export function iconRun(type: string, visual: SimVisual | undefined): IconRun | null {
  if (!visual || iconMotion(type) !== "spin") return null;
  if (visual.kind === "motor")
    return Math.abs(visual.speed) < STILL ? null : { motion: "spin", seconds: spinSeconds(visual.speed), reverse: visual.speed < 0 };
  if (visual.kind === "lidar") return visual.sweeping ? { motion: "spin", seconds: BEAT_S, reverse: false } : null;
  return null;
}
