import { parseProject } from "../model/schema";
import type { Project } from "../model/types";

const DATABASE = "vizio-revisions";
const STORE = "revisions";
export const REVISION_LIMIT = 30;
export const REVISION_BYTES = 6 * 1024 * 1024;
type StoredRevision = {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  kind: "named" | "recovery";
  data: string;
};
export type NamedRevision = Omit<StoredRevision, "data"> & { project: Project };
function decode(value: unknown): NamedRevision {
  const r = value as StoredRevision;
  if (
    !r ||
    typeof r.id !== "string" ||
    !r.id ||
    typeof r.projectId !== "string" ||
    typeof r.label !== "string" ||
    !r.label.trim() ||
    r.label.length > 120 ||
    typeof r.createdAt !== "string" ||
    !Number.isFinite(Date.parse(r.createdAt)) ||
    !["named", "recovery"].includes(r.kind) ||
    typeof r.data !== "string"
  )
    throw Error("This revision contains invalid data and cannot be read.");
  try {
    const project = parseProject(JSON.parse(r.data));
    if (project.id !== r.projectId) throw Error("Mismatched project");
    return {
      id: r.id,
      projectId: r.projectId,
      label: r.label,
      createdAt: r.createdAt,
      kind: r.kind,
      project,
    };
  } catch {
    throw Error(
      "This revision contains invalid project data and cannot be read.",
    );
  }
}
function bytes(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}
function failure(error: unknown) {
  if (
    error instanceof Error &&
    !["QuotaExceededError", "AbortError", "UnknownError"].includes(error.name)
  )
    return error;
  return Error(
    "Could not save revisions on this device. Browser storage may be full or unavailable; your current project is unchanged.",
  );
}
export function createRevisionRepository(
  factory: IDBFactory | undefined,
  { maxPerProject = REVISION_LIMIT, maxBytes = REVISION_BYTES } = {},
): RevisionRepository {
  function open() {
    return new Promise<IDBDatabase>((resolve, reject) => {
      if (!factory) {
        reject(Error("Revision storage is unavailable in this browser."));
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
            "Revision storage is blocked by another tab. Close older Vizio tabs and try again.",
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
    async list(projectId: string) {
      return read<{ revisions: NamedRevision[]; unreadableCount: number }>(
        (store, set) => {
          const request = store.getAll();
          request.onsuccess = () => {
            const revisions: NamedRevision[] = [];
            let unreadableCount = 0;
            for (const value of request.result) {
              if (value?.projectId !== projectId) continue;
              try {
                revisions.push(decode(value));
              } catch {
                unreadableCount++;
              }
            }
            revisions.sort(
              (a, b) =>
                b.createdAt.localeCompare(a.createdAt) ||
                b.id.localeCompare(a.id),
            );
            set({ revisions, unreadableCount });
          };
        },
      );
    },
    async load(projectId: string, id: string) {
      const value = await read<unknown>((store, set) => {
        const request = store.get(id);
        request.onsuccess = () => set(request.result);
      });
      if (!value)
        throw Error(
          "This revision was not found. It may have expired from the local history.",
        );
      const revision = decode(value);
      if (revision.projectId !== projectId)
        throw Error("This revision belongs to another project.");
      return revision;
    },
    async save(
      project: Project,
      label: string,
      kind: StoredRevision["kind"] = "named",
    ) {
      const valid = parseProject(project);
      const trimmed = label.trim();
      if (!trimmed || trimmed.length > 120)
        throw Error("Name this revision using 1–120 characters.");
      const incoming: StoredRevision = {
        id: crypto.randomUUID(),
        projectId: valid.id,
        label: trimmed,
        createdAt: new Date().toISOString(),
        kind,
        data: JSON.stringify(valid),
      };
      if (bytes(incoming) > maxBytes)
        throw Error(
          "This snapshot is too large for revision storage. Export a JSON backup instead.",
        );
      const db = await open();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(failure(tx.error));
          tx.onerror = () => {};
          const store = tx.objectStore(STORE);
          const request = store.getAll();
          request.onsuccess = () => {
            try {
              const all = request.result as StoredRevision[];
              // Reads, retention, and the new snapshot share one transaction. A failed
              // write rolls back every deletion, including browser quota failures.
              const readable = all
                .filter((r) => {
                  try {
                    decode(r);
                    return true;
                  } catch {
                    return false;
                  }
                })
                .sort(
                  (a, b) =>
                    a.createdAt.localeCompare(b.createdAt) ||
                    a.id.localeCompare(b.id),
                );
              const remove = new Set<string>();
              const own = readable.filter((r) => r.projectId === valid.id);
              for (const r of own.slice(
                0,
                Math.max(0, own.length - maxPerProject + 1),
              ))
                remove.add(r.id);
              let total =
                bytes(incoming) +
                all.reduce(
                  (sum, r) => sum + (remove.has(r.id) ? 0 : bytes(r)),
                  0,
                );
              for (const r of readable) {
                if (total <= maxBytes) break;
                if (!remove.has(r.id)) {
                  remove.add(r.id);
                  total -= bytes(r);
                }
              }
              if (total > maxBytes)
                throw Error(
                  "Revision storage is full of unreadable records. Export a JSON backup before clearing browser storage.",
                );
              // A monotonic timestamp also keeps immediate sequential saves in order.
              const latest = readable.at(-1)?.createdAt;
              if (latest && incoming.createdAt <= latest)
                incoming.createdAt = new Date(
                  Date.parse(latest) + 1,
                ).toISOString();
              for (const id of remove) store.delete(id);
              store.put(incoming);
            } catch (error) {
              tx.abort();
              reject(failure(error));
            }
          };
        });
        return decode(incoming);
      } finally {
        db.close();
      }
    },
  };
}
export interface RevisionRepository {
  list(projectId: string): Promise<{
    revisions: NamedRevision[];
    unreadableCount: number;
  }>;
  load(projectId: string, id: string): Promise<NamedRevision>;
  save(
    project: Project,
    label: string,
    kind?: NamedRevision["kind"],
  ): Promise<NamedRevision>;
}
export function browserRevisionRepository() {
  try {
    return createRevisionRepository(window.indexedDB);
  } catch {
    return createRevisionRepository(undefined);
  }
}
