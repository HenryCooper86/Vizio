import {
  ASSEMBLY_STORE,
  assertRestorableModel,
  importAssemblyOnDevice,
  MODEL_LIMIT_COUNT,
  openDeviceDatabase,
  type CustomModelMeta,
  type StoredModel,
} from "../assets/modelStore";
import { createId } from "../model/id";
import type {
  AssemblyBoundaryPort,
  ComponentItem,
  Connection,
  ItemGroup,
  NoteItem,
} from "../model/types";
import type { AssemblyReview } from "../model/review";
import { assemblyName, type AssemblyRecipe } from "./recipe";

/**
 * Device storage for reusable assemblies. Recipes share the models database
 * (the `assemblies` store added at version 2) so an import can commit model
 * bytes and its gallery recipe in one all-or-nothing transaction. There is
 * deliberately no in-memory fallback: a browser without usable storage
 * reports failures instead of silently losing saved work.
 */
export const ASSEMBLY_LIMIT_COUNT = 100;
export const ASSEMBLY_RECORD_LIMIT_BYTES = 2 * 1024 * 1024;

/** The recipe part an import carries; identity and timestamps are assigned here. */
export type AssemblyImportDraft = {
  name: string;
  items: (ComponentItem | NoteItem)[];
  connections: Connection[];
  groups: ItemGroup[];
  ports?: AssemblyBoundaryPort[];
  review?: AssemblyReview;
};

const isPortRecord = (value: unknown): value is AssemblyBoundaryPort => {
  const port = value as AssemblyBoundaryPort;
  return (
    !!port &&
    typeof port.id === "string" &&
    !!port.id &&
    port.id.length <= 100 &&
    typeof port.label === "string" &&
    !!port.label.trim() &&
    port.label.length <= 100 &&
    typeof port.itemId === "string" &&
    !!port.itemId &&
    typeof port.portId === "string" &&
    !!port.portId
  );
};

function isRecipeRecord(value: unknown): value is AssemblyRecipe {
  const r = value as AssemblyRecipe;
  return (
    !!r &&
    typeof r.id === "string" &&
    !!r.id &&
    r.id.length <= 100 &&
    typeof r.name === "string" &&
    !!r.name.trim() &&
    r.name.length <= 80 &&
    typeof r.createdAt === "string" &&
    Number.isFinite(Date.parse(r.createdAt)) &&
    typeof r.updatedAt === "string" &&
    Number.isFinite(Date.parse(r.updatedAt)) &&
    Array.isArray(r.items) &&
    Array.isArray(r.connections) &&
    Array.isArray(r.groups) &&
    Array.isArray(r.modelIds) &&
    r.modelIds.every((id) => typeof id === "string" && !!id) &&
    (r.ports === undefined ||
      (Array.isArray(r.ports) &&
        r.ports.length <= 64 &&
        r.ports.every(isPortRecord))) &&
    (r.review === undefined ||
      (!!r.review &&
        Array.isArray(r.review.requirements) &&
        Array.isArray(r.review.assumptions)))
  );
}

function failure(error: unknown) {
  if (
    error instanceof Error &&
    !["QuotaExceededError", "AbortError", "UnknownError"].includes(error.name)
  )
    return error;
  return Error(
    "Could not save the assembly on this device. Browser storage may be full or unavailable.",
  );
}

export interface AssemblyStore {
  list(): Promise<AssemblyRecipe[]>;
  load(id: string): Promise<AssemblyRecipe>;
  save(record: AssemblyRecipe): Promise<AssemblyRecipe>;
  rename(id: string, name: string): Promise<AssemblyRecipe>;
  remove(id: string): Promise<void>;
  /**
   * Import a parsed assembly with its uploaded models atomically: the model
   * bytes and the gallery recipe commit together in one transaction over
   * both stores, or nothing is written. Conflicting models get fresh ids and
   * the recipe is remapped onto them.
   */
  importRecipe(
    draft: AssemblyImportDraft,
    models: StoredModel[],
  ): Promise<{ recipe: AssemblyRecipe; metas: CustomModelMeta[] }>;
}

export function createAssemblyStore(
  factory: IDBFactory | undefined,
  {
    maxCount = ASSEMBLY_LIMIT_COUNT,
    maxBytes = ASSEMBLY_RECORD_LIMIT_BYTES,
    maxModels = MODEL_LIMIT_COUNT,
  } = {},
): AssemblyStore {
  async function read<T>(
    readResult: (store: IDBObjectStore, set: (value: T) => void) => void,
  ): Promise<T> {
    const db = await openDeviceDatabase(factory);
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(ASSEMBLY_STORE, "readonly");
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure(tx.error));
        tx.onerror = () => {};
        try {
          readResult(tx.objectStore(ASSEMBLY_STORE), (value) => {
            result = value;
          });
        } catch (error) {
          tx.abort();
          reject(failure(error));
        }
      });
    } finally {
      db.close();
    }
  }

  async function write(
    mutate: (store: IDBObjectStore) => IDBRequest,
  ): Promise<void> {
    const db = await openDeviceDatabase(factory);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(ASSEMBLY_STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(failure(tx.error));
        tx.onerror = () => {};
        mutate(tx.objectStore(ASSEMBLY_STORE));
      });
    } finally {
      db.close();
    }
  }

  return {
    async list(): Promise<AssemblyRecipe[]> {
      const records = await read<unknown[]>((store, set) => {
        const request = store.getAll();
        request.onsuccess = () => set(request.result ?? []);
      });
      return records
        .filter(isRecipeRecord)
        .sort(
          (a, b) =>
            b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id),
        );
    },
    async load(id: string): Promise<AssemblyRecipe> {
      const value = await read<unknown>((store, set) => {
        const request = store.get(id);
        request.onsuccess = () => set(request.result);
      });
      if (!isRecipeRecord(value))
        throw Error("This assembly is not available on this device.");
      return value;
    },
    async save(record: AssemblyRecipe): Promise<AssemblyRecipe> {
      if (!isRecipeRecord(record))
        throw Error("This assembly is incomplete and cannot be saved.");
      const encoded = new TextEncoder().encode(JSON.stringify(record));
      if (encoded.length > maxBytes)
        throw Error(
          "This assembly is too large to save on this device. Save a smaller selection.",
        );
      const existing = await this.list();
      if (
        existing.length >= maxCount &&
        !existing.some((r) => r.id === record.id)
      )
        throw Error(
          `This device stores at most ${maxCount} assemblies. Delete one and try again.`,
        );
      await write((store) => store.put(record));
      return record;
    },
    async rename(id: string, name: string): Promise<AssemblyRecipe> {
      const current = await this.load(id);
      const next = { ...current, name: assemblyName(name) };
      await write((store) => store.put(next));
      return next;
    },
    async remove(id: string) {
      await write((store) => store.delete(id));
    },
    async importRecipe(
      draft: AssemblyImportDraft,
      models: StoredModel[],
    ): Promise<{ recipe: AssemblyRecipe; metas: CustomModelMeta[] }> {
      // Validate the prospective recipe and every model record before any
      // write is opened, so a bad second model cannot leak a prefix.
      const checked = models.map(assertRestorableModel);
      const now = new Date().toISOString();
      const base: AssemblyRecipe = {
        id: createId(),
        name: assemblyName(draft.name),
        createdAt: now,
        updatedAt: now,
        items: structuredClone(draft.items),
        connections: structuredClone(draft.connections),
        groups: structuredClone(draft.groups),
        modelIds: checked.map((model) => model.id),
        // Boundary endpoints and scoped review reference item ids, which the
        // model-id remap never touches, so they travel unchanged.
        ...(draft.ports?.length
          ? { ports: structuredClone(draft.ports) }
          : {}),
        ...(draft.review ? { review: structuredClone(draft.review) } : {}),
      };
      if (!isRecipeRecord(base))
        throw Error("This assembly is incomplete and cannot be saved.");
      const encoded = new TextEncoder().encode(JSON.stringify(base));
      if (encoded.length > maxBytes)
        throw Error(
          "This assembly is too large to save on this device. Save a smaller selection.",
        );
      const { metas, record } = await importAssemblyOnDevice(factory, checked, {
        maxModels,
        maxAssemblies: maxCount,
        build: (remap) => ({
          ...base,
          items: base.items.map((item) =>
            item.kind === "component" &&
            item.asset === "custom" &&
            item.customModelId &&
            remap.has(item.customModelId)
              ? { ...item, customModelId: remap.get(item.customModelId) }
              : item,
          ),
          modelIds: base.modelIds.map((id) => remap.get(id) ?? id),
        }),
      });
      return { recipe: record as AssemblyRecipe, metas };
    },
  };
}

export function browserAssemblyStore() {
  try {
    return createAssemblyStore(window.indexedDB);
  } catch {
    return createAssemblyStore(undefined);
  }
}
