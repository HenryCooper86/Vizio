// The four robot examples of R172: each has a servo for every joint of its
// robot, in groups of at most six on their own adapter, supply and serial
// port, and opens the 3D tab on that robot.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { armIn, defaultRobotFor, ROBOTS, type RobotId } from "../sim3d/arm";
import { pi5DualArm, pi5G2, pi5RobotDog, pi5WheeledDog } from "./pi5Robots";

const CASES: [string, () => ReturnType<typeof pi5RobotDog>, RobotId, number, number][] = [
  ["robot dog", pi5RobotDog, "deep-lite3", 12, 2],
  ["wheel-legged robot dog", pi5WheeledDog, "deep-m20", 16, 3],
  ["two-armed robot", pi5DualArm, "franka-fr3-duo", 14, 3],
  ["two-armed mobile robot", pi5G2, "agibot-g2", 24, 4],
];

describe("the robot examples (R172)", () => {
  it.each(CASES)("the %s: a servo for every joint, one adapter and supply per group of six, no warnings, and its own robot in the 3D tab", (_name, build, robot, servos, groups) => {
    const d = build();
    const of = (type: string) => d.parts.filter((p) => p.type === type);
    expect(of("sts3215").map((p) => p.settings.id)).toEqual(Array.from({ length: servos }, (_, i) => i + 1));
    expect(of("bus-servo-adapter")).toHaveLength(groups);
    expect(of("power-supply-12v-5a")).toHaveLength(groups);
    expect(runChecks(d)).toEqual([]);
    expect(defaultRobotFor(d)).toBe(robot);
    const arm = armIn(d, ROBOTS[robot]);
    expect(arm.kind === "arm" && [arm.missing, arm.shared]).toEqual([[], []]);
  });

  it("names each servo by its joint, in both languages", () => {
    expect(pi5RobotDog().parts.find((p) => p.type === "sts3215")!.name).toBe("Front left hip roll servo");
    expect(pi5RobotDog("zh").parts.find((p) => p.type === "sts3215")!.name).toBe("左前髋侧摆舵机");
    expect(pi5G2().parts.filter((p) => p.type === "sts3215").at(-1)!.name).toBe("Right gripper servo");
  });
});
