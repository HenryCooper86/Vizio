import { assessWiring } from "../editor/wiring";
import { z } from "zod";
import type { Connection, Project } from "./types";

const endpointSchema = z
  .strictObject({
    direction: z.enum(["input", "output", "bidirectional"]).optional(),
    voltageMin: z.number().min(0).max(1e6).optional(),
    voltageMax: z.number().min(0).max(1e6).optional(),
    protocols: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    bandwidthMbps: z.number().min(0).max(1e12).optional(),
    source: z.string().max(2000).optional(),
  })
  .refine(
    (e) =>
      e.voltageMin === undefined ||
      e.voltageMax === undefined ||
      e.voltageMin <= e.voltageMax,
    "Minimum voltage must not exceed maximum voltage",
  );
export const interfaceDeclarationSchema = z.strictObject({
  source: endpointSchema,
  target: endpointSchema,
  demandMbps: z.number().min(0).max(1e12).optional(),
});
export type EndpointDeclaration = z.infer<typeof endpointSchema>;
export type InterfaceDeclaration = z.infer<typeof interfaceDeclarationSchema>;
export type InterfaceAssessment = {
  state: "checked" | "failed" | "unassessed" | "not-applicable";
  findings: string[];
  missing: string[];
};
export const INTERFACE_STATES = {
  checked: "Checked",
  failed: "Failed",
  unassessed: "Unassessed",
  "not-applicable": "Not applicable",
} as const;

/** Compares author declarations, not product specifications or physical wiring. */
export function assessInterface(
  project: Project,
  connection: Connection,
): InterfaceAssessment {
  if (connection.kind === "mechanical")
    return { state: "not-applicable", findings: [], missing: [] };
  const findings: string[] = [],
    missing: string[] = [];
  const declaration = connection.declaration;
  const source = declaration?.source ?? {},
    target = declaration?.target ?? {};
  const sourceItem = project.items.find((i) => i.id === connection.source);
  const targetItem = project.items.find((i) => i.id === connection.target);
  if (sourceItem?.kind !== "component" || targetItem?.kind !== "component")
    missing.push("Existing connection endpoints");
  const wiring = assessWiring(
    connection,
    sourceItem?.kind === "component" ? sourceItem : undefined,
    targetItem?.kind === "component" ? targetItem : undefined,
  );
  for (const issue of wiring.issues)
    if (issue.severity === "warning") findings.push(issue.message);
  for (const [name, endpoint] of [
    ["Source", source],
    ["Target", target],
  ] as const) {
    if (!endpoint.direction) missing.push(`${name} direction`);
    if (!endpoint.source?.trim()) missing.push(`${name} evidence source`);
  }
  if (source.direction === "input")
    findings.push("The source is declared input-only.");
  if (target.direction === "output")
    findings.push("The target is declared output-only.");
  const voltageRequired =
    connection.kind === "power" ||
    [
      source.voltageMin,
      source.voltageMax,
      target.voltageMin,
      target.voltageMax,
    ].some((v) => v !== undefined);
  if (voltageRequired) {
    for (const [name, endpoint] of [
      ["Source", source],
      ["Target", target],
    ] as const) {
      if (endpoint.voltageMin === undefined)
        missing.push(`${name} minimum voltage`);
      if (endpoint.voltageMax === undefined)
        missing.push(`${name} maximum voltage`);
    }
    if (
      (source.voltageMin !== undefined &&
        target.voltageMin !== undefined &&
        source.voltageMin < target.voltageMin) ||
      (source.voltageMax !== undefined &&
        target.voltageMax !== undefined &&
        source.voltageMax > target.voltageMax) ||
      (source.voltageMin !== undefined &&
        target.voltageMax !== undefined &&
        source.voltageMin > target.voltageMax) ||
      (source.voltageMax !== undefined &&
        target.voltageMin !== undefined &&
        source.voltageMax < target.voltageMin)
    ) {
      findings.push(
        "The source voltage range is not contained in the target's accepted range.",
      );
    }
  }
  if (connection.kind !== "power") {
    const a = new Set(source.protocols?.map((p) => p.trim().toLowerCase()));
    const b = new Set(target.protocols?.map((p) => p.trim().toLowerCase()));
    if (!a.size) missing.push("Source protocols");
    if (!b.size) missing.push("Target protocols");
    if (a.size && b.size && ![...a].some((p) => b.has(p)))
      findings.push("The endpoints declare no shared protocol.");
    if (connection.technology && a.size && b.size) {
      const medium = connection.technology.trim().toLowerCase();
      if (!a.has(medium) || !b.has(medium))
        findings.push(
          `Both endpoints must declare the selected medium (${connection.technology}).`,
        );
    }
    if (declaration?.demandMbps === undefined)
      missing.push("Required bandwidth");
    for (const [name, endpoint] of [
      ["Source", source],
      ["Target", target],
    ] as const) {
      if (endpoint.bandwidthMbps === undefined)
        missing.push(`${name} bandwidth capacity`);
      else if (
        declaration?.demandMbps !== undefined &&
        declaration.demandMbps > endpoint.bandwidthMbps
      ) {
        findings.push(
          `${name} bandwidth capacity is below the declared demand.`,
        );
      }
    }
  }
  return {
    state: findings.length
      ? "failed"
      : missing.length
        ? "unassessed"
        : "checked",
    findings,
    missing,
  };
}
