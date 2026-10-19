import { interfaceDeclarationSchema } from "./interfaces";
import {
  assetMaterialsSchema,
  isRobotMaterialPart,
  partMaterialsSchema,
} from "./materials";
import { readArticulation } from "../robotics/state";
import { COMPONENT_IDS, supportsCoverage } from "../assets/catalog";
import {
  CONNECTION_KINDS,
  MOUNTS,
  PORTS,
  TECHNOLOGIES,
  hostMounts,
  recomputeBindings,
  type ConnectionKind,
  type CustomMounts,
} from "../assets/interactions";
import { z } from "zod";
import type { Project, ComponentItem, VehicleItem } from "./types";
import { conceptReviewSchema } from "./review";
import { behaviorSchema, behaviorObjectIds } from "../behavior/model";
import {
  hardwareProfileSchema,
  physicalProfileSchema,
  motionScenarioSchema,
} from "./prototyping";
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
    "bicycle",
    "escooter",
    "tricycle",
    "airplane",
    "drone",
    "custom",
  ]),
  view: z.enum(["top", "side"]),
  customModelId: id.optional(),
  materials: assetMaterialsSchema.optional(),
  physical: physicalProfileSchema.optional(),
});
const component = z
  .strictObject({
    ...base,
    kind: z.literal("component"),
    articulation: z.unknown().optional(),
    asset: z.enum(COMPONENT_IDS),
    coverage: coverage.optional(),
    customModelId: id.optional(),
    materials: assetMaterialsSchema.optional(),
    partMaterials: partMaterialsSchema.optional(),
    hardware: hardwareProfileSchema.optional(),
    physical: physicalProfileSchema.optional(),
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
  .superRefine((c, ctx) => {
    try {
      readArticulation(c.asset, c.articulation);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        path: ["articulation"],
        message: error instanceof Error ? error.message : "Invalid robot pose",
      });
    }
    for (const partId of Object.keys(c.partMaterials ?? {})) {
      if (!isRobotMaterialPart(c.asset, partId))
        ctx.addIssue({
          code: "custom",
          path: ["partMaterials", partId],
          message:
            "Per-part materials must target a part of this component's robot rig",
        });
    }
  })
  .transform(({ articulation, ...c }) => {
    const normalized = readArticulation(c.asset, articulation);
    return { ...c, ...(normalized ? { articulation: normalized } : {}) };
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
  declaration: interfaceDeclarationSchema.optional(),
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
const schema = (customMounts?: CustomMounts) =>
  z
    .strictObject({
      schemaVersion: z.literal(5),
      behavior: behaviorSchema.optional(),
      motion: z
        .strictObject({ scenarios: z.array(motionScenarioSchema).max(20) })
        .optional(),
      budget: z
        .strictObject({ durationHours: z.number().min(0).max(876000) })
        .optional(),
      review: conceptReviewSchema.optional(),
      assemblies: z.array(z.strictObject({
        id,
        name: z.string().min(1).max(80),
        itemIds: z.array(id).min(1).max(500).refine(
          (members) => new Set(members).size === members.length,
          "Assembly members must be unique",
        ),
        ports: z.array(z.strictObject({
          id,
          label: z.string().min(1).max(100),
          itemId: id,
          portId: id,
        })).max(64),
      })).max(50).optional(),
      presentation: z
        .strictObject({ scenes: z.array(presentationScene).max(30) })
        .optional(),
      advisories: z
        .strictObject({
          disabledPacks: z
            .array(z.enum(["power", "wiring", "assembly"]))
            .max(3)
            .optional(),
          mipiMaxLength: z.number().min(0.2).max(20).optional(),
        })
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
      const custom = (
        item: { asset: string; customModelId?: string },
        kind: string,
      ) => {
        if (item.asset === "custom" && !item.customModelId)
          ctx.addIssue({
            code: "custom",
            message: "Custom-model items must reference an uploaded model",
          });
        if (item.customModelId && item.asset !== "custom")
          ctx.addIssue({
            code: "custom",
            message: `A ${kind} can only reference an uploaded model when its asset is custom`,
          });
      };
      if (p.vehicle) custom(p.vehicle, "vehicle");
      for (const i of p.items)
        if (i.kind === "component") custom(i, "component");
      const ids = [
        p.id,
        ...(p.vehicle ? [p.vehicle.id] : []),
        ...p.items.map((i) => i.id),
        ...p.connections.map((e) => e.id),
        ...p.groups.map((g) => g.id),
        ...(p.presentation?.scenes.map((s) => s.id) ?? []),
        ...(p.motion?.scenarios.flatMap((s) => [
          s.id,
          ...s.keyframes.map((f) => f.id),
        ]) ?? []),
        ...(p.review?.requirements.map((r) => r.id) ?? []),
        ...(p.review?.assumptions.map((a) => a.id) ?? []),
        ...(p.review?.comments?.map((c) => c.id) ?? []),
        ...(p.review?.functions?.map((fn) => fn.id) ?? []),
        ...(p.review?.decisions?.flatMap((decision) => [
          decision.id,
          ...decision.criteria.map((criterion) => criterion.id),
          ...decision.alternatives.map((alternative) => alternative.id),
        ]) ?? []),
        ...(p.assemblies?.flatMap((assembly) => [
          assembly.id, ...assembly.ports.map((port) => port.id),
        ]) ?? []),
        ...(p.behavior?.models.flatMap(behaviorObjectIds) ?? []),
      ];
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({
          code: "custom",
          message: "Every object must have a unique ID",
        });
      const spatialItems = new Map<string, ComponentItem | VehicleItem>([
        ...(p.vehicle ? [[p.vehicle.id, p.vehicle] as const] : []),
        ...p.items
          .filter((i) => i.kind === "component")
          .map((i) => [i.id, i] as const),
      ]);
      for (const scenario of p.motion?.scenarios ?? []) {
        const times = new Set<number>();
        for (const frame of scenario.keyframes) {
          if (times.has(frame.time) || frame.time > scenario.duration)
            ctx.addIssue({
              code: "custom",
              message:
                "Motion keyframe times must be unique and within the scenario duration",
            });
          times.add(frame.time);
          for (const itemId of Object.keys(frame.poses)) {
            const item = spatialItems.get(itemId);
            if (!item || (item.kind === "component" && item.mount))
              ctx.addIssue({
                code: "custom",
                message:
                  "Motion poses must reference free spatial roots; mounted parts follow their host",
              });
          }
          for (const [itemId, articulation] of Object.entries(frame.joints)) {
            const item = spatialItems.get(itemId);
            try {
              if (!item || item.kind !== "component")
                throw Error("Motion joints must reference an existing robot");
              readArticulation(item.asset, articulation);
            } catch (error) {
              ctx.addIssue({
                code: "custom",
                message:
                  error instanceof Error
                    ? error.message
                    : "Invalid motion joints",
              });
            }
          }
        }
      }
      const behaviorRequirements = new Set(
        p.review?.requirements.map((r) => r.id) ?? [],
      );
      for (const model of p.behavior?.models ?? [])
        for (const scenario of model.scenarios)
          if (
            scenario.assertions.some(
              (assertion) =>
                assertion.requirementId &&
                !behaviorRequirements.has(assertion.requirementId),
            )
          )
            ctx.addIssue({
              code: "custom",
              message: "Behavior assertions must link to existing requirements",
            });
      if (p.review) {
        const itemIds = new Set([
          ...(p.vehicle ? [p.vehicle.id] : []),
          ...p.items.map((i) => i.id),
        ]);
        const connectionIds = new Set(p.connections.map((c) => c.id));
        const requirementIds = new Set(p.review.requirements.map((r) => r.id));
        for (const r of [
          ...p.review.requirements, ...p.review.assumptions,
          ...(p.review.functions ?? []), ...(p.review.decisions ?? []),
        ]) {
          if (
            r.itemIds.some((id) => !itemIds.has(id)) ||
            r.connectionIds.some((id) => !connectionIds.has(id))
          )
            ctx.addIssue({
              code: "custom",
              message:
                "Review links must resolve to existing items and connections",
            });
        }
        if (
          [
            ...p.review.assumptions,
            ...(p.review.functions ?? []),
            ...(p.review.decisions ?? []),
          ].some((record) =>
            record.requirementIds.some((id) => !requirementIds.has(id)),
          )
        )
          ctx.addIssue({
            code: "custom",
            message: "Review allocations must resolve to existing requirements",
          });
        if (p.review.functions?.some((fn) => fn.itemIds.some((id) => !spatialItems.has(id))))
          ctx.addIssue({ code: "custom", message: "Functions must allocate hardware, not notes" });
      }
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
      for (const assembly of p.assemblies ?? []) {
        const members = new Set(assembly.itemIds);
        if (assembly.itemIds.some((id) => !p.items.some((item) => item.id === id)))
          ctx.addIssue({ code: "custom", message: "Assembly members must reference existing components or notes" });
        const endpoints = new Set<string>();
        for (const port of assembly.ports) {
          const key = JSON.stringify([port.itemId, port.portId]);
          const asset = componentAssets.get(port.itemId);
          if (!members.has(port.itemId) || !asset ||
            !(PORTS[asset] ?? []).some((candidate) => candidate.id === port.portId))
            ctx.addIssue({ code: "custom", message: "Assembly interfaces must reference actual member component ports" });
          if (endpoints.has(key))
            ctx.addIssue({ code: "custom", message: "An assembly exposes each endpoint at most once" });
          endpoints.add(key);
        }
      }
      for (const e of p.connections) {
        if (
          e.technology !== undefined &&
          !TECHNOLOGIES[e.kind].includes(e.technology)
        )
          ctx.addIssue({
            code: "custom",
            message:
              "Connection mediums must come from the curated list for their kind",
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
              message:
                "Connection ports must exist on their endpoint and match the connection kind",
            });
        }
      }
      const hosts = new Map<
        string,
        { asset: string; customModelId?: string }
      >();
      if (p.vehicle && MOUNTS[p.vehicle.asset])
        hosts.set(p.vehicle.id, {
          asset: p.vehicle.asset,
          ...(p.vehicle.customModelId
            ? { customModelId: p.vehicle.customModelId }
            : {}),
        });
      for (const i of p.items)
        if (i.kind === "component" && MOUNTS[i.asset])
          hosts.set(i.id, {
            asset: i.asset,
            ...(i.customModelId ? { customModelId: i.customModelId } : {}),
          });
      const claimedMounts = new Set<string>();
      for (const i of p.items) {
        if (i.kind !== "component" || !i.mount) continue;
        const hostInfo = hosts.get(i.mount.hostId);
        const mount = hostInfo
          ? hostMounts(hostInfo, customMounts).find(
              (m) => m.id === i.mount!.mountId,
            )
          : null;
        if (!hostInfo || !mount || !mount.accepts.includes(i.asset))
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
/** Versions 1–4 normalize to version 5. Legacy links become data links
 * with an unspecified medium; missing simulation and profile data stays unknown. */
function normalizeLegacy(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const v = value as Record<string, unknown>;
  if (typeof v.schemaVersion === "number" && v.schemaVersion > 5)
    throw Error(
      "This project uses a newer Vizio format. Update Vizio to open it.",
    );
  if (v.schemaVersion === 3 || v.schemaVersion === 4)
    return { ...v, schemaVersion: 5 };
  if (v.schemaVersion !== 1 && v.schemaVersion !== 2) return value;
  return {
    ...v,
    schemaVersion: 5,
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
function recomputeMountedCaches(
  p: Project,
  customMounts?: CustomMounts,
): Project {
  return recomputeBindings(p, customMounts);
}
export function parseProject(
  value: unknown,
  customMounts?: CustomMounts,
): Project {
  let p = schema(customMounts).parse(normalizeLegacy(value)) as Project;
  if (p.motion) {
    const components = new Map(
      p.items.filter((i) => i.kind === "component").map((i) => [i.id, i]),
    );
    p = {
      ...p,
      motion: {
        scenarios: p.motion.scenarios.map((scenario) => ({
          ...scenario,
          keyframes: [...scenario.keyframes]
            .sort((a, b) => a.time - b.time)
            .map((frame) => ({
              ...frame,
              joints: Object.fromEntries(
                Object.entries(frame.joints).map(([itemId, state]) => [
                  itemId,
                  readArticulation(components.get(itemId)!.asset, state) ?? {
                    version: 1 as const,
                    values: {},
                  },
                ]),
              ),
            })),
        })),
      },
    };
  }
  return recomputeMountedCaches(p, customMounts);
}
