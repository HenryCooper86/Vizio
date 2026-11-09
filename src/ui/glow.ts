// The colour a ready part glows in: one per part where the part has a look
// of its own (a LiDAR, a camera, a servo), the kind's colour otherwise. The
// same hex in both themes: each is saturated enough to read on the light and
// the dark canvas. Screen only; exports never glow.

import { getPart } from "../parts/catalog";
import { KIND_LOOK } from "./partLook";

const TEAL = "#14B8A6";
const SKY = "#38BDF8";
const VIOLET = "#A78BFA";
const AMBER = "#F59E0B";
const PINK = "#F472B6";
const ICE = "#BAE6FD";
const BLUETOOTH = "#3B82F6";
const ORANGE = "#FB923C";
const EMBER = "#F97316";
const GREEN = "#22C55E";

const BY_PART: Readonly<Record<string, string>> = {
  "ld19-lidar": TEAL,
  "hc-sr04": SKY,
  "mpu6050-gy521": VIOLET,
  tcrt5000: AMBER,
  "pi-camera-module-3": PINK,
  "rdk-x5-camera-rs800w": PINK,
  "rdk-x3-camera-rs400w": PINK,
  "rdk-x3-camera-rs800w": PINK,
  "rdk-stereo-camera": PINK,
  "yahboom-imx219-camera": PINK,
  "realsense-d457": PINK,
  "ssd1306-oled-i2c": ICE,
  "hc05-bluetooth": BLUETOOTH,
  sg90: ORANGE,
  mg996r: ORANGE,
  sts3215: ORANGE,
  "tt-gear-motor": EMBER,
  "nema17-stepper": EMBER,
  "aa-pack-4": GREEN,
  "aa-pack-6": GREEN,
  "lipo-2s": GREEN,
  lm2596: GREEN,
  "dc-power-supply-12v": GREEN,
  "rdk-x5-power-adapter": GREEN,
  "rdk-x5-poe-module": GREEN,
};

/** The glow colour of a part type; an unknown type gets the Helpers colour. */
export function glowColor(type: string): string {
  return BY_PART[type] ?? KIND_LOOK[getPart(type)?.category ?? "Helpers"].color;
}
