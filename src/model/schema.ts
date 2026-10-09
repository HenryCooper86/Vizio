import { COMPONENT_IDS, supportsCoverage } from "../assets/catalog";
import { z } from "zod";
import type { Project } from "./types";
const id = z.string().min(1).max(100);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const spatial = z.strictObject({
  x: z.number().min(-10000).max(10000),
  y: z.number().min(-10000).max(10000),
  z: z.number().min(-10000).max(10000),
  rx: z.number().min(-360).max(360),
  ry: z.number().min(-360).max(360),
  rz: z.number().min(-360).max(360),
  scale: z.number().min(0.05).max(20),
});
const base = {
  pose3d: spatial.optional(),
  groupId: id.optional(),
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
    asset: z.enum(COMPONENT_IDS),
    coverage: coverage.optional(),
  })
  .refine(
    (c) => !c.coverage || supportsCoverage(c.asset),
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
const coordinate = z.number().min(-10000000).max(10000000);
const vector = z.tuple([coordinate, coordinate, coordinate]);
const presentationScene = z.strictObject({
  id,
  name: z.string().trim().min(1).max(80),
  caption: z.string().max(500),
  duration: z.number().min(1).max(30),
  camera: z
    .strictObject({ position: vector, target: vector })
    .refine(
      ({ position, target }) =>
        Math.hypot(...position.map((value, i) => value - target[i])) > 0.000001,
      "The camera must be separated from its target",
    ),
  explosion: z.strictObject({
    amount: z.number().min(0).max(1),
    mode: z.enum(["materials", "assembly"]),
  }),
  grid: z.boolean(),
  orbit: z.boolean(),
});
const timestamp = z.string().datetime();
const schema = z
  .strictObject({
    schemaVersion: z.union([z.literal(1), z.literal(2)]),
    presentation: z
      .strictObject({ scenes: z.array(presentationScene).max(30) })
      .optional(),
    visualStyle: z.enum(["realistic", "cad", "stylized"]).optional(),
    groups: z
      .array(z.strictObject({ id, name: z.string().min(1).max(80) }))
      .max(250)
      .default([]),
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
      ...p.groups.map((g) => g.id),
      ...(p.presentation?.scenes.map((s) => s.id) ?? []),
    ];
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({
        code: "custom",
        message: "Every object must have a unique ID",
      });
    const groups = new Set(p.groups.map((g) => g.id));
    if (
      p.vehicle?.groupId ||
      p.items.some((i) => i.groupId && !groups.has(i.groupId))
    )
      ctx.addIssue({
        code: "custom",
        message: "Group memberships must resolve to an existing group",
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
  const p = schema.parse(value);
  return { ...p, schemaVersion: 2 } as Project;
}
