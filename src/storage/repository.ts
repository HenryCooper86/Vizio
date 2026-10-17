import { cloneImportedProject, createStarterProject } from "../model/projects";
import { parseProject } from "../model/schema";
import type { Project } from "../model/types";
import type { CustomMounts } from "../assets/interactions";
import { openDatabase, runTransaction } from "./idb";

/** A second save lost the race: the record on disk is not the revision this
 * writer last saw. The caller keeps its local document and can back it up. */
export class SaveConflict extends Error {}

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

/** Documents in the `projects` store. `data` doubles as the revision token:
 * the stored bytes are compared inside the same transaction that writes the
 * document's successor. */
type ProjectRecord = { id: string; updatedAt: string; data: string };

export type ProjectListing = {
  projects: Project[];
  unreadableKeys: string[];
};
export type LoadedProject = { project: Project; revision: string };
export type InitialProject = { project: Project; revision: string | null };

export interface ProjectRepository {
  /** Every stored project, newest first. Records that cannot be parsed are
   * reported by key and otherwise left untouched. */
  list(): Promise<ProjectListing>;
  /** `null` means the id was never saved here; corrupt records throw. */
  load(id: string): Promise<LoadedProject | null>;
  /** Compare the stored revision and write the new document in one atomic
   * transaction. Returns the stored document, which becomes the next
   * expected revision. */
  save(project: Project, expectedRevision?: string | null): Promise<string>;
  /** Same atomic compare-and-delete; without an expectation the record is
   * removed unconditionally. */
  remove(id: string, expectedRevision?: string | null): Promise<void>;
  /** Keys of the preserved raw records from the localStorage era. */
  backupKeys(): Promise<string[]>;
  last(): string | null;
  remember(id: string): void;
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
          [PROJECTS],
          "readonly",
          (stores, settle) => {
            const request = stores[PROJECTS].getAll();
            request.onsuccess = () => {
              const projects: Project[] = [];
              const unreadableKeys: string[] = [];
              for (const record of request.result as ProjectRecord[]) {
                try {
                  const p = parseProject(JSON.parse(record.data));
                  if (record.id !== p.id) throw Error("Mismatched ID");
                  projects.push(p);
                } catch {
                  unreadableKeys.push(LEGACY_PREFIX + record.id);
                }
              }
              projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
              settle({ projects, unreadableKeys });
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
      try {
        return await runTransaction<string>(
          db,
          [PROJECTS],
          "readwrite",
          (stores, settle, fail) => {
            const request = stores[PROJECTS].get(valid.id);
            request.onsuccess = () => {
              const stored = request.result as ProjectRecord | undefined;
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
          },
        );
      } finally {
        db.close();
      }
    },
    async remove(id, expectedRevision) {
      await migrate();
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [PROJECTS],
          "readwrite",
          (stores, settle, fail) => {
            const request = stores[PROJECTS].get(id);
            request.onsuccess = () => {
              const stored = request.result as ProjectRecord | undefined;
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
          },
        );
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
              settle([...(request.result as string[])].sort());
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
      "This project contains unsupported or invalid data. Choose a valid Vizio version 1, 2 or 3 export.",
    );
  }
}
