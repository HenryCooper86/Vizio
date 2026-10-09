import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "../editor/useEditor";
import type { Project } from "../model/types";
import { createProject } from "../model/projects";
import type { Repository } from "./repository";
export function useProjects(editor: Editor, repository: Repository) {
  const current = useRef(editor.committedProject);
  current.current = editor.committedProject;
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
      repository.save(current.current);
      repository.remember(current.current.id);
      setStatus("Saved on this device");
      setError("");
      refresh();
      return true;
    } catch {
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
      repository.save(project);
      repository.remember(project.id);
      current.current = project;
      editor.replaceProject(project);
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
        repository.save(next);
        repository.remove(id);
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
