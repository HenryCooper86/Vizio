/**
 * Device storage for uploaded GLB models. Bytes live in IndexedDB; a
 * synchronous metadata registry mirrors them for canvas art and factories.
 * The database also hosts the reusable-assembly gallery (version 2) so an
 * import can commit model bytes and its gallery recipe in one transaction.
 */
import type { MountPoint } from "./interactions";
import { parseMounts } from "../model/mountSchema";
import { base64UrlToBytes } from "../export/base64url";

export const MODEL_LIMIT_BYTES = 20 * 1024 * 1024;
export const MODEL_LIMIT_COUNT = 60;
/** Embedded raster previews are small data URLs; anything larger is rejected. */
export const MODEL_PREVIEW_LIMIT_CHARS = 700_000;

const DATABASE = "vizio-models";
const MODEL_STORE = "models";
/** Assembly recipes share the models database so imports stay atomic. */
export const ASSEMBLY_STORE = "assemblies";
const DATABASE_VERSION = 2;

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
    m.id.length <= 100 &&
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
    throw Error(
      "This GLB is truncated; its header declares more bytes than the file contains.",
    );
  // The first chunk must be a bounded, well-formed JSON document.
  const jsonLength = header.getUint32(12, true);
  const jsonType = header.getUint32(16, true);
  if (jsonType !== 0x4e4f534a)
    throw Error("This GLB is malformed; its first chunk is not JSON.");
  if (jsonLength < 2 || 20 + jsonLength > bytes.byteLength)
    throw Error(
      "This GLB is truncated; its JSON chunk does not fit inside the file.",
    );
  let document: unknown;
  try {
    document = JSON.parse(
      new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength)),
    );
  } catch {
    throw Error("This GLB is malformed; its JSON chunk is not valid JSON.");
  }
  // Portable uploads carry their resources inline: an external buffer or
  // image reference would make rendering fetch from the network or disk.
  const gltf = document as {
    buffers?: { uri?: unknown }[];
    images?: { uri?: unknown }[];
  };
  for (const group of [gltf.buffers, gltf.images])
    for (const entry of group ?? []) {
      const uri = entry?.uri;
      if (typeof uri === "string" && !uri.startsWith("data:"))
        throw Error(
          "This GLB references external files. Embed its buffers and images, then upload again.",
        );
    }
}

const PREVIEW_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/**
 * Only embedded raster previews may ever reach an href: remote URLs, blob:
 * URLs and SVG documents must not be requested or rendered. Legacy records
 * keep their bytes; reads just stop advertising an unsafe preview.
 */
export function safeModelPreview(preview: unknown): string | undefined {
  if (
    typeof preview !== "string" ||
    preview.length > MODEL_PREVIEW_LIMIT_CHARS ||
    !PREVIEW_PATTERN.test(preview)
  )
    return undefined;
  return preview;
}

/**
 * The one validator for untrusted model records (assembly and concept bundle
 * imports, repository restores): metadata bounds, embedded-raster preview,
 * real GLB bytes, and declared size all checked before anything is written.
 */
export function parseStoredModel(value: unknown): StoredModel {
  const m = value as {
    id?: unknown;
    name?: unknown;
    kind?: unknown;
    createdAt?: unknown;
    sizeBytes?: unknown;
    preview?: unknown;
    mounts?: unknown;
    bytes?: unknown;
  };
  if (
    !m ||
    typeof m !== "object" ||
    typeof m.id !== "string" ||
    !m.id ||
    m.id.length > 100 ||
    typeof m.name !== "string" ||
    !m.name.trim() ||
    m.name.length > 120 ||
    (m.kind !== "component" && m.kind !== "vehicle") ||
    typeof m.createdAt !== "string" ||
    !Number.isFinite(Date.parse(m.createdAt)) ||
    typeof m.sizeBytes !== "number" ||
    !Number.isFinite(m.sizeBytes) ||
    typeof m.bytes !== "string"
  )
    throw Error("This file contains an invalid model record.");
  if (m.preview !== undefined && !safeModelPreview(m.preview))
    throw Error(
      `The uploaded model "${m.name}" has an unsupported preview image. Only embedded PNG, JPEG or WebP previews are allowed.`,
    );
  const bytes = base64UrlToBytes(m.bytes).buffer;
  validateGlb(bytes);
  if (bytes.byteLength !== m.sizeBytes)
    throw Error(
      `The uploaded model "${m.name}" does not match its recorded size.`,
    );
  return {
    id: m.id,
    name: m.name,
    kind: m.kind,
    createdAt: m.createdAt,
    sizeBytes: m.sizeBytes,
    bytes,
    ...(m.preview !== undefined ? { preview: m.preview as string } : {}),
    ...(m.mounts !== undefined ? { mounts: parseMounts(m.mounts) } : {}),
  };
}

/**
 * IndexedDB's structured clone can hand back bytes from another realm (for
 * example Node's `structuredClone` under jsdom), where `instanceof
 * ArrayBuffer` against the local realm is false even though the buffer is
 * real. Detect the internal slot instead of the constructor identity.
 */
function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return (
    value instanceof ArrayBuffer ||
    Object.prototype.toString.call(value) === "[object ArrayBuffer]"
  );
}

/** Byte-for-byte equality that never assumes the buffers share a realm. */
function bytesEqual(left: ArrayBuffer, right: ArrayBuffer): boolean {
  if (left.byteLength !== right.byteLength) return false;
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  for (let index = 0; index < a.length; index++)
    if (a[index] !== b[index]) return false;
  return true;
}

/** Structural equality insensitive to object key order, for mount layouts. */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++)
      if (!deepEqual(a[index], b[index])) return false;
    return true;
  }
  if (
    a !== null &&
    b !== null &&
    typeof a === "object" &&
    typeof b === "object"
  ) {
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const keys = Object.keys(left);
    if (keys.length !== Object.keys(right).length) return false;
    for (const key of keys)
      if (!(key in right) || !deepEqual(left[key], right[key])) return false;
    return true;
  }
  return false;
}

function identicalModel(
  value: unknown,
  record: StoredModel,
): value is StoredModel {
  if (!isMeta(value)) return false;
  const current = value as StoredModel;
  if (
    !isArrayBuffer(current.bytes) ||
    current.name !== record.name ||
    current.kind !== record.kind ||
    current.sizeBytes !== record.sizeBytes ||
    (current.preview ?? null) !== (record.preview ?? null) ||
    !deepEqual(current.mounts ?? null, record.mounts ?? null)
  )
    return false;
  return bytesEqual(current.bytes, record.bytes);
}

/**
 * The shared device opener: version 1 held only the models store; version 2
 * adds the assembly gallery next to it. Existing model bytes survive the
 * upgrade untouched, and both stores are created whenever missing.
 */
export function openDeviceDatabase(factory: IDBFactory | undefined) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!factory) {
      reject(Error("Model storage is unavailable in this browser."));
      return;
    }
    let settled = false;
    const request = factory.open(DATABASE, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MODEL_STORE))
        db.createObjectStore(MODEL_STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(ASSEMBLY_STORE))
        db.createObjectStore(ASSEMBLY_STORE, { keyPath: "id" });
    };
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

type GalleryWrite = {
  cap: number;
  /** Builds the gallery record once every model id is final; the record is
   * committed (or rolled back) inside the same transaction as the models. */
  build: (
    remap: ReadonlyMap<string, string>,
  ) => { id: string } & Record<string, unknown>;
};

/**
 * Compare, remap, count and add every record inside one transaction; a
 * concurrent import can never replace another model, and any failure —
 * invalid capacity, quota, a colliding gallery record — aborts everything
 * so no partial prefix survives. Reused (byte-identical) records write
 * nothing. `remap` maps each source id to the id actually stored.
 */
async function transactionalImport(
  factory: IDBFactory | undefined,
  records: StoredModel[],
  options: { maxModels: number; gallery?: GalleryWrite },
): Promise<{
  metas: CustomModelMeta[];
  remap: Map<string, string>;
  record?: { id: string } & Record<string, unknown>;
}> {
  const db = await openDeviceDatabase(factory);
  try {
    return await new Promise<{
      metas: CustomModelMeta[];
      remap: Map<string, string>;
      record?: { id: string } & Record<string, unknown>;
    }>((resolve, reject) => {
      const tx = db.transaction(
        options.gallery ? [MODEL_STORE, ASSEMBLY_STORE] : [MODEL_STORE],
        "readwrite",
      );
      const models = tx.objectStore(MODEL_STORE);
      const metas: CustomModelMeta[] = [];
      const remap = new Map<string, string>();
      let record: ({ id: string } & Record<string, unknown>) | undefined;
      let error: Error | undefined;
      const metadata = ({ bytes: _bytes, ...meta }: StoredModel) => meta;
      tx.oncomplete = () => resolve({ metas, remap, record });
      tx.onabort = () => reject(error ?? failure(tx.error));
      tx.onerror = () => {};
      const fail = (message: string) => {
        if (!error) {
          error = Error(message);
          tx.abort();
        }
      };
      const finishGallery = () => {
        if (error || !options.gallery) return;
        const count = tx.objectStore(ASSEMBLY_STORE).count();
        count.onsuccess = () => {
          if (error) return;
          if (count.result >= options.gallery!.cap) {
            fail(
              `This device stores at most ${options.gallery!.cap} assemblies. Delete one and try again.`,
            );
            return;
          }
          record = options.gallery!.build(remap);
          tx.objectStore(ASSEMBLY_STORE).add(record);
        };
      };
      const advance = (index: number) => {
        if (error) return;
        if (index >= records.length) {
          finishGallery();
          return;
        }
        const current = records[index];
        const request = models.get(current.id);
        request.onsuccess = () => {
          if (error) return;
          if (request.result !== undefined) {
            if (identicalModel(request.result, current)) {
              remap.set(current.id, request.result.id);
              metas[index] = metadata(request.result);
              advance(index + 1);
            } else {
              // Different content under this id: try a fresh id until free.
              retry(index, { ...current, id: crypto.randomUUID() });
            }
            return;
          }
          const count = models.count();
          count.onsuccess = () => {
            if (error) return;
            if (count.result >= options.maxModels) {
              fail(
                `This device stores at most ${options.maxModels} models. Delete one and upload again.`,
              );
              return;
            }
            models.add(current);
            remap.set(current.id, current.id);
            metas[index] = metadata(current);
            advance(index + 1);
          };
        };
      };
      const retry = (index: number, candidate: StoredModel) => {
        const request = models.get(candidate.id);
        request.onsuccess = () => {
          if (error) return;
          if (request.result !== undefined) {
            retry(index, { ...candidate, id: crypto.randomUUID() });
            return;
          }
          const count = models.count();
          count.onsuccess = () => {
            if (error) return;
            if (count.result >= options.maxModels) {
              fail(
                `This device stores at most ${options.maxModels} models. Delete one and upload again.`,
              );
              return;
            }
            models.add(candidate);
            remap.set(records[index].id, candidate.id);
            metas[index] = metadata(candidate);
            advance(index + 1);
          };
        };
      };
      advance(0);
    });
  } finally {
    db.close();
  }
}

export async function restoreModelsOnDevice(
  factory: IDBFactory | undefined,
  records: StoredModel[],
  maxCount = MODEL_LIMIT_COUNT,
): Promise<CustomModelMeta[]> {
  return (await transactionalImport(factory, records, { maxModels: maxCount }))
    .metas;
}

/** Defensive re-validation of records that already parsed elsewhere:
 * metadata, GLB structure, and declared size must agree before any write. */
export function assertRestorableModel(record: StoredModel): StoredModel {
  validateGlb(record.bytes);
  if (
    !isMeta(record) ||
    record.sizeBytes <= 0 ||
    record.bytes.byteLength !== record.sizeBytes
  )
    throw Error("This bundle contains an invalid model record.");
  return record;
}

/**
 * All-or-nothing assembly import: the bundled model bytes and the gallery
 * recipe commit together in one transaction over both stores, or not at all.
 * The recipe is built from the ids actually stored, so conflicting models
 * never overwrite device content and the recipe points at its own copies.
 */
export async function importAssemblyOnDevice(
  factory: IDBFactory | undefined,
  records: StoredModel[],
  options: {
    maxModels?: number;
    maxAssemblies: number;
    build: GalleryWrite["build"];
  },
): Promise<{
  metas: CustomModelMeta[];
  remap: ReadonlyMap<string, string>;
  record: { id: string } & Record<string, unknown>;
}> {
  const result = await transactionalImport(factory, records, {
    maxModels: options.maxModels ?? MODEL_LIMIT_COUNT,
    gallery: { cap: options.maxAssemblies, build: options.build },
  });
  if (!result.record)
    throw Error("The assembly could not be saved on this device.");
  return {
    metas: result.metas,
    remap: result.remap,
    record: result.record,
  };
}

export function createModelRepository(
  factory: IDBFactory | undefined,
  { maxCount = MODEL_LIMIT_COUNT } = {},
): ModelRepository {
  async function read<T>(
    readResult: (store: IDBObjectStore, set: (value: T) => void) => void,
  ): Promise<T> {
    const db = await openDeviceDatabase(factory);
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(MODEL_STORE, "readonly");
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure(tx.error));
        tx.onerror = () => {};
        try {
          readResult(tx.objectStore(MODEL_STORE), (value) => {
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

  /** Legacy single-record insert; capacity and conflicts are enforced by the
   * same transactional batch the batched restores use. */
  async function insert(record: StoredModel): Promise<CustomModelMeta> {
    return (
      await transactionalImport(factory, [record], { maxModels: maxCount })
    ).metas[0];
  }

  return {
    async list(): Promise<CustomModelMeta[]> {
      const models = await read<CustomModelMeta[]>((store, set) => {
        const rows: CustomModelMeta[] = [];
        set(rows);
        // A cursor drops each large byte buffer before reading the next row;
        // getAll would retain every uploaded GLB just to list its metadata.
        const request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          const model: unknown = cursor.value;
          if (isMeta(model) && model.sizeBytes > 0) {
            const {
              bytes: _bytes,
              preview: rawPreview,
              ...meta
            } = model as StoredModel;
            const preview = safeModelPreview(rawPreview);
            rows.push({ ...meta, ...(preview ? { preview } : {}) });
          }
          cursor.continue();
        };
      });
      return models.sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
      );
    },
    async load(id: string): Promise<StoredModel> {
      const value = await read<unknown>((store, set) => {
        const request = store.get(id);
        request.onsuccess = () => set(request.result);
      });
      if (!isMeta(value) || !(value as StoredModel).bytes)
        throw Error("This model is not available on this device.");
      const record = value as StoredModel;
      const preview = safeModelPreview(record.preview);
      return preview ? record : { ...record, preview: undefined };
    },
    async save(
      input: Omit<StoredModel, "id" | "createdAt" | "sizeBytes">,
    ): Promise<CustomModelMeta> {
      validateGlb(input.bytes);
      // Capacity is enforced by the insert transaction, not a racy preflight list.
      const record: StoredModel = {
        ...input,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        sizeBytes: input.bytes.byteLength,
      };
      return insert(record);
    },
    async remove(id: string) {
      const db = await openDeviceDatabase(factory);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(MODEL_STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(failure(tx.error));
          tx.onerror = () => {};
          tx.objectStore(MODEL_STORE).delete(id);
        });
      } finally {
        db.close();
      }
    },
    /**
     * Restore a batch without overwriting: identical content is reused, any
     * conflict lands under a fresh id. Metas align with the input order, so
     * callers remap references from `records[i].id` to the returned id.
     * All records validate before the first write; any failure aborts all.
     */
    async restoreMany(records: StoredModel[]): Promise<CustomModelMeta[]> {
      const checked = records.map(assertRestorableModel);
      return restoreModelsOnDevice(factory, checked, maxCount);
    },
    /** Restore without overwriting; callers must use the returned id when a conflict is remapped. */
    async restore(record: StoredModel): Promise<CustomModelMeta> {
      return this.restoreMany([record]).then((metas) => metas[0]);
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
      const db = await openDeviceDatabase(factory);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(MODEL_STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(failure(tx.error));
          tx.onerror = () => {};
          tx.objectStore(MODEL_STORE).put(next);
        });
      } finally {
        db.close();
      }
      const { bytes: _bytes, preview, ...meta } = next;
      return {
        ...meta,
        ...(safeModelPreview(preview) ? { preview } : {}),
      };
    },
  };
}
export interface ModelRepository {
  list(): Promise<CustomModelMeta[]>;
  load(id: string): Promise<StoredModel>;
  save(
    input: Omit<StoredModel, "id" | "createdAt" | "sizeBytes">,
  ): Promise<CustomModelMeta>;
  remove(id: string): Promise<void>;
  restoreMany(records: StoredModel[]): Promise<CustomModelMeta[]>;
  restore(record: StoredModel): Promise<CustomModelMeta>;
  updateMounts(
    id: string,
    mounts: MountPoint[],
  ): Promise<CustomModelMeta | null>;
}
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
