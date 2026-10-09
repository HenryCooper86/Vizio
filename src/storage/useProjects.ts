import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "../editor/useEditor";
import type { Project } from "../model/types";
import { createProject } from "../model/projects";
import { SaveConflict, type Repository } from "./repository";
export function useProjects(editor: Editor, repository: Repository) {
  const current = useRef(editor.committedProject);
  current.current = editor.committedProject;
  const saved = useRef<{
    document: string | null;
    revision: string | null;
  } | null>(null);
  if (!saved.current) {
    let revision: string | null = null;
    try {
      revision = repository.revision(current.current.id);
    } catch {
      /* Flush reports storage failures. */
    }
    saved.current = {
      document: revision === null ? null : JSON.stringify(current.current),
      revision,
    };
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState("Saving…"),
    [error, setError] = useState(""),
    [projects, setProjects] = useState<Project[]>([]),
    [unreadable, setUnreadable] = useState<string[]>([]);
  const cancel = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const refresh = useCallback(() => {
    try {
      const result = repository.list();
      setProjects(result.projects);
      setUnreadable(result.unreadableKeys);
    } catch {
      setError(
        "Local storage is unavailable. Keep editing and download a JSON backup.",
      );
    }
  }, [repository]);
  const flush = useCallback(() => {
    cancel();
    try {
      const document = JSON.stringify(current.current);
      if (document !== saved.current!.document) {
        const revision = repository.save(
          current.current,
          saved.current!.revision,
        );
        saved.current = { document, revision };
      }
      repository.remember(current.current.id);
      setStatus("Saved on this device");
      setError("");
      refresh();
      return true;
    } catch (failure) {
      if (failure instanceof SaveConflict) {
        setStatus("Save conflict");
        setError(
          "This project changed in another tab. Your edits are still here. Download a JSON backup, then reload to open the saved version; import your backup as a separate concept to keep both.",
        );
        return false;
      }
      setStatus("Save failed");
      setError(
        "Could not save on this device. Your current edits are still here. Download a JSON backup before leaving.",
      );
      return false;
    }
  }, [cancel, repository, refresh]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    cancel();
    if (!editor.isGesturing) {
      setStatus("Saving…");
      timer.current = setTimeout(flush, 400);
    }
    return cancel;
  }, [editor.committedProject, editor.isGesturing, flush, cancel]);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [flush]);
  function open(project: Project) {
    if (editor.isGesturing || !flush()) return false;
    try {
      const revision = repository.revision(project.id);
      const next = revision === null ? project : repository.load(project.id);
      const nextRevision =
        revision === null ? repository.save(next, null) : revision;
      repository.remember(next.id);
      saved.current = {
        document: JSON.stringify(next),
        revision: nextRevision,
      };
      current.current = next;
      editor.replaceProject(next);
      refresh();
      return true;
    } catch {
      setStatus("Save failed");
      setError(
        "Could not save the new project. Your current project is still open. Download a backup and free some browser storage.",
      );
      return false;
    }
  }
  function remove(id: string) {
    cancel();
    try {
      if (id === current.current.id) {
        const remaining = repository.list().projects.filter((p) => p.id !== id);
        const next = remaining[0] ?? createProject();
        const revision =
          repository.revision(next.id) ?? repository.save(next, null);
        repository.remove(id);
        saved.current = { document: JSON.stringify(next), revision };
        current.current = next;
        editor.replaceProject(next);
        repository.remember(next.id);
      } else {
        if (!flush()) return false;
        repository.remove(id);
      }
      refresh();
      setError("");
      return true;
    } catch {
      setError(
        "Could not delete the project. Your local data has been kept where possible.",
      );
      return false;
    }
  }
  return { status, error, projects, unreadable, refresh, flush, open, remove };
}
export type ProjectsController = ReturnType<typeof useProjects>;
