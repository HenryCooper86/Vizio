import { z } from "zod";
import type { Pose3D } from "./types";
import type { RobotArticulation } from "../robotics/types";

export type HardwareProfile = {
  powerW?: number;
  batteryWh?: number;
  usableBatteryPercent?: number;
  dataRateMbps?: number;
  linkCapacityMbps?: number;
  storageGB?: number;
  source?: string;
};
export type PhysicalProfile = {
  body: "fixed" | "dynamic";
  /** Total rigid-body mass, including components mounted to this body. */
  massKg?: number;
  friction?: number;
  restitution?: number;
  source?: string;
};
export type SimulationFrame = {
  poses: Record<string, Pose3D>;
  joints: Record<string, RobotArticulation>;
};
export type MotionKeyframe = SimulationFrame & { id: string; time: number };
export type MotionScenario = {
  id: string;
  name: string;
  duration: number;
  keyframes: MotionKeyframe[];
};

export const hardwareProfileSchema = z.strictObject({
  powerW: z.number().min(0).max(1e9).optional(),
  batteryWh: z.number().min(0).max(1e9).optional(),
  usableBatteryPercent: z.number().min(0).max(100).optional(),
  dataRateMbps: z.number().min(0).max(1e9).optional(),
  linkCapacityMbps: z.number().min(0).max(1e9).optional(),
  storageGB: z.number().min(0).max(1e9).optional(),
  source: z.string().max(1000).optional(),
});
export const physicalProfileSchema = z.strictObject({
  body: z.enum(["fixed", "dynamic"]),
  massKg: z.number().positive().max(1e9).optional(),
  friction: z.number().min(0).max(2).optional(),
  restitution: z.number().min(0).max(1).optional(),
  source: z.string().max(1000).optional(),
});
const identity = z.string().min(1).max(100);
/** Dynamic item IDs are data, including names inherited by ordinary JS objects. */
function idRecord<T extends z.ZodType>(valueSchema: T) {
  const entries = z.array(z.tuple([identity, valueSchema]));
  return z.unknown().transform((value, ctx): Record<string, z.output<T>> => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Expected an item-ID dictionary",
      });
      return z.NEVER;
    }
    const result = entries.safeParse(Object.entries(value));
    if (!result.success) {
      ctx.addIssue({
        code: "custom",
        message: result.error.issues[0]?.message ?? "Invalid dictionary value",
      });
      return z.NEVER;
    }
    return Object.fromEntries(result.data) as Record<string, z.output<T>>;
  });
}
const pose = z.strictObject({
  x: z.number().min(-10000).max(10000),
  y: z.number().min(-10000).max(10000),
  z: z.number().min(-10000).max(10000),
  rx: z.number().min(-360).max(360),
  ry: z.number().min(-360).max(360),
  rz: z.number().min(-360).max(360),
  scale: z.number().min(0.05).max(20),
});
export const motionScenarioSchema = z.strictObject({
  id: identity,
  name: z.string().trim().min(1).max(80),
  duration: z.number().min(0.1).max(120),
  keyframes: z
    .array(
      z.strictObject({
        id: identity,
        time: z.number().min(0).max(120),
        poses: idRecord(pose),
        joints: idRecord(
          z.strictObject({
            version: z.literal(1),
            values: idRecord(z.number()),
          }),
        ),
      }),
    )
    .max(240),
});
