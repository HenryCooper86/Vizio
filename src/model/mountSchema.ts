import { z } from "zod";
import { COMPONENT_IDS } from "../assets/catalog";
import type { MountPoint } from "../assets/interactions";
const point = z.strictObject({
  // Anchors are percentages of the envelope and may lie outside its outline.
  x: z.number().min(-1000000).max(1000000),
  y: z.number().min(-1000000).max(1000000),
});
const angle = z.number().min(-360).max(360);
const coordinate = z.number().min(-10000).max(10000);
const mounts = z
  .array(
    z.strictObject({
      id: z.string().min(1).max(100),
      label: z.string().min(1).max(160),
      accepts: z.array(z.enum(COMPONENT_IDS)).max(COMPONENT_IDS.length),
      anchor: z.strictObject({ top: point, side: point }),
      orientation: z.strictObject({ top: angle, side: angle }),
      pose: z.strictObject({
        x: coordinate,
        y: coordinate,
        z: coordinate,
        rx: angle,
        ry: angle,
        rz: angle,
      }),
    }),
  )
  .max(100)
  .refine((ms) => new Set(ms.map((m) => m.id)).size === ms.length);
export function parseMounts(value: unknown): MountPoint[] {
  const result = mounts.safeParse(value);
  if (!result.success)
    throw Error("This bundle contains invalid platform mount definitions.");
  return result.data;
}
