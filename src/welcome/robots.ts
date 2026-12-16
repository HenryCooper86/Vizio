// The robots in the overview's line-up: each a recording of the 3D tab
// (tools/record-clips.mjs) and the example whose servos move it.

import type { ExampleId } from "../examples";
import armPoster from "./clips/robot-arm.jpg";
import armClip from "./clips/robot-arm.mp4";
import dogPoster from "./clips/robot-dog.jpg";
import dogClip from "./clips/robot-dog.mp4";
import g2Poster from "./clips/robot-g2.jpg";
import g2Clip from "./clips/robot-g2.mp4";
import humanoidPoster from "./clips/robot-humanoid.jpg";
import humanoidClip from "./clips/robot-humanoid.mp4";
import wheelsPoster from "./clips/robot-wheels.jpg";
import wheelsClip from "./clips/robot-wheels.mp4";

export type RobotId = "arm" | "dog" | "humanoid" | "g2" | "wheels";

export const ROBOTS: { id: RobotId; example: ExampleId; src: string; poster: string }[] = [
  { id: "arm", example: "esp32-bus-arm", src: armClip, poster: armPoster },
  { id: "dog", example: "pi5-robot-dog", src: dogClip, poster: dogPoster },
  { id: "humanoid", example: "pi5-humanoid", src: humanoidClip, poster: humanoidPoster },
  { id: "g2", example: "pi5-g2", src: g2Clip, poster: g2Poster },
  { id: "wheels", example: "pi5-wheeled-dog", src: wheelsClip, poster: wheelsPoster },
];

export const ROBOT_SERVO = "sts3215";
