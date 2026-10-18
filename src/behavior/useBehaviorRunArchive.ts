import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browserBehaviorRunRepository } from "./storage";
import type { BehaviorRunRepository } from "./storage";
import type { BehaviorRun } from "./types";
export type BehaviorRunArchive = {
  /** Readable saved runs for this project, newest first. */
  runs: BehaviorRun[];
  /** Runs the repository could not validate; kept out of `runs` on purpose. */
  unreadableCount: number;
  /** Human-readable storage failure, or null when the store is usable. */
  error: string | null;
  busy: boolean;
  saving: boolean;
  save: (run: BehaviorRun) => Promise<string | null>;
  remove: (runId: string) => Promise<string | null>;
  reload: () => void;
};

/**
 * Project-wide saved-run archive. Every asynchronous repository operation is
 * generation-guarded, so a result can never land after the project changed
 * or the owning dialog unmounted. Corrupt entries are surfaced as a count,
 * never silently dropped.
 */
export function useBehaviorRunArchive(projectId: string): BehaviorRunArchive {
  const repository = useMemo<BehaviorRunRepository | null>(() => {
    try {
      return browserBehaviorRunRepository();
    } catch {
      return null;
    }
  }, []);
  const repositoryError = useMemo(
    () =>
      repository
        ? null
        : "Saved runs need browser storage (IndexedDB), which is unavailable here.",
    [repository],
  );
  const [runs, setRuns] = useState<BehaviorRun[]>([]);
  const [unreadableCount, setUnreadableCount] = useState(0);
  const [listError, setListError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const genRef = useRef(0);
  const aliveRef = useRef(true);
  const projectRef = useRef(projectId);
  projectRef.current = projectId;

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      genRef.current++;
    };
  }, []);

  const reload = useCallback(() => {
    if (!repository || !aliveRef.current || projectRef.current !== projectId)
      return;
    const gen = ++genRef.current;
    setBusy(true);
    repository
      .list(projectId)
      .then((result) => {
        if (
          gen !== genRef.current ||
          !aliveRef.current ||
          projectRef.current !== projectId
        )
          return;
        setRuns(
          [...result.runs].sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt),
          ),
        );
        setUnreadableCount(result.unreadableCount);
        setListError(null);
      })
      .catch((error: unknown) => {
        if (
          gen !== genRef.current ||
          !aliveRef.current ||
          projectRef.current !== projectId
        )
          return;
        setListError(
          error instanceof Error
            ? error.message
            : "Saved runs could not be read.",
        );
      })
      .finally(() => {
        if (gen === genRef.current && aliveRef.current) setBusy(false);
      });
  }, [repository, projectId]);

  useEffect(() => {
    setRuns([]);
    setUnreadableCount(0);
    setSaving(false);
    setListError(null);
    reload();
  }, [reload]);

  const save = useCallback(
    async (run: BehaviorRun): Promise<string | null> => {
      if (!repository) return repositoryError;
      setSaving(true);
      try {
        await repository.save(projectId, run);
      } catch (error) {
        if (aliveRef.current && projectRef.current === projectId)
          setSaving(false);
        return error instanceof Error
          ? error.message
          : "The run could not be saved.";
      }
      if (aliveRef.current && projectRef.current === projectId) {
        setSaving(false);
        reload();
      }
      return null;
    },
    [repository, repositoryError, projectId, reload],
  );

  const remove = useCallback(
    async (runId: string): Promise<string | null> => {
      if (!repository) return repositoryError;
      try {
        await repository.remove(projectId, runId);
      } catch (error) {
        return error instanceof Error
          ? error.message
          : "The saved run could not be deleted.";
      }
      if (aliveRef.current && projectRef.current === projectId) reload();
      return null;
    },
    [repository, repositoryError, projectId, reload],
  );

  return {
    runs,
    unreadableCount,
    error: repositoryError ?? listError,
    busy,
    saving,
    save,
    remove,
    reload,
  };
}
