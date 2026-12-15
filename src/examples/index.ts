// The ready-made example projects: one per board family, each a complete,
// correctly wired design a maker can open as their own copy (Designs →
// Examples). Every example has no warnings and every part ready, which the
// shared tests in examples.test.ts hold them to. Titles and blurbs are in
// src/i18n/examples.ts.

import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { esp32Radar } from "./esp32Radar";
import { nanoTurntable } from "./nanoTurntable";
import { obstacleCar } from "./obstacleCar";
import { unoLineFollower } from "./unoLineFollower";
import { pi5Lidar } from "./pi5Lidar";
import { picoTiltDisplay } from "./picoTiltDisplay";
import { rdkX5Vision } from "./rdkX5Vision";
import { unoBluetoothCar } from "./unoBluetoothCar";
import { pi5PanTilt } from "./pi5PanTilt";
import { picoWeatherStation } from "./picoWeatherStation";
import { esp32RobotArm } from "./esp32RobotArm";
import { esp32BusArm } from "./esp32BusArm";
import { pi5Humanoid } from "./pi5Humanoid";
import { pi5DualArm, pi5G2, pi5RobotDog, pi5WheeledDog } from "./pi5Robots";
import { esp32CameraSlider, picoSunTracker, unoPlantMonitor } from "./sensorProjects";
import { c3DistanceGauge, megaGpsRover, pi4MotionCamera, picoWMatrixSign } from "./newBoards";
import { pi4ArGlasses, s3HelmetHud, s3SmartHelmet } from "./hudProjects";

export type ExampleId =
  | "obstacle-car"
  | "esp32-radar"
  | "nano-turntable"
  | "uno-line-follower"
  | "pico-tilt-display"
  | "pi5-lidar"
  | "rdk-x5-vision"
  | "uno-bluetooth-car"
  | "pi5-pan-tilt"
  | "pico-weather-station"
  | "esp32-robot-arm"
  | "esp32-bus-arm"
  | "pi5-humanoid"
  | "pi5-robot-dog"
  | "pi5-wheeled-dog"
  | "pi5-dual-arm"
  | "pi5-g2"
  | "uno-plant-monitor"
  | "esp32-camera-slider"
  | "pico-sun-tracker"
  | "mega-gps-rover"
  | "pi4-motion-camera"
  | "picow-matrix-sign"
  | "c3-distance-gauge"
  | "s3-helmet-hud"
  | "pi4-ar-glasses"
  | "s3-smart-helmet";

export type ExampleDef = {
  id: ExampleId;
  /** The board part type the example is built around (its kind colours the row). */
  board: string;
  /** A fresh design with new ids; `lang` names the design and its parts. */
  build(lang: Lang): Design;
};

/** In the order the Designs dialog lists them. Each new example registers here. */
export const EXAMPLES: ExampleDef[] = [
  { id: "obstacle-car", board: "arduino-uno-r3", build: obstacleCar },
  { id: "esp32-radar", board: "esp32-devkitc", build: esp32Radar },
  { id: "nano-turntable", board: "arduino-nano", build: nanoTurntable },
  { id: "uno-line-follower", board: "arduino-uno-r3", build: unoLineFollower },
  // Pico 2, Pi 5 and RDK X5 examples register below.
  { id: "pico-tilt-display", board: "pi-pico-2", build: picoTiltDisplay },
  { id: "pi5-lidar", board: "raspberry-pi-5", build: pi5Lidar },
  { id: "rdk-x5-vision", board: "rdk-x5", build: rdkX5Vision },
  { id: "uno-bluetooth-car", board: "arduino-uno-r3", build: unoBluetoothCar },
  { id: "pi5-pan-tilt", board: "raspberry-pi-5", build: pi5PanTilt },
  { id: "pico-weather-station", board: "pi-pico-2", build: picoWeatherStation },
  { id: "esp32-robot-arm", board: "esp32-devkitc", build: esp32RobotArm },
  { id: "esp32-bus-arm", board: "esp32-devkitc", build: esp32BusArm },
  { id: "pi5-humanoid", board: "raspberry-pi-5", build: pi5Humanoid },
  // A servo for every joint of four more of the 3D tab's robots (R172).
  { id: "pi5-robot-dog", board: "raspberry-pi-5", build: pi5RobotDog },
  { id: "pi5-wheeled-dog", board: "raspberry-pi-5", build: pi5WheeledDog },
  { id: "pi5-dual-arm", board: "raspberry-pi-5", build: pi5DualArm },
  { id: "pi5-g2", board: "raspberry-pi-5", build: pi5G2 },
  // Projects on the parts of R175: analog sensors, the DRV8825, the 3S LiPo and the MG90S.
  { id: "uno-plant-monitor", board: "arduino-uno-r3", build: unoPlantMonitor },
  { id: "esp32-camera-slider", board: "esp32-devkitc", build: esp32CameraSlider },
  { id: "pico-sun-tracker", board: "pi-pico-2", build: picoSunTracker },
  // One project on each of the four boards of R176, so every board has an example (R178).
  { id: "mega-gps-rover", board: "arduino-mega-2560-r3", build: megaGpsRover },
  { id: "pi4-motion-camera", board: "raspberry-pi-4", build: pi4MotionCamera },
  { id: "picow-matrix-sign", board: "pi-pico-w", build: picoWMatrixSign },
  { id: "c3-distance-gauge", board: "esp32-c3-devkitm-1", build: c3DistanceGauge },
  { id: "s3-helmet-hud", board: "esp32-s3-devkitc-1", build: s3HelmetHud },
  { id: "pi4-ar-glasses", board: "raspberry-pi-4", build: pi4ArGlasses, s3SmartHelmet },
  { id: "s3-smart-helmet", board: "esp32-s3-devkitc-1", build: s3SmartHelmet },
];

