import { z } from "zod";
import type { Project } from "./types";
const id = z.string().min(1).max(100);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const base = {
  id,
  x: z.number().min(-100000).max(100000),
  y: z.number().min(-100000).max(100000),
  width: z.number().min(8).max(10000),
  height: z.number().min(8).max(10000),
  rotation: z.number().min(-360).max(360),
  label: z.string().max(160),
  color,
  locked: z.boolean(),
};
const coverage = z.strictObject({
  visible: z.boolean(),
  radius: z.number().min(10).max(5000),
  angle: z.number().min(5).max(360),
});
const vehicle = z.strictObject({
  ...base,
  kind: z.literal("vehicle"),
  asset: z.enum([
    "car",
    "suv",
    "van",
    "truck",
    "motorcycle",
    "airplane",
    "drone",
  ]),
  view: z.enum(["top", "side"]),
});
const component = z
  .strictObject({
    ...base,
    kind: z.literal("component"),
    asset: z.enum([
      "lidar",
      "radar",
      "camera",
      "mirror",
      "ivi",
      "wheel",
      "battery",
      "ecu",
      "motor",
    ]),
    coverage: coverage.optional(),
  })
  .refine(
    (c) => !c.coverage || ["lidar", "radar", "camera"].includes(c.asset),
    "Coverage is only available on sensors",
  );
const note = z.strictObject({
  ...base,
  kind: z.literal("note"),
  text: z.string().max(2000),
});
const edge = z.strictObject({
  id,
  source: id,
  target: id,
  label: z.string().max(160),
  arrow: z.boolean(),
  color,
});
const timestamp = z.string().datetime();
const schema = z
  .strictObject({
    schemaVersion: z.literal(1),
    id,
    name: z.string().min(1).max(120),
    createdAt: timestamp,
    updatedAt: timestamp,
    vehicle: vehicle.nullable(),
    items: z.array(z.union([component, note])).max(500),
    connections: z.array(edge).max(1000),
  })
  .superRefine((p, ctx) => {
    const ids = [
      p.id,
      ...(p.vehicle ? [p.vehicle.id] : []),
      ...p.items.map((i) => i.id),
      ...p.connections.map((e) => e.id),
    ];
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({
        code: "custom",
        message: "Every object must have a unique ID",
      });
    const components = new Set(
      p.items.filter((i) => i.kind === "component").map((i) => i.id),
    );
    for (const e of p.connections)
      if (
        e.source === e.target ||
        !components.has(e.source) ||
        !components.has(e.target)
      )
        ctx.addIssue({
          code: "custom",
          message: "Connections must link two existing components",
        });
  });
export function parseProject(value: unknown): Project {
  return schema.parse(value) as Project;
}
