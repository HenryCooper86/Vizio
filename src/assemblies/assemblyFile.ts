import { z } from "zod";
import type {
  AssemblyBoundaryPort,
  ComponentItem,
  Connection,
  ItemGroup,
  NoteItem,
} from "../model/types";
import type { AssemblyReview } from "../model/review";
import { emptyReview } from "../model/review";
import { createId } from "../model/id";
import { parseProject } from "../model/schema";
import {
  parseStoredModel,
  type ModelRepository,
  type StoredModel,
} from "../assets/modelStore";
import type { MountPoint } from "../assets/interactions";
import { BUNDLE_LIMIT_BYTES } from "../export/bundle";
import { downloadBlob, safeFilename } from "../export/export";
import { bytesToBase64Url } from "../export/base64url";
import { assemblyName, type AssemblyRecipe } from "./recipe";

/**
 * An assembly export is one portable file: the recipe plus every uploaded
 * model it references, embedded as base64 — the same envelope style as a
 * concept bundle, so imports can restore the models (and their mount
 * layouts) before the recipe's custom mounts are parsed.
 */
export const ASSEMBLY_FILE_LIMIT_BYTES = BUNDLE_LIMIT_BYTES;

export type AssemblyBundleModel = Omit<StoredModel, "bytes"> & {
  bytes: string;
};

export type AssemblyBundle = {
  vizioAssembly: 1;
  name: string;
  createdAt: string;
  updatedAt: string;
  items: (ComponentItem | NoteItem)[];
  connections: Connection[];
  groups: ItemGroup[];
  /** Boundary endpoints; omitted by legacy exports. */
  ports?: AssemblyBoundaryPort[];
  /** Scoped review records; omitted by legacy exports. */
  review?: AssemblyReview;
  models: AssemblyBundleModel[];
};

export type ParsedAssembly = {
  draft: Omit<AssemblyRecipe, "id" | "createdAt" | "updatedAt" | "name"> & {
    name: string;
  };
  models: StoredModel[];
};

export async function buildAssemblyBundle(
  recipe: AssemblyRecipe,
  repository: Pick<ModelRepository, "load">,
): Promise<{ bundle: AssemblyBundle; missing: number }> {
  const models: AssemblyBundleModel[] = [];
  let missing = 0;
  for (const id of recipe.modelIds) {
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
  return {
    bundle: {
      vizioAssembly: 1,
      name: recipe.name,
      createdAt: recipe.createdAt,
      updatedAt: recipe.updatedAt,
      items: recipe.items,
      connections: recipe.connections,
      groups: recipe.groups,
      ...(recipe.ports?.length ? { ports: recipe.ports } : {}),
      ...(recipe.review ? { review: recipe.review } : {}),
      models,
    },
    missing,
  };
}

export async function downloadAssemblyBundle(
  recipe: AssemblyRecipe,
  repository: Pick<ModelRepository, "load">,
) {
  const { bundle, missing } = await buildAssemblyBundle(recipe, repository);
  const text = JSON.stringify(bundle);
  const blob = new Blob([text], { type: "application/json" });
  if (blob.size > ASSEMBLY_FILE_LIMIT_BYTES)
    throw Error(
      "This assembly export is too large. Delete unused uploads and try again.",
    );
  downloadBlob(blob, `${safeFilename(recipe.name)}.assembly.vizio.json`);
  return { included: bundle.models.length, missing };
}

/**
 * Validate the recipe through the canonical project schema by wrapping it in
 * a throwaway envelope. This checks identities, mount bindings, ports, robot
 * poses, and limits exactly as an inserted assembly would be checked: the
 * bundle's boundary ports ride as one assembly instance (members = every
 * item, so every port must be a real catalog endpoint of a member), and the
 * scoped review rides as the envelope's review, so link references, decision
 * tables, and record limits are enforced before import accepts anything.
 */
function parseRecipePayload(
  bundle: AssemblyBundle,
  customMounts: Map<string, MountPoint[] | undefined>,
) {
  const envelope = {
    schemaVersion: 5 as const,
    groups: bundle.groups,
    id: createId(),
    name: "Assembly import",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    vehicle: null,
    items: bundle.items,
    connections: bundle.connections,
    ...(bundle.ports
      ? {
          assemblies: [
            {
              id: createId(),
              name: assemblyName(bundle.name),
              itemIds: bundle.items.map((item) => item.id),
              ports: bundle.ports,
            },
          ],
        }
      : {}),
    ...(bundle.review
      ? { review: { ...emptyReview(), ...bundle.review } }
      : {}),
  };
  try {
    const parsed = parseProject(envelope, customMounts);
    return {
      items: parsed.items,
      connections: parsed.connections,
      groups: parsed.groups,
    };
  } catch (error) {
    if (error instanceof z.ZodError && error.issues.length)
      throw Error(
        `This assembly contains invalid content: ${error.issues[0].message}`,
      );
    throw Error("This assembly contains invalid content.");
  }
}

/** The uploaded models an assembly's custom items reference. */
function referencedModelIds(items: (ComponentItem | NoteItem)[]): Set<string> {
  const ids = new Set<string>();
  for (const item of items)
    if (
      item.kind === "component" &&
      item.asset === "custom" &&
      item.customModelId
    )
      ids.add(item.customModelId);
  return ids;
}

export function parseAssemblyBundle(text: string): ParsedAssembly {
  if (new TextEncoder().encode(text).length > ASSEMBLY_FILE_LIMIT_BYTES)
    throw Error(
      "This assembly file is too large. Choose an assembly export under 48 MB.",
    );
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error("This file is not valid JSON.");
  }
  const bundle = value as AssemblyBundle;
  if (
    !bundle ||
    bundle.vizioAssembly !== 1 ||
    typeof bundle.name !== "string" ||
    !Array.isArray(bundle.items) ||
    !Array.isArray(bundle.connections) ||
    !Array.isArray(bundle.groups) ||
    !Array.isArray(bundle.models) ||
    (bundle.ports !== undefined && !Array.isArray(bundle.ports)) ||
    (bundle.review !== undefined &&
      (typeof bundle.review !== "object" ||
        !Array.isArray(bundle.review.requirements) ||
        !Array.isArray(bundle.review.assumptions)))
  )
    throw Error(
      "This file is not a Vizio assembly. Choose an assembly export.",
    );
  if (!bundle.items.length)
    throw Error("An assembly must contain at least one component or note.");
  // The shared model validator checks metadata, embedded-raster previews,
  // GLB structure and declared sizes before anything can be written.
  const models = bundle.models.map(parseStoredModel);
  const embedded = new Set(models.map((m) => m.id));
  if (embedded.size !== models.length)
    throw Error("This assembly file contains duplicate uploaded models.");
  // Model metadata (including each platform's mount layout) is available
  // before the recipe is parsed, so custom mounts resolve during validation.
  const mounts = new Map(models.map((m) => [m.id, m.mounts]));
  const parsed = parseRecipePayload(bundle, mounts);
  const referenced = referencedModelIds(parsed.items);
  for (const id of referenced)
    if (!embedded.has(id))
      throw Error(
        "This assembly uses an uploaded model that is not included in the file. Re-export it from a device where the model still exists.",
      );
  // Assemblies are self-contained: generated exports embed exactly what the
  // recipe uses, and unused entries would smuggle unreviewed bytes in.
  for (const id of embedded)
    if (!referenced.has(id))
      throw Error(
        "This assembly file contains an uploaded model that nothing in it uses.",
      );
  return {
    draft: {
      name: assemblyName(bundle.name),
      items: parsed.items,
      connections: parsed.connections,
      groups: parsed.groups,
      modelIds: [...embedded],
      ...(bundle.ports?.length ? { ports: bundle.ports } : {}),
      ...(bundle.review ? { review: bundle.review } : {}),
    },
    models,
  };
}
