/**
 * Device storage for uploaded GLB models. Bytes live in IndexedDB; a
 * synchronous in-memory registry mirrors name/kind/preview metadata so
 * canvas artwork and inspectors can read it without awaiting a database
 * round trip. Projects reference uploads by id; deleting an upload leaves
 * those items on a neutral placeholder until the model returns.
 */
import type { MountPoint } from "./interactions";

export const MODEL_LIMIT_BYTES = 20 * 1024 * 1024;
export const MODEL_LIMIT_COUNT = 60;

const DATABASE = "vizio-models";
const STORE = "models";

export type CustomModelKind = "component" | "vehicle";

export type StoredModel = {
  id: string;
  name: string;
  kind: CustomModelKind;
  createdAt: string;
  bytes: ArrayBuffer;
  sizeBytes: number;
  preview?: string;
  /** Per-platform mount points; absent means the shared default layout. */
  mounts?: MountPoint[];
};

export type CustomModelMeta = Omit<StoredModel, "bytes">;

function isMeta(value: unknown): value is CustomModelMeta {
  const m = value as CustomModelMeta;
  return (
    !!m &&
    typeof m.id === "string" &&
    !!m.id &&
    typeof m.name === "string" &&
    !!m.name.trim() &&
    m.name.length <= 120 &&
    (m.kind === "component" || m.kind === "vehicle") &&
    typeof m.createdAt === "string" &&
    Number.isFinite(Date.parse(m.createdAt)) &&
    typeof m.sizeBytes === "number" &&
    Number.isFinite(m.sizeBytes)
  );
}

function failure(error: unknown) {
  if (
    error instanceof Error &&
    !["QuotaExceededError", "AbortError", "UnknownError"].includes(error.name)
  )
    return error;
  return Error(
    "Could not save the model on this device. Browser storage may be full or unavailable.",
  );
}

/** Binary glTF containers start with the four-byte magic "glTF". */
export function validateGlb(bytes: ArrayBuffer, limit = MODEL_LIMIT_BYTES) {
  if (bytes.byteLength < 20)
    throw Error("This file is too small to be a GLB model.");
  if (bytes.byteLength > limit)
    throw Error(
      `Models must stay under ${Math.round(limit / 1024 / 1024)} MB. Simplify the mesh and upload again.`,
    );
  const header = new DataView(bytes);
  if (header.getUint32(0, true) !== 0x46546c67)
    throw Error("Only binary glTF (.glb) models are supported.");
  if (header.getUint32(4, true) !== 2)
    throw Error("Only glTF 2.0 models are supported.");
  const declared = header.getUint32(8, true);
  if (declared > bytes.byteLength)
    throw Error("This GLB is truncated; its header declares more bytes than the file contains.");
}

export function createModelRepository(
  factory: IDBFactory | undefined,
  { maxCount = MODEL_LIMIT_COUNT } = {},
) {
  function open() {
    return new Promise<IDBDatabase>((resolve, reject) => {
      if (!factory) {
        reject(Error("Model storage is unavailable in this browser."));
        return;
      }
      let settled = false;
      const request = factory.open(DATABASE, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(STORE, { keyPath: "id" });
      request.onerror = () => reject(failure(request.error));
      request.onblocked = () => {
        settled = true;
        reject(
          Error(
            "Model storage is blocked by another tab. Close older Vizio tabs and try again.",
          ),
        );
      };
      request.onsuccess = () => {
        if (settled) {
          request.result.close();
          return;
        }
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
    });
  }
  async function read<T>(
    readResult: (store: IDBObjectStore, set: (value: T) => void) => void,
  ): Promise<T> {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure(tx.error));
        tx.onerror = () => {};
        try {
          readResult(tx.objectStore(STORE), (value) => {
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
  return {
    async list(): Promise<CustomModelMeta[]> {
      const models = await read<unknown[]>((store, set) => {
        const request = store.getAll();
        request.onsuccess = () => set(request.result ?? []);
      });
      return models
        .filter((m): m is StoredModel => isMeta(m) && m.sizeBytes > 0)
        .map(({ bytes: _bytes, ...meta }) => meta)
        .sort(
          (a, b) =>
            b.createdAt.localeCompare(a.createdAt) ||
            b.id.localeCompare(a.id),
        );
    },
    async load(id: string): Promise<StoredModel> {
      const value = await read<unknown>((store, set) => {
        const request = store.get(id);
        request.onsuccess = () => set(request.result);
      });
      if (!isMeta(value) || !(value as StoredModel).bytes)
        throw Error("This model is not available on this device.");
      return value as StoredModel;
    },
    async save(
      input: Omit<StoredModel, "id" | "createdAt" | "sizeBytes">,
    ): Promise<CustomModelMeta> {
      validateGlb(input.bytes);
      const existing = await this.list();
      if (existing.length >= maxCount)
        throw Error(
          `This device stores at most ${maxCount} models. Delete one and upload again.`,
        );
      const record: StoredModel = {
        ...input,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        sizeBytes: input.bytes.byteLength,
      };
      const db = await open();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(failure(tx.error));
          tx.onerror = () => {};
          tx.objectStore(STORE).put(record);
        });
      } finally {
        db.close();
      }
      const { bytes: _bytes, ...meta } = record;
      return meta;
    },
    async remove(id: string) {
      const db = await open();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(failure(tx.error));
          tx.onerror = () => {};
          tx.objectStore(STORE).delete(id);
        });
      } finally {
        db.close();
      }
    },
    /** Re-save a bundled model under its original id so project references survive import. */
    async restore(record: StoredModel): Promise<CustomModelMeta> {
      validateGlb(record.bytes);
      if (
        !isMeta({
          id: record.id,
          name: record.name,
          kind: record.kind,
          createdAt: record.createdAt,
          sizeBytes: record.sizeBytes,
          preview: record.preview,
        })
      )
        throw Error("This bundle contains an invalid model record.");
      const stored: StoredModel = {
        ...record,
        sizeBytes: record.bytes.byteLength,
        ...(record.mounts !== undefined ? { mounts: record.mounts } : {}),
      };
      const db = await open();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(failure(tx.error));
          tx.onerror = () => {};
          tx.objectStore(STORE).put(stored);
        });
      } finally {
        db.close();
      }
      const { bytes: _bytes, ...meta } = stored;
      return meta;
    },
    /** Replace a platform's mount layout; bytes and identity stay untouched. */
    async updateMounts(
      id: string,
      mounts: MountPoint[],
    ): Promise<CustomModelMeta | null> {
      const current = await read<StoredModel | undefined>((store, set) => {
        const request = store.get(id);
        request.onsuccess = () => set(request.result);
      });
      if (!current) return null;
      const next: StoredModel = { ...current, mounts };
      const db = await open();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(failure(tx.error));
          tx.onerror = () => {};
          tx.objectStore(STORE).put(next);
        });
      } finally {
        db.close();
      }
      const { bytes: _bytes, ...meta } = next;
      return meta;
    },
  };
}
export type ModelRepository = ReturnType<typeof createModelRepository>;
export function browserModelRepository() {
  try {
    return createModelRepository(window.indexedDB);
  } catch {
    return createModelRepository(undefined);
  }
}

const registry = new Map<string, CustomModelMeta>();

/** Mirror stored metadata for synchronous readers (canvas art, factories). */
export function registerModels(models: CustomModelMeta[]) {
  registry.clear();
  for (const model of models) registry.set(model.id, model);
}
export function registerModel(model: CustomModelMeta) {
  registry.set(model.id, model);
}
export function forgetModel(id: string) {
  registry.delete(id);
}
export function modelMeta(id: string | undefined): CustomModelMeta | null {
  return id ? (registry.get(id) ?? null) : null;
}
export function customModelsOf(kind?: CustomModelKind): CustomModelMeta[] {
  return [...registry.values()]
    .filter((m) => !kind || m.kind === kind)
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
}
