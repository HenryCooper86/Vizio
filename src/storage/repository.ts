import { cloneImportedProject, createStarterProject } from "../model/projects";
import { parseProject } from "../model/schema";
import type { Project } from "../model/types";
import type { CustomMounts } from "../assets/interactions";
export type StorageLike = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem" | "key" | "length"
>;
export class SaveConflict extends Error {}
const PREFIX = "vizio.project.";
export function createRepository(storage: StorageLike) {
  return {
    list() {
      const projects: Project[] = [],
        unreadableKeys: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(PREFIX)) continue;
        try {
          const p = parseProject(JSON.parse(storage.getItem(key) ?? ""));
          if (key !== PREFIX + p.id) throw Error("Mismatched ID");
          projects.push(p);
        } catch {
          unreadableKeys.push(key);
        }
      }
      projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { projects, unreadableKeys };
    },
    revision(id: string) {
      return storage.getItem(PREFIX + id);
    },
    save(project: Project, expectedRevision?: string | null) {
      const valid = parseProject(project);
      const data = JSON.stringify(valid);
      if (
        expectedRevision !== undefined &&
        storage.getItem(PREFIX + valid.id) !== expectedRevision
      )
        throw new SaveConflict("This project changed in another tab.");
      const previous = storage.getItem(PREFIX + valid.id);
      if (previous) {
        const backupKey = (version: number) =>
          `vizio.backup.v${version}.${valid.id}`;
        try {
          const stored = JSON.parse(previous);
          if (
            (stored.schemaVersion === 1 || stored.schemaVersion === 2) &&
            !storage.getItem(backupKey(stored.schemaVersion))
          )
            storage.setItem(backupKey(stored.schemaVersion), previous);
        } catch (error) {
          if (error instanceof SyntaxError)
            throw new SaveConflict("Stored project is unreadable.");
          throw error;
        }
      }
      storage.setItem(PREFIX + valid.id, data);
      return data;
    },
    remove(id: string) {
      storage.removeItem(PREFIX + id);
    },
    load(id: string) {
      const p = parseProject(JSON.parse(storage.getItem(PREFIX + id) ?? ""));
      if (p.id !== id) throw Error("Project identity does not match");
      return p;
    },
    last() {
      return storage.getItem("vizio.last");
    },
    remember(id: string) {
      try {
        storage.setItem("vizio.last", id);
      } catch {
        /* A failed navigation preference must not invalidate a saved document. */
      }
    },
  };
}
export type Repository = ReturnType<typeof createRepository>;
export function browserRepository(): Repository {
  try {
    return createRepository(window.localStorage);
  } catch {
    return createRepository({
      length: 0,
      key: () => null,
      getItem: () => null,
      removeItem: () => {
        throw Error("Storage is unavailable");
      },
      setItem: () => {
        throw Error("Storage is unavailable");
      },
    });
  }
}
export function initialProject(repository: Repository): Project {
  try {
    const list = repository.list().projects;
    return (
      list.find((p) => p.id === repository.last()) ??
      list[0] ??
      createStarterProject()
    );
  } catch {
    return createStarterProject();
  }
}
export function parseImport(text: string, customMounts?: CustomMounts): Project {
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
