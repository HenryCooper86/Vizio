import { COMPONENT_IDS, supportsCoverage } from "../assets/catalog";
import {
  CONNECTION_KINDS,
  MOUNTS,
  PORTS,
  TECHNOLOGIES,
  mountDefinition,
  mountPlacement2d,
  mountPose3d,
  type ConnectionKind,
} from "../assets/interactions";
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
    mount: z
      .strictObject({
        hostId: id,
        mountId: z.string().min(1).max(100),
        adjust2d: z
          .strictObject({
            dx: z.number().min(-2000).max(2000),
            dy: z.number().min(-2000).max(2000),
            rotation: z.number().min(-360).max(360),
          })
          .optional(),
        adjust3d: z
          .strictObject({
            x: z.number().min(-2000).max(2000),
            y: z.number().min(-2000).max(2000),
            z: z.number().min(-2000).max(2000),
            rx: z.number().min(-360).max(360),
            ry: z.number().min(-360).max(360),
            rz: z.number().min(-360).max(360),
          })
          .optional(),
      })
      .optional(),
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
  kind: z.enum(CONNECTION_KINDS as [ConnectionKind, ...ConnectionKind[]]),
  technology: z.string().min(1).max(40).optional(),
  sourcePort: z.string().min(1).max(100).optional(),
  targetPort: z.string().min(1).max(100).optional(),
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
    schemaVersion: z.literal(3),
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
    const componentAssets = new Map(
      p.items
        .filter((i) => i.kind === "component")
        .map((i) => [i.id, i.asset as string]),
    );
    for (const e of p.connections) {
      if (e.technology !== undefined && !TECHNOLOGIES[e.kind].includes(e.technology))
        ctx.addIssue({
          code: "custom",
          message: "Connection mediums must come from the curated list for their kind",
        });
      for (const [itemId, portId, portField] of [
        [e.source, e.sourcePort, "sourcePort"],
        [e.target, e.targetPort, "targetPort"],
      ] as const) {
        if (portId === undefined) continue;
        const port = (PORTS[componentAssets.get(itemId) ?? ""] ?? []).find(
          (p2) => p2.id === portId,
        );
        if (!port || port.kind !== e.kind)
          ctx.addIssue({
            code: "custom",
            message: "Connection ports must exist on their endpoint and match the connection kind",
          });
      }
    }
    const hosts = new Map<string, string>();
    if (p.vehicle && MOUNTS[p.vehicle.asset]) hosts.set(p.vehicle.id, p.vehicle.asset);
    for (const i of p.items)
      if (i.kind === "component" && MOUNTS[i.asset])
        hosts.set(i.id, i.asset as string);
    const claimedMounts = new Set<string>();
    for (const i of p.items) {
      if (i.kind !== "component" || !i.mount) continue;
      const hostAsset = hosts.get(i.mount.hostId);
      const mount = hostAsset
        ? (MOUNTS[hostAsset] ?? []).find((m) => m.id === i.mount!.mountId)
        : null;
      if (!hostAsset || !mount || !mount.accepts.includes(i.asset))
        ctx.addIssue({
          code: "custom",
          message:
            "Mount bindings must resolve to a host with that mount, and the mount must accept the component",
        });
      const claim = `${i.mount.hostId}:${i.mount.mountId}`;
      if (claimedMounts.has(claim))
        ctx.addIssue({
          code: "custom",
          message: "A mount holds one component",
        });
      claimedMounts.add(claim);
    }
  });
/** Version 1 and 2 documents normalize to version 3: legacy connections
 *  become data links with an unspecified medium, and legacy items have no
 *  mount bindings. */
function normalizeLegacy(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const v = value as Record<string, unknown>;
  if (v.schemaVersion !== 1 && v.schemaVersion !== 2) return value;
  return {
    ...v,
    schemaVersion: 3,
    connections: Array.isArray(v.connections)
      ? v.connections.map((c) =>
          c && typeof c === "object" && !("kind" in c)
            ? { ...c, kind: "data" }
            : c,
        )
      : v.connections,
  };
}
/** Recompute the derived 2D placement and 3D pose caches of mounted items so
 *  parsed documents always agree with their bindings. */
function recomputeMountedCaches(p: Project): Project {
  if (!p.items.some((i) => i.kind === "component" && i.mount)) return p;
  const hostById = new Map<string, Project["items"][number] | NonNullable<Project["vehicle"]>>();
  for (const i of p.items) hostById.set(i.id, i);
  if (p.vehicle) hostById.set(p.vehicle.id, p.vehicle);
  return {
    ...p,
    items: p.items.map((item) => {
      if (item.kind !== "component" || !item.mount) return item;
      const host = hostById.get(item.mount.hostId);
      if (!host || host.kind === "note") return item;
      const mount = mountDefinition(host.asset as string, item.mount.mountId);
      if (!mount) return item;
      const placement = mountPlacement2d(
        host,
        item,
        host.kind === "vehicle" ? host.view : "component",
        mount,
        item.mount,
      );
      const pose3d =
        host.pose3d &&
        mountPose3d(
          host.pose3d,
          item.pose3d?.scale ?? 1,
          mount,
          item.mount,
        );
      return {
        ...item,
        x: placement.x,
        y: placement.y,
        rotation: placement.rotation,
        ...(pose3d ? { pose3d } : {}),
      };
    }),
  };
}
export function parseProject(value: unknown): Project {
  const p = schema.parse(normalizeLegacy(value));
  return recomputeMountedCaches(p as Project);
}
