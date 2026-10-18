import { useEffect, useRef, useState } from "react";
import {
  sharedDraftRepository,
  type DraftKey,
  type DraftRecord,
} from "./drafts";

/** A draft from an earlier session, offered for an explicit decision. */
export type RecoveredDraft = Pick<DraftRecord, "content" | "base" | "savedAt">;

/** Whether the current draft is durably preserved, or why it is not.
 * `unavailable` covers storage failures and unreadable stores; `over-cap`
 * and `invalid` mean the write was skipped, so the text is not
 * recoverable and the UI must not imply a safety net. */
export type DraftStorageState = "ok" | "unavailable" | "over-cap" | "invalid";

const DEBOUNCE_MS = 300;

/** What `useDraft` hands back: the recovered prompt and its resolutions. */
export interface DraftRecovery {
  recovered: RecoveredDraft | null;
  /** The committed text changed after this draft was captured. */
  conflict: boolean;
  /** Whether the uncommitted text is durably preserved, and if not, why. */
  storage: DraftStorageState;
  /** Resolve the prompt without applying anything. */
  restore: () => void;
  /** Resolve the prompt and delete the stored draft. */
  discard: () => void;
}

/** Long-form draft recovery for one record, usable for a single field or a
 * whole serialized form. While `content` differs from the committed `base`
 * it is preserved (debounced, bounded, namespaced by `key`) so a reload or
 * reopen can offer it back. When `content` returns to `base` — committed,
 * cancelled, or reverted — the stored draft is removed. Nothing is ever
 * applied automatically: a recovered draft is surfaced for an explicit
 * Restore (the caller applies `content` itself) or Discard. */
export function useDraft(
  key: DraftKey | null,
  base: string,
  content: string,
): DraftRecovery {
  const [recovered, setRecovered] = useState<RecoveredDraft | null>(null);
  const [storage, setStorage] = useState<DraftStorageState>("ok");
  const generation = useRef(0);
  /** The committed text the current drafting session started from; frozen
   * while drafting so a later external change shows as a conflict. */
  const captureBase = useRef(base);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const wrote = useRef(false);
  const latest = useRef({ base, content });
  latest.current = { base, content };
  const projectId = key?.projectId ?? null;
  const recordId = key?.recordId ?? null;
  const field = key?.field ?? null;
  const stored = key ? sharedDraftRepository() : null;

  // A draft saved by an earlier session is offered for an explicit
  // decision. Late results for a key that changed meanwhile are ignored,
  // and a draft that matches the current text has nothing left to recover.
  useEffect(() => {
    if (!stored || projectId === null || recordId === null || field === null) {
      setRecovered(null);
      return;
    }
    const mine = ++generation.current;
    setStorage("ok");
    stored
      .read(projectId, recordId, field)
      .then((draft) => {
        if (mine !== generation.current) return;
        if (!draft) return;
        if (draft.content === latest.current.content) {
          void stored
            .remove(projectId, recordId, field)
            .catch(() => setStorage("unavailable"));
          return;
        }
        setRecovered({
          content: draft.content,
          base: draft.base,
          savedAt: draft.savedAt,
        });
      })
      .catch(() => {
        if (mine !== generation.current) return;
        // Without readable draft storage nothing can be promised, but the
        // editor stays fully usable.
        setStorage("unavailable");
      });
  }, [stored, projectId, recordId, field]);

  // Resolved sessions (committed, cancelled, or reverted back to base)
  // clean their stored draft, and the next session captures the new base.
  useEffect(() => {
    if (content !== base) return;
    captureBase.current = base;
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    pending.current = null;
    if (!wrote.current) return;
    wrote.current = false;
    if (!stored || projectId === null || recordId === null || field === null)
      return;
    stored
      .remove(projectId, recordId, field)
      .then(() => setStorage("ok"))
      .catch(() => setStorage("unavailable"));
  }, [stored, projectId, recordId, field, content, base]);

  // Uncommitted text is preserved a debounced moment after each change.
  // Editing also supersedes a recovered prompt: the text being typed is
  // preserved in its place. `base` is deliberately not a dependency — a
  // draft must remember the base it was written against, not the newest
  // one, or conflicts would be silently erased.
  useEffect(() => {
    if (
      !stored ||
      projectId === null ||
      recordId === null ||
      field === null ||
      content === base
    )
      return;
    const text = content;
    const captured = captureBase.current;
    if (timer.current !== null) clearTimeout(timer.current);
    pending.current = text;
    // Avoid a no-op state update on every key: rapid production input can
    // otherwise exhaust React's nested-update limit before the next task.
    if (recovered !== null) setRecovered(null);
    timer.current = setTimeout(() => {
      timer.current = null;
      const flushed = pending.current;
      pending.current = null;
      if (flushed === null) return;
      wrote.current = true;
      stored
        .write({ projectId, recordId, field, content: flushed, base: captured })
        .then((result) =>
          setStorage(
            result === "stored" ? "ok" : result === "removed" ? "ok" : result,
          ),
        )
        .catch(() => setStorage("unavailable"));
    }, DEBOUNCE_MS);
  }, [stored, projectId, recordId, field, content]);

  // Leaving the record with a write still pending must not lose the draft:
  // flush it as the field unmounts or the key moves elsewhere.
  useEffect(() => {
    if (!stored || projectId === null || recordId === null || field === null)
      return;
    const flush = () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      const flushed = pending.current;
      pending.current = null;
      if (flushed === null) return;
      wrote.current = true;
      void stored
        .write({
          projectId,
          recordId,
          field,
          content: flushed,
          base: captureBase.current,
        })
        .catch(() => undefined);
    };
    // Best effort on reload/navigation as well as React unmount; a browser
    // shutdown still cannot guarantee completion of an IndexedDB write.
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [stored, projectId, recordId, field]);

  const restore = () => {
    // The caller applies the recovered text itself; this session now owns the
    // draft, so committing or cancelling it later must remove the stored copy.
    wrote.current = true;
    setRecovered(null);
  };
  const discard = () => {
    if (stored && projectId !== null && recordId !== null && field !== null)
      void stored
        .remove(projectId, recordId, field)
        .then(() => setStorage("ok"))
        .catch(() => setStorage("unavailable"));
    setRecovered(null);
  };

  return {
    recovered,
    conflict: recovered !== null && recovered.base !== base,
    storage,
    restore,
    discard,
  };
}
