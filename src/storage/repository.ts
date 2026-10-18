import { cloneImportedProject, createStarterProject } from "../model/projects";
import { parseProject } from "../model/schema";
import type { Project } from "../model/types";
import type { CustomMounts } from "../assets/interactions";
import { openDatabase, runTransaction } from "./idb";

/** A second save lost the race: the record on disk is not the revision this
 * writer last saw. The caller keeps its local document and can back it up. */
export class SaveConflict extends Error {}

/** The record on disk is unreadable and its raw original could not be
 * preserved, so the write that would have replaced it was cancelled with
 * the original left exactly as it was. */
export class PreservationFailed extends Error {}

/** The previous localStorage era, still read for one-time migration and for
 * the "last opened project" pointer. It is never written with project data. */
export type StorageLike = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem" | "key" | "length"
>;

export const PROJECT_DATABASE = "vizio-projects";
const PROJECTS = "projects";
const BACKUPS = "backups";
const LEGACY_PREFIX = "vizio.project.";
const LEGACY_BACKUP_PREFIX = "vizio.backup.";
const LAST_KEY = "vizio.last";
/** Durable copies of unreadable records, kept in the `backups` store so a
 * repaired or replaced original stays exportable. The same prefix marks
 * them apart from the permanent localStorage-era migration markers. */
const RECOVERY_PREFIX = "vizio.recovery.";
const encoder = new TextEncoder();
/** Documents in the `projects` store. `data` doubles as the revision token:
 * the stored bytes are compared inside the same transaction that writes the
 * document's successor. */
type ProjectRecord = { id: string; updatedAt: string; data: string };

export type UnreadableRecord = {
  id: string;
  /** The record's own timestamp when it could still be read, else null. */
  savedAt: string | null;
  bytes: number;
  /** A verified durable copy already exists in the backups store. */
  preserved: boolean;
};

export type ProjectListing = {
  projects: Project[];
  /** Records that cannot be parsed are reported by id and otherwise left
   * untouched until the user explicitly exports or deletes them. */
  unreadable: UnreadableRecord[];
  /** Ids whose unreadable original was preserved (then repaired or
   * replaced) and can still be exported. */
  preservedOriginals: string[];
};
export type LoadedProject = { project: Project; revision: string };
export type InitialProject = { project: Project; revision: string | null };
export type OriginalBytes = { data: string; savedAt: string | null };

export interface ProjectRepository {
  /** Every stored project, newest first. Records that cannot be parsed are
   * reported by key and otherwise left untouched. */
  list(): Promise<ProjectListing>;
  /** `null` means the id was never saved here; corrupt records throw. */
  load(id: string): Promise<LoadedProject | null>;
  /** Compare the stored revision and write the new document in one atomic
   * transaction. Returns the stored document, which becomes the next
   * expected revision. An unreadable record is only replaced after its raw
   * original is preserved in the same transaction; when that preservation
   * fails, nothing is written and `PreservationFailed` is thrown. */
  save(project: Project, expectedRevision?: string | null): Promise<string>;
  /** Same atomic compare-and-delete, with the same preservation gate;
   * without an expectation the record is removed unconditionally. */
  remove(id: string, expectedRevision?: string | null): Promise<void>;
  /** Raw bytes of an unreadable record, or of its preserved original once
   * the record has been repaired or replaced. Null when nothing is kept. */
  exportOriginal(id: string): Promise<OriginalBytes | null>;
  /** Write the unreadable record's original into the backups store, then
   * read it back and compare: true only for a verified durable copy. */
  retryPreservation(id: string): Promise<boolean>;
  /** Delete an unreadable record the user explicitly gave up on, together
   * with its preserved original. A record that became readable again is
   * left in place and the call rejects. */
  discardUnreadable(id: string): Promise<void>;
  /** Raw data behind a preserved migration-era backup key. */
  readBackup(key: string): Promise<string | null>;
  /** Keys of the preserved raw records from the localStorage era. */
  backupKeys(): Promise<string[]>;
  last(): string | null;
  remember(id: string): void;
}

/** A record is readable only when its bytes parse as the very project the
 * key promises; anything else is corruption to preserve, not repair. */
function readableProject(record: ProjectRecord): boolean {
  try {
    return parseProject(JSON.parse(record.data)).id === record.id;
  } catch {
    return false;
  }
}

export function createProjectRepository(
  factory: IDBFactory | undefined,
  legacy?: StorageLike | null,
): ProjectRepository {
  let migrated: Promise<void> | null = null;

  const open = () =>
    openDatabase(factory, PROJECT_DATABASE, 1, (db) => {
      db.createObjectStore(PROJECTS, { keyPath: "id" });
      db.createObjectStore(BACKUPS, { keyPath: "key" });
    });

  /** Import each raw localStorage project record exactly once, forever. The
   * backup entry is the persistent per-key marker: once a raw record has been
   * seen, it is never imported again — deleting the migrated project cannot
   * be undone by a reload, because the retained localStorage original stays
   * retired. A record already present in IndexedDB still wins over its legacy
   * twin, and the marker, backup, and import commit in one transaction. */
  const migrate = (): Promise<void> => {
    if (migrated) return migrated;
    migrated = (async () => {
      const records: { key: string; data: string }[] = [];
      if (legacy) {
        try {
          for (let i = 0; i < legacy.length; i++) {
            const key = legacy.key(i);
            if (
              key?.startsWith(LEGACY_PREFIX) ||
              key?.startsWith(LEGACY_BACKUP_PREFIX)
            ) {
              const data = legacy.getItem(key);
              if (data !== null) records.push({ key, data });
            }
          }
        } catch {
          /* An unavailable legacy store simply has nothing to migrate. */
        }
      }
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [PROJECTS, BACKUPS],
          "readwrite",
          (stores, settle, fail) => {
            const backupKeys = stores[BACKUPS].getAllKeys();
            backupKeys.onsuccess = () => {
              const backedUp = new Set(backupKeys.result as string[]);
              const now = new Date().toISOString();
              try {
                for (const record of records) {
                  // Already migrated once: keep the raw backup as the
                  // permanent marker and never import this record again,
                  // so a deleted project cannot resurrect on reload.
                  if (backedUp.has(record.key)) continue;
                  backedUp.add(record.key);
                  stores[BACKUPS].put({
                    key: record.key,
                    data: record.data,
                    savedAt: now,
                  });
                  if (!record.key.startsWith(LEGACY_PREFIX)) continue;
                  const id = record.key.slice(LEGACY_PREFIX.length);
                  if (!id) continue;
                  const existing = stores[PROJECTS].get(id);
                  existing.onsuccess = () => {
                    if (existing.result) return;
                    let updatedAt = "";
                    try {
                      const parsed = JSON.parse(record.data) as {
                        updatedAt?: unknown;
                      };
                      if (typeof parsed.updatedAt === "string")
                        updatedAt = parsed.updatedAt;
                    } catch {
                      /* Unreadable records are preserved verbatim. */
                    }
                    stores[PROJECTS].put({ id, updatedAt, data: record.data });
                  };
                }
                settle(undefined);
              } catch (error) {
                fail(error);
              }
            };
          },
        );
      } finally {
        db.close();
      }
    })().catch((error) => {
      // A transient failure (blocked open, quota) retries on the next call.
      migrated = null;
      throw error;
    });
    return migrated;
  };

  const repository: ProjectRepository = {
    async list() {
      await migrate();
      const db = await open();
      try {
        return await runTransaction<ProjectListing>(
          db,
          [PROJECTS, BACKUPS],
          "readonly",
          (stores, settle) => {
            const request = stores[PROJECTS].getAll();
            const preserved = stores[BACKUPS].getAllKeys();
            request.onsuccess = () => {
              preserved.onsuccess = () => {
                const backedUp = new Set(preserved.result as string[]);
                const projects: Project[] = [];
                const unreadable: UnreadableRecord[] = [];
                for (const record of request.result as ProjectRecord[]) {
                  try {
                    const p = parseProject(JSON.parse(record.data));
                    if (record.id !== p.id) throw Error("Mismatched ID");
                    projects.push(p);
                  } catch {
                    // Reported for export or explicit deletion; the raw
                    // record itself stays byte-for-byte untouched.
                    unreadable.push({
                      id: record.id,
                      savedAt: record.updatedAt || null,
                      bytes: encoder.encode(record.data).length,
                      preserved: backedUp.has(RECOVERY_PREFIX + record.id),
                    });
                  }
                }
                projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
                const preservedOriginals = [...backedUp]
                  .filter((key) => key.startsWith(RECOVERY_PREFIX))
                  .map((key) => key.slice(RECOVERY_PREFIX.length))
                  .sort();
                settle({ projects, unreadable, preservedOriginals });
              };
            };
          },
        );
      } finally {
        db.close();
      }
    },
    async load(id) {
      await migrate();
      const db = await open();
      try {
        const record = await runTransaction<ProjectRecord | undefined>(
          db,
          [PROJECTS],
          "readonly",
          (stores, settle) => {
            const request = stores[PROJECTS].get(id);
            request.onsuccess = () => settle(request.result);
          },
        );
        if (!record) return null;
        const project = parseProject(JSON.parse(record.data));
        if (project.id !== id) throw Error("Project identity does not match");
        return { project, revision: record.data };
      } finally {
        db.close();
      }
    },
    async save(project, expectedRevision) {
      const valid = parseProject(project);
      const data = JSON.stringify(valid);
      await migrate();
      const db = await open();
      let preserving = false;
      let preserved = false;
      try {
        return await runTransaction<string>(
          db,
          [PROJECTS, BACKUPS],
          "readwrite",
          (stores, settle, fail) => {
            const request = stores[PROJECTS].get(valid.id);
            request.onsuccess = () => {
              const stored = request.result as ProjectRecord | undefined;
              const proceed = () => {
                if (
                  expectedRevision !== undefined &&
                  (stored?.data ?? null) !== expectedRevision
                )
                  return fail(
                    new SaveConflict("This project changed in another tab."),
                  );
                stores[PROJECTS].put({
                  id: valid.id,
                  updatedAt: valid.updatedAt,
                  data,
                });
                settle(data);
              };
              if (!stored || readableProject(stored)) return proceed();
              // Never silently replace unreadable saved work: the raw
              // original is preserved in the very transaction that writes
              // the successor, so a failed preservation aborts everything
              // and leaves the corrupt bytes untouched.
              preserving = true;
              const existing = stores[BACKUPS].get(RECOVERY_PREFIX + stored.id);
              existing.onsuccess = () => {
                const backup = existing.result as
                  | { key: string; data: string }
                  | undefined;
                if (backup && backup.data === stored.data) {
                  preserved = true;
                  proceed();
                  return;
                }
                const put = stores[BACKUPS].put({
                  key: RECOVERY_PREFIX + stored.id,
                  data: stored.data,
                  savedAt: new Date().toISOString(),
                });
                put.onsuccess = () => {
                  preserved = true;
                  proceed();
                };
              };
            };
          },
        );
      } catch (failure) {
        if (preserving && !preserved)
          throw new PreservationFailed(
            "The unreadable original could not be preserved, so this change was not saved. Retry preservation from Your concepts, or download the original.",
            { cause: failure },
          );
        throw failure;
      } finally {
        db.close();
      }
    },
    async remove(id, expectedRevision) {
      await migrate();
      const db = await open();
      let preserving = false;
      let preserved = false;
      try {
        await runTransaction<void>(
          db,
          [PROJECTS, BACKUPS],
          "readwrite",
          (stores, settle, fail) => {
            const request = stores[PROJECTS].get(id);
            request.onsuccess = () => {
              const stored = request.result as ProjectRecord | undefined;
              const proceed = () => {
                if (
                  expectedRevision !== undefined &&
                  (stored?.data ?? null) !== expectedRevision
                )
                  return fail(
                    new SaveConflict("This project changed in another tab."),
                  );
                stores[PROJECTS].delete(id);
                settle(undefined);
              };
              if (!stored || readableProject(stored)) return proceed();
              preserving = true;
              const existing = stores[BACKUPS].get(RECOVERY_PREFIX + stored.id);
              existing.onsuccess = () => {
                const backup = existing.result as
                  | { key: string; data: string }
                  | undefined;
                if (backup && backup.data === stored.data) {
                  preserved = true;
                  proceed();
                  return;
                }
                const put = stores[BACKUPS].put({
                  key: RECOVERY_PREFIX + stored.id,
                  data: stored.data,
                  savedAt: new Date().toISOString(),
                });
                put.onsuccess = () => {
                  preserved = true;
                  proceed();
                };
              };
            };
          },
        );
      } catch (failure) {
        if (preserving && !preserved)
          throw new PreservationFailed(
            "The unreadable original could not be preserved, so the record was not deleted. Retry preservation from Your concepts, or download the original.",
            { cause: failure },
          );
        throw failure;
      } finally {
        db.close();
      }
    },
    async exportOriginal(id) {
      await migrate();
      const db = await open();
      try {
        return await runTransaction<OriginalBytes | null>(
          db,
          [PROJECTS, BACKUPS],
          "readonly",
          (stores, settle) => {
            const record = stores[PROJECTS].get(id);
            record.onsuccess = () => {
              const stored = record.result as ProjectRecord | undefined;
              if (stored && !readableProject(stored))
                return settle({
                  data: stored.data,
                  savedAt: stored.updatedAt || null,
                });
              const backup = stores[BACKUPS].get(RECOVERY_PREFIX + id);
              backup.onsuccess = () => {
                const preserved = backup.result as
                  | { data: string; savedAt?: string }
                  | undefined;
                settle(
                  preserved
                    ? {
                        data: preserved.data,
                        savedAt: preserved.savedAt ?? null,
                      }
                    : null,
                );
              };
            };
          },
        );
      } finally {
        db.close();
      }
    },
    async retryPreservation(id) {
      await migrate();
      const db = await open();
      const readBackupRecord = () =>
        runTransaction<{ data: string } | undefined>(
          db,
          [BACKUPS],
          "readonly",
          (stores, settle) => {
            const request = stores[BACKUPS].get(RECOVERY_PREFIX + id);
            request.onsuccess = () =>
              settle(request.result as { data: string } | undefined);
          },
        );
      try {
        const raw = await runTransaction<ProjectRecord | undefined>(
          db,
          [PROJECTS],
          "readonly",
          (stores, settle) => {
            const request = stores[PROJECTS].get(id);
            request.onsuccess = () => settle(request.result);
          },
        );
        if (!raw) return (await readBackupRecord()) !== undefined;
        if (readableProject(raw)) return true;
        // Write the original, then prove it durable by reading the stored
        // copy back and comparing the bytes.
        await runTransaction<void>(
          db,
          [BACKUPS],
          "readwrite",
          (stores, settle) => {
            stores[BACKUPS].put({
              key: RECOVERY_PREFIX + id,
              data: raw.data,
              savedAt: new Date().toISOString(),
            });
            settle(undefined);
          },
        );
        return (await readBackupRecord())?.data === raw.data;
      } finally {
        db.close();
      }
    },
    async discardUnreadable(id) {
      await migrate();
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [PROJECTS, BACKUPS],
          "readwrite",
          (stores, settle, fail) => {
            const record = stores[PROJECTS].get(id);
            record.onsuccess = () => {
              const stored = record.result as ProjectRecord | undefined;
              if (stored && readableProject(stored))
                return fail(
                  Error(
                    "This record can be read again, so it was not deleted. It is listed with your projects.",
                  ),
                );
              stores[PROJECTS].delete(id);
              stores[BACKUPS].delete(RECOVERY_PREFIX + id);
              settle(undefined);
            };
          },
        );
      } finally {
        db.close();
      }
    },
    async readBackup(key) {
      await migrate();
      const db = await open();
      try {
        const backup = await runTransaction<{ data: string } | undefined>(
          db,
          [BACKUPS],
          "readonly",
          (stores, settle) => {
            const request = stores[BACKUPS].get(key);
            request.onsuccess = () =>
              settle(request.result as { data: string } | undefined);
          },
        );
        return backup?.data ?? null;
      } finally {
        db.close();
      }
    },
    async backupKeys() {
      await migrate();
      const db = await open();
      try {
        return await runTransaction<string[]>(
          db,
          [BACKUPS],
          "readonly",
          (stores, settle) => {
            const request = stores[BACKUPS].getAllKeys();
            request.onsuccess = () =>
              settle(
                [...(request.result as string[])]
                  .filter((key) => !key.startsWith(RECOVERY_PREFIX))
                  .sort(),
              );
          },
        );
      } finally {
        db.close();
      }
    },
    last() {
      try {
        return legacy?.getItem(LAST_KEY) ?? null;
      } catch {
        return null;
      }
    },
    remember(id) {
      try {
        legacy?.setItem(LAST_KEY, id);
      } catch {
        /* A failed navigation preference must not invalidate a saved document. */
      }
    },
  };
  return repository;
}

export function browserProjectRepository(): ProjectRepository {
  let legacy: StorageLike | null = null;
  try {
    legacy = window.localStorage;
  } catch {
    legacy = null;
  }
  let factory: IDBFactory | undefined;
  try {
    factory = window.indexedDB;
  } catch {
    factory = undefined;
  }
  return createProjectRepository(factory, legacy);
}

/** The document to open at startup, with the revision it was read at so the
 * first autosave can compare-and-swap honestly. Storage failures fall back to
 * a starter concept; saving reports the failure afterwards. */
export async function initialProject(
  repository: ProjectRepository,
): Promise<InitialProject> {
  try {
    const listing = await repository.list();
    const chosen =
      listing.projects.find((p) => p.id === repository.last()) ??
      listing.projects[0];
    if (chosen) {
      const loaded = await repository.load(chosen.id);
      if (loaded) return { project: loaded.project, revision: loaded.revision };
    }
  } catch {
    /* Keep the studio usable without storage; errors surface on autosave. */
  }
  return { project: createStarterProject(), revision: null };
}

export function parseImport(
  text: string,
  customMounts?: CustomMounts,
): Project {
  if (new TextEncoder().encode(text).length > 2 * 1024 * 1024)
    throw Error("This file is too large. Choose a Vizio JSON file under 2 MB.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error("This file is not valid JSON. Choose a Vizio project export.");
  }
  try {
    return cloneImportedProject(parseProject(value, customMounts));
  } catch {
    throw Error(
      "This project contains unsupported or invalid data. Choose a valid Vizio version 1 to 5 export.",
    );
  }
}
