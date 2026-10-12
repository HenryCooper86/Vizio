import type { Project } from "../model/types";
import type { ModelRepository, StoredModel } from "../assets/modelStore";
import { validateGlb } from "../assets/modelStore";
import { parseImport } from "../storage/repository";
import { downloadBlob, safeFilename } from "./export";
import { bytesToBase64Url, base64UrlToBytes } from "./share";
import { parseMounts } from "../model/mountSchema";

/**
 * A concept bundle is one file that travels between devices: the project
 * JSON plus every uploaded model it references, embedded as base64. Import
 * restores models under their original ids so project references survive.
 */

export const BUNDLE_LIMIT_BYTES = 48 * 1024 * 1024;

export type BundleModel = Omit<StoredModel, "bytes"> & { bytes: string };

export type ConceptBundle = {
  vizioBundle: 1;
  project: Project;
  models: BundleModel[];
};

/** Every customModelId a document references. */
export function referencedModelIds(project: Project): string[] {
  const ids = new Set<string>();
  if (project.vehicle?.asset === "custom" && project.vehicle.customModelId)
    ids.add(project.vehicle.customModelId);
  for (const item of project.items)
    if (
      item.kind === "component" &&
      item.asset === "custom" &&
      item.customModelId
    )
      ids.add(item.customModelId);
  return [...ids];
}

export async function buildConceptBundle(
  project: Project,
  repository: Pick<ModelRepository, "load">,
): Promise<{ bundle: ConceptBundle; missing: number }> {
  const models: BundleModel[] = [];
  let missing = 0;
  for (const id of referencedModelIds(project)) {
    try {
      const model = await repository.load(id);
      models.push({
        ...model,
        bytes: bytesToBase64Url(new Uint8Array(model.bytes)),
      });
    } catch {
      missing++;
    }
  }
  return { bundle: { vizioBundle: 1, project, models }, missing };
}

export async function downloadConceptBundle(
  project: Project,
  repository: Pick<ModelRepository, "load">,
) {
  const { bundle, missing } = await buildConceptBundle(project, repository);
  const text = JSON.stringify(bundle);
  if (text.length > BUNDLE_LIMIT_BYTES)
    throw Error(
      "This concept bundle is too large to export. Delete unused uploads and try again.",
    );
  downloadBlob(
    new Blob([text], { type: "application/json" }),
    `${safeFilename(project.name)}.vizio.json`,
  );
  return { included: bundle.models.length, missing };
}

function bundleModel(value: unknown): StoredModel {
  const m = value as BundleModel;
  if (
    !m ||
    typeof m.id !== "string" ||
    !m.id ||
    typeof m.name !== "string" ||
    !m.name.trim() ||
    (m.kind !== "component" && m.kind !== "vehicle") ||
    typeof m.createdAt !== "string" ||
    !Number.isFinite(Date.parse(m.createdAt)) ||
    typeof m.sizeBytes !== "number" ||
    typeof m.bytes !== "string"
  )
    throw Error("This bundle contains an invalid model record.");
  const bytes = base64UrlToBytes(m.bytes).buffer;
  validateGlb(bytes);
  if (bytes.byteLength !== m.sizeBytes)
    throw Error(
      `The uploaded model "${m.name}" does not match its recorded size.`,
    );
  const record: StoredModel = {
    id: m.id,
    name: m.name,
    kind: m.kind,
    createdAt: m.createdAt,
    sizeBytes: m.sizeBytes,
    bytes,
    ...(typeof m.preview === "string" ? { preview: m.preview } : {}),
    ...(m.mounts !== undefined ? { mounts: parseMounts(m.mounts) } : {}),
  };
  return record;
}

export function parseConceptBundle(text: string): {
  project: Project;
  models: StoredModel[];
} {
  if (new TextEncoder().encode(text).length > BUNDLE_LIMIT_BYTES)
    throw Error(
      "This concept bundle is too large. Choose a Vizio bundle under 48 MB.",
    );
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error("This file is not valid JSON.");
  }
  const bundle = value as ConceptBundle;
  if (
    !bundle ||
    bundle.vizioBundle !== 1 ||
    typeof bundle.project !== "object" ||
    !Array.isArray(bundle.models)
  )
    throw Error(
      "This file is not a Vizio concept bundle. Choose a .vizio.json export.",
    );
  const models = bundle.models.map(bundleModel);
  const ids = new Set(models.map((m) => m.id));
  if (ids.size !== models.length)
    throw Error("This bundle contains duplicate uploaded models.");
  const project = parseImport(
    JSON.stringify(bundle.project),
    new Map(models.map((m) => [m.id, m.mounts])),
  );
  return { project, models };
}
