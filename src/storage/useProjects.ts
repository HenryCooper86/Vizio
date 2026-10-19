import { browserBehaviorRunRepository } from "../behavior/storage";
import { clearProjectConversations } from "../ai/conversations";
import { useCallback, useEffect, useRef, useState } from "react";
import { downloadBlob } from "../export/export";
import type { Editor } from "../editor/useEditor";
import type { Project } from "../model/types";
import { createProject } from "../model/projects";
import { sharedDraftRepository } from "./drafts";
import {
  PreservationFailed,
  SaveConflict,
  type InitialProject,
  type LoadedProject,
  type ProjectRepository,
  type UnreadableRecord,
} from "./repository";

async function removeProjectSidecars(projectId: string): Promise<string> {
  const warnings: string[] = [];
  if (!clearProjectConversations(projectId))
    warnings.push("The concept was deleted, but its named conversations could not be removed from this browser.");
  try {
    await browserBehaviorRunRepository().removeProject(projectId);
  } catch {
    warnings.push("The concept was deleted, but its saved simulation runs could not be removed from this browser.");
  }
  return warnings.join(" ");
}

type SavedState = {
  id: string;
  /** Serialized committed document of the last accepted write, `null` while
   * the document has never been saved. */
  document: string | null;
  revision: string | null;
};

export interface ProjectsController {
  status: string;
  error: string;
  projects: Project[];
  unreadable: UnreadableRecord[];
  /** Ids whose unreadable original was preserved and stays exportable. */
  preservedOriginals: string[];
  /** Preserved raw records from the localStorage era, exportable. */
  backups: string[];
  refresh(): Promise<void>;
  /** Serialize the latest committed document into storage. Concurrent calls
   * share one write; resolves false when the write failed or conflicted. */
  flush(): Promise<boolean>;
  open(project: Project): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  /** Download a listed unreadable record's raw original. */
  downloadOriginal(id: string): Promise<boolean>;
  /** Download the active project's unreadable original. */
  downloadActiveOriginal(): Promise<boolean>;
  /** Download a preserved migration-era original by backup key. */
  downloadBackup(key: string): Promise<boolean>;
  /** Retry preserving a listed unreadable record's original, verified by
   * reading the copy back. */
  preserveUnreadable(id: string): Promise<boolean>;
  /** Retry preserving the active project's original and, once verified,
   * resume autosaving. */
  retryActivePreservation(): Promise<boolean>;
  /** Delete an unreadable record the user explicitly confirmed losing. */
  discardUnreadable(id: string): Promise<boolean>;
}

const PRESERVATION_FAILED_MESSAGE =
  "This project's saved record is unreadable and its original could not be preserved. Autosave has stopped so the record is not replaced. Retry preservation or download the original, both available from Your concepts.";
const PRESERVE_FAILED_MESSAGE =
  "The original still could not be preserved on this device. Download it before trying anything else.";
const ORIGINAL_GONE_MESSAGE = "No original is kept for this record anymore.";
const ORIGINAL_UNREADABLE_MESSAGE =
  "The original could not be read for download.";
const CONFLICT_MESSAGE =
  "This project changed in another tab. Your edits are still here. Download a JSON backup, then reload to open the saved version; import your backup as a separate concept to keep both.";
const SAVE_FAILED_MESSAGE =
  "Could not save on this device. Your current edits are still here. Download a JSON backup before leaving.";
const STORAGE_UNAVAILABLE_MESSAGE =
  "Project storage is unavailable. Keep editing and download a JSON backup.";
const DELETED_MESSAGE =
  "This project was deleted in another tab. Your open copy is still here — download a JSON backup to keep it, then reload to continue.";
const OPEN_FAILED_MESSAGE =
  "Could not save the new project. Your current project is still open. Download a backup and free some browser storage.";
const DELETE_CONFLICT_MESSAGE =
  "This project changed in another tab before it could be deleted. Open it to review the newer version, then delete it again.";
const DELETE_FAILED_MESSAGE =
  "Could not delete the project. Your local data has been kept where possible.";
const PREVIEW_OWNED_MESSAGE =
  "A live preview still owns the canvas. Reset or keep the preview before switching projects.";
const TRANSITION_CHANGED_MESSAGE =
  "The current project changed while another project was opening. Your edits and preview have been kept. Finish the edit, then open the project again.";
const TRANSITION_BUSY_MESSAGE =
  "Another project operation is still in progress.";

export function useProjects(
  editor: Editor,
  repository: ProjectRepository,
  initial: InitialProject,
  options?: {
    channel?: BroadcastChannel | null;
    beforeRead?: () => Promise<void>;
  },
) {
  const current = useRef(editor.committedProject);
  current.current = editor.committedProject;
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const beforeRead = useRef(options?.beforeRead);
  beforeRead.current = options?.beforeRead;
  const saved = useRef<SavedState>(null as unknown as SavedState);
  if (!saved.current) {
    saved.current = {
      id: initial.project.id,
      document:
        initial.revision === null ? null : JSON.stringify(initial.project),
      revision: initial.revision,
    };
  }
  const channel = useRef<BroadcastChannel | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef<Promise<boolean> | null>(null);
  const navigating = useRef(false);
  const deletingActive = useRef(false);
  const deferred = useRef(false);
  const [status, setStatus] = useState("Saving…"),
    [error, setError] = useState(""),
    [projects, setProjects] = useState<Project[]>([]),
    [unreadable, setUnreadable] = useState<UnreadableRecord[]>([]),
    [preservedOriginals, setPreservedOriginals] = useState<string[]>([]),
    [backups, setBackups] = useState<string[]>([]);

  const cancel = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const post = useCallback((message: { type: string; id: string }) => {
    try {
      channel.current?.postMessage(message);
    } catch {
      /* Other tabs still refresh when they regain focus. */
    }
  }, []);

  const refreshList = useCallback(async () => {
    try {
      const listing = await repository.list();
      setProjects(listing.projects);
      setUnreadable(listing.unreadable);
      setPreservedOriginals(listing.preservedOriginals);
      setBackups(await repository.backupKeys());
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : STORAGE_UNAVAILABLE_MESSAGE,
      );
    }
  }, [repository]);
  const refresh = useCallback(async () => {
    if (editorRef.current.isGesturing) {
      deferred.current = true;
      return;
    }
    try {
      await beforeRead.current?.();
      await refreshList();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : STORAGE_UNAVAILABLE_MESSAGE,
      );
    }
  }, [refreshList]);

  /** Adopt what storage holds for the active project. Clean tabs follow the
   * latest saved document; tabs with edits keep their draft and learn about
   * the conflict. Live elsewhere-changes never reload under a gesture. */
  const reconcile = useCallback(async () => {
    if (
      navigating.current ||
      writing.current ||
      editorRef.current.isGesturing
    ) {
      deferred.current = true;
      return;
    }
    const state = saved.current;
    const source = current.current;
    let loaded: LoadedProject | null;
    try {
      await beforeRead.current?.();
      loaded = await repository.load(state.id);
    } catch (failure) {
      setError(
        `Could not refresh this project. Your open copy has been kept. ${failure instanceof Error ? failure.message : ""}`,
      );
      return;
    }
    if (
      navigating.current ||
      writing.current ||
      editorRef.current.isGesturing ||
      saved.current !== state ||
      current.current !== source
    ) {
      deferred.current = true;
      return;
    }
    if (!loaded) {
      if (state.revision !== null) {
        setStatus("Deleted in another tab");
        setError(DELETED_MESSAGE);
      }
      void refreshList();
      return;
    }
    if (loaded.revision === state.revision) {
      void refreshList();
      return;
    }
    if (
      state.document === null ||
      state.document !== JSON.stringify(current.current)
    ) {
      setStatus("Save conflict");
      setError(CONFLICT_MESSAGE);
      void refreshList();
      return;
    }
    if (!editorRef.current.replaceProject(loaded.project, source)) {
      deferred.current = true;
      return;
    }
    saved.current = {
      id: state.id,
      document: JSON.stringify(loaded.project),
      revision: loaded.revision,
    };
    current.current = loaded.project;
    void refreshList();
  }, [refreshList, repository]);
  const flush = useCallback((): Promise<boolean> => {
    // One write at a time; the active write always adopts the newest commit.
    if (writing.current) return writing.current;
    cancel();
    if (deletingActive.current) return Promise.resolve(false);
    const run = (async (): Promise<boolean> => {
      for (;;) {
        const state = saved.current;
        if (current.current.id !== state.id) {
          setStatus("Save failed");
          setError(SAVE_FAILED_MESSAGE);
          return false;
        }
        const document = JSON.stringify(current.current);
        if (document === state.document && state.revision !== null) break;
        setStatus("Saving…");
        let revision: string;
        try {
          revision = await repository.save(current.current, state.revision);
        } catch (failure) {
          if (failure instanceof PreservationFailed) {
            setStatus("Save blocked");
            setError(PRESERVATION_FAILED_MESSAGE);
          } else if (failure instanceof SaveConflict) {
            setStatus("Save conflict");
            setError(CONFLICT_MESSAGE);
          } else {
            setStatus("Save failed");
            setError(SAVE_FAILED_MESSAGE);
          }
          void refreshList();
          return false;
        }
        post({ type: "changed", id: state.id });
        if (saved.current !== state) continue;
        saved.current = { id: state.id, document, revision };
      }
      setStatus("Saved on this device");
      setError("");
      repository.remember(current.current.id);
      void refreshList();
      return true;
    })();
    writing.current = run;
    const clear = () => {
      if (writing.current !== run) return;
      writing.current = null;
      if (
        deferred.current &&
        !navigating.current &&
        !editorRef.current.isGesturing
      ) {
        deferred.current = false;
        void reconcile();
      }
    };
    run.then(clear, clear);
    return run;
  }, [cancel, post, refreshList, repository, reconcile]);

  const schedule = useCallback(() => {
    cancel();
    setStatus("Saving…");
    timer.current = setTimeout(() => {
      timer.current = null;
      void flush();
    }, 400);
  }, [cancel, flush]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    cancel();
    if (!editor.isGesturing) {
      if (deferred.current) {
        deferred.current = false;
        void reconcile();
      }
      schedule();
    }
    return cancel;
  }, [
    editor.committedProject,
    editor.isGesturing,
    schedule,
    cancel,
    reconcile,
  ]);

  useEffect(() => {
    const injected = options?.channel;
    if (injected !== undefined) {
      if (!injected) return;
      channel.current = injected;
      injected.onmessage = () => void reconcile();
      return () => {
        injected.onmessage = null;
        channel.current = null;
      };
    }
    if (typeof BroadcastChannel === "undefined") return;
    const live = new BroadcastChannel("vizio-projects");
    channel.current = live;
    live.onmessage = () => void reconcile();
    return () => {
      live.onmessage = null;
      live.close();
      channel.current = null;
    };
  }, [reconcile, options?.channel]);

  // Focus is the fallback for missed broadcasts between same-origin tabs.
  useEffect(() => {
    const onFocus = () => void reconcile();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reconcile]);

  // Async unloading cannot guarantee durability. Queue the latest committed
  // document as early as possible and warn while anything is still unsaved.
  useEffect(() => {
    const unsaved = () => {
      const state = saved.current;
      return (
        writing.current !== null ||
        state.revision === null ||
        state.document !== JSON.stringify(current.current)
      );
    };
    const queue = () => {
      if (unsaved()) void flush();
    };
    const warn = (event: Event) => {
      if (unsaved() && event.cancelable) event.preventDefault();
    };
    const visibility = () => {
      if (document.visibilityState === "hidden") queue();
    };
    window.addEventListener("pagehide", queue);
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", queue);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [flush]);

  // Connection removals — keyboard, assistant, undo/redo, restore — must
  // not leave orphaned interface form drafts behind. Tracked per project so
  // a reopened concept compares against its own last committed connections.
  const connectionIds = useRef(new Map<string, Set<string>>());
  useEffect(() => {
    const project = editor.committedProject;
    const known = connectionIds.current.get(project.id) ?? new Set<string>();
    const present = new Set(project.connections.map((c) => c.id));
    if (known.size) {
      const drafts = sharedDraftRepository();
      for (const id of known)
        if (!present.has(id))
          drafts
            .removeRecord(project.id, `interface:${id}`)
            .catch(() => undefined);
    }
    connectionIds.current.set(project.id, present);
  }, [editor.committedProject]);

  async function open(project: Project) {
    if (navigating.current) {
      setError(TRANSITION_BUSY_MESSAGE);
      return false;
    }
    if (editorRef.current.isGesturing) {
      setStatus("Preview in progress");
      setError(PREVIEW_OWNED_MESSAGE);
      return false;
    }
    const source = current.current;
    navigating.current = true;
    try {
      if (!(await flush())) return false;
      await beforeRead.current?.();
      const loaded = await repository.load(project.id);
      if (current.current !== source || editorRef.current.isGesturing) {
        setError(TRANSITION_CHANGED_MESSAGE);
        return false;
      }
      const next = loaded?.project ?? project;
      const revision = loaded
        ? loaded.revision
        : await repository.save(project, null);
      // Edits followed by Undo can restore the original object reference;
      // drain any newer source write before destination ownership changes.
      if (!(await flush())) return false;
      // The editor checks its synchronous history/gesture refs as well: a
      // commit need not have rendered before this asynchronous work finishes.
      if (!editorRef.current.replaceProject(next, source)) {
        setError(TRANSITION_CHANGED_MESSAGE);
        return false;
      }
      saved.current = { id: next.id, document: JSON.stringify(next), revision };
      current.current = next;
      repository.remember(next.id);
      void refreshList();
      setStatus("Saved on this device");
      setError("");
      return true;
    } catch {
      setStatus("Save failed");
      setError(OPEN_FAILED_MESSAGE);
      return false;
    } finally {
      navigating.current = false;
      if (deferred.current && !editorRef.current.isGesturing) {
        deferred.current = false;
        void reconcile();
      }
    }
  }

  async function remove(id: string) {
    if (navigating.current) {
      setError(TRANSITION_BUSY_MESSAGE);
      return false;
    }
    if (editorRef.current.isGesturing) {
      setStatus("Preview in progress");
      setError(PREVIEW_OWNED_MESSAGE);
      return false;
    }
    const source = current.current;
    const active = id === source.id;
    const listed = projects.find((project) => project.id === id);
    navigating.current = true;
    deletingActive.current = active;
    try {
      if (!active) {
        if (!(await flush())) return false;
        await beforeRead.current?.();
        const loaded = await repository.load(id);
        if (loaded) {
          if (
            listed &&
            JSON.stringify(loaded.project) !== JSON.stringify(listed)
          )
            throw new SaveConflict("The listed project has changed.");
          await repository.remove(id, loaded.revision);
        }
        const runCleanupWarning = await removeProjectSidecars(id);
        // A deleted project must not leave recoverable drafts behind.
        sharedDraftRepository()
          .removeProject(id)
          .catch(() => undefined);
        post({ type: "changed", id });
        void refreshList();
        setError(runCleanupWarning);
        return true;
      }
      // A late write may neither resurrect the record nor change the
      // revision this delete was authorized to remove.
      if (writing.current) await writing.current.catch(() => {});
      cancel();
      await beforeRead.current?.();
      const remaining = (await repository.list()).projects.filter(
        (p) => p.id !== id,
      );
      const fallback = remaining[0] ?? createProject();
      const loaded = remaining.length
        ? await repository.load(fallback.id)
        : null;
      const next = loaded?.project ?? fallback;
      const revision = loaded
        ? loaded.revision
        : await repository.save(fallback, null);
      if (writing.current) await writing.current.catch(() => {});
      if (current.current !== source || editorRef.current.isGesturing) {
        setError(TRANSITION_CHANGED_MESSAGE);
        return false;
      }
      await repository.remove(id, saved.current.revision);
      const runCleanupWarning = await removeProjectSidecars(id);
      sharedDraftRepository()
        .removeProject(id)
        .catch(() => undefined);
      if (!editorRef.current.replaceProject(next, source)) {
        setStatus("Deleted; local edits retained");
        setError(
          "The saved project was deleted, but your intervening edits are still open. Download a JSON backup before reloading.",
        );
        void refreshList();
        return false;
      }
      saved.current = { id: next.id, document: JSON.stringify(next), revision };
      current.current = next;
      repository.remember(next.id);
      post({ type: "changed", id });
      void refreshList();
      setStatus("Saved on this device");
      setError(runCleanupWarning);
      return true;
    } catch (failure) {
      setError(
        failure instanceof SaveConflict
          ? DELETE_CONFLICT_MESSAGE
          : DELETE_FAILED_MESSAGE,
      );
      return false;
    } finally {
      navigating.current = false;
      deletingActive.current = false;
      if (active && current.current.id === id && !editorRef.current.isGesturing)
        schedule();
      if (deferred.current && !editorRef.current.isGesturing) {
        deferred.current = false;
        void reconcile();
      }
    }
  }

  async function downloadOriginal(id: string) {
    try {
      const original = await repository.exportOriginal(id);
      if (!original) {
        setError(ORIGINAL_GONE_MESSAGE);
        return false;
      }
      downloadBlob(
        new Blob([original.data], { type: "application/json" }),
        `vizio-original-${id}.json`,
      );
      return true;
    } catch {
      setError(ORIGINAL_UNREADABLE_MESSAGE);
      return false;
    }
  }

  async function downloadBackup(key: string) {
    try {
      const data = await repository.readBackup(key);
      if (data === null) {
        setError(ORIGINAL_GONE_MESSAGE);
        return false;
      }
      downloadBlob(
        new Blob([data], { type: "application/json" }),
        `${key.replace(/[^a-z0-9.-]+/gi, "-")}.json`,
      );
      return true;
    } catch {
      setError(ORIGINAL_UNREADABLE_MESSAGE);
      return false;
    }
  }

  async function preserveUnreadable(id: string) {
    try {
      const preserved = await repository.retryPreservation(id);
      if (!preserved) setError(PRESERVE_FAILED_MESSAGE);
      await refreshList();
      return preserved;
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : PRESERVE_FAILED_MESSAGE,
      );
      return false;
    }
  }

  async function retryActivePreservation() {
    const preserved = await preserveUnreadable(current.current.id);
    // Autosave may resume only once preservation is verified durable.
    if (preserved) await flush();
    return preserved;
  }

  async function discardUnreadable(id: string) {
    try {
      await repository.discardUnreadable(id);
      const cleanupWarning = await removeProjectSidecars(id);
      sharedDraftRepository()
        .removeProject(id)
        .catch(() => undefined);
      await refreshList();
      setError(cleanupWarning);
      return true;
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The unreadable record could not be deleted.",
      );
      await refreshList();
      return false;
    }
  }

  return {
    status,
    error,
    projects,
    unreadable,
    preservedOriginals,
    backups,
    refresh,
    flush,
    open,
    remove,
    downloadOriginal,
    downloadActiveOriginal: () => downloadOriginal(current.current.id),
    downloadBackup,
    preserveUnreadable,
    retryActivePreservation,
    discardUnreadable,
  } satisfies ProjectsController;
}
