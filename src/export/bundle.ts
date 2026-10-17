import type { Project } from "../model/types";
import type { ModelRepository, StoredModel } from "../assets/modelStore";
import { parseStoredModel } from "../assets/modelStore";
import { parseImport } from "../storage/repository";
import { downloadBlob, safeFilename } from "./export";
import { bytesToBase64Url } from "./base64url";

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
  const blob = new Blob([text], { type: "application/json" });
  if (blob.size > BUNDLE_LIMIT_BYTES)
    throw Error(
      "This concept bundle is too large to export. Delete unused uploads and try again.",
    );
  downloadBlob(blob, `${safeFilename(project.name)}.vizio.json`);
  return { included: bundle.models.length, missing };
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
  // One shared validator checks metadata, previews, GLB bytes and sizes.
  const models = bundle.models.map(parseStoredModel);
  const ids = new Set(models.map((m) => m.id));
  if (ids.size !== models.length)
    throw Error("This bundle contains duplicate uploaded models.");
  const project = parseImport(
    JSON.stringify(bundle.project),
    new Map(models.map((m) => [m.id, m.mounts])),
  );
  // Generated bundles embed exactly the referenced models; extra entries
  // would smuggle unreviewed bytes onto the device.
  const referenced = new Set(referencedModelIds(project));
  for (const id of ids)
    if (!referenced.has(id))
      throw Error(
        "This bundle contains an uploaded model that the concept does not use.",
      );
  return { project, models };
}
