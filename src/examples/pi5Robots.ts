// Four more Pi 5 bus-servo examples (rulings R172), each a servo for every
// joint of a robot the 3D tab draws, wired as the humanoid is: groups of at
// most six servos, each on its own adapter, 12 V 5 A supply and serial port.
// A servo is named by its joint, in the 3D view's own words, in bus-ID order.

import type { Design } from "../design/types";
import { EXAMPLE_TEXT } from "../i18n/examples";
import type { Lang } from "../i18n/lang";
import { SIM3D } from "../i18n/sim3d";
import { ROBOTS, type RobotId } from "../sim3d/arm";
import { jointLabel } from "../sim3d/jointNames";
import type { ExampleId } from "./index";
import { pi5BusGroups } from "./pi5BusGroups";

const BUS: Record<Lang, (n: number) => string> = { en: (n) => `Bus ${n}`, zh: (n) => `总线 ${n} ` };

function forRobot(id: ExampleId, robot: RobotId, piY: number) {
  return (lang: Lang = "en"): Design => {
    const joints = ROBOTS[robot].joints.map((_, i) => jointLabel(robot, i, SIM3D[lang]));
    const groups = Array.from({ length: Math.ceil(joints.length / 6) }, (_, g) => BUS[lang](g + 1));
    return pi5BusGroups(EXAMPLE_TEXT[lang][id].title, lang, joints, groups, piY);
  };
}

/** Twelve servos, two groups: DEEP Robotics' Lite3. */
export const pi5RobotDog = forRobot("pi5-robot-dog", "deep-lite3", 128);
/** Sixteen, three groups (6, 6, 4): the wheel-legged M20, a servo for each leg joint and wheel. */
export const pi5WheeledDog = forRobot("pi5-wheeled-dog", "deep-m20", 512);
/** Fourteen, three groups (6, 6, 2): the Franka FR3 Duo's two arms. */
export const pi5DualArm = forRobot("pi5-dual-arm", "franka-fr3-duo", 512);
/** Twenty-four, four groups: AgiBot's G2, body, head, arms and grippers. */
export const pi5G2 = forRobot("pi5-g2", "agibot-g2", 768);
