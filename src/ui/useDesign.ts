import { useCallback, useEffect, useRef, useState } from "react";
import { createHistory, record, redo as redoH, undo as undoH, type History } from "../design/history";
import type { Design, PinRef } from "../design/types";
import { saveDesign, type SaveResult } from "../storage/store";

export type Selection =
  | { kind: "part"; id: string }
  | { kind: "wire"; id: string }
  | { kind: "pin"; ref: PinRef }
  | null;

export type StoreLike = { saveDesign(d: Design): SaveResult };
export type SaveState = "saved" | "saving" | "error";

export const SAVE_DEBOUNCE_MS = 400;
const defaultStore: StoreLike = { saveDesign: (d) => saveDesign(d) };

/** True when keys typed at `t` belong to a text field, not to shortcuts. */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return (
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement ||
    t.isContentEditable ||
    t.getAttribute("contenteditable") === "true"
  );
}

export function useDesign(initial: Design, opts: { store?: StoreLike; readOnly?: boolean } = {}) {
  const store = opts.store ?? defaultStore;
  const storeRef = useRef(store);
  storeRef.current = store;

  const [history, setHistoryState] = useState<History>(() => createHistory(initial));
  const historyRef = useRef(history);
  const dragBase = useRef<Design | null>(null);
  const [selection, select] = useState<Selection>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [readOnly, setReadOnly] = useState(opts.readOnly ?? false);
  const readOnlyRef = useRef(readOnly);

  const setHistory = useCallback((h: History) => {
    historyRef.current = h;
    setHistoryState(h);
  }, []);

  // A save is due (scheduled, or held back by a drag in progress).
  const dirty = useRef(false);

  const saveNow = useCallback((updateUi: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    dirty.current = false;
    const result = storeRef.current.saveDesign(historyRef.current.present);
    if (!updateUi) return;
    if (result.ok) {
      setSaveState("saved");
      setSaveMessage(null);
    } else {
      setSaveState("error");
      setSaveMessage(result.message);
    }
  }, []);

  const scheduleSave = useCallback(() => {
    if (readOnlyRef.current) return;
    if (timer.current) clearTimeout(timer.current);
    dirty.current = true;
    setSaveState("saving");
    timer.current = setTimeout(() => saveNow(true), SAVE_DEBOUNCE_MS);
  }, [saveNow]);

  /** Save now if anything is waiting, including a drag in progress. */
  const flush = useCallback(
    (updateUi: boolean) => {
      if (readOnlyRef.current) return;
      const midDrag = dragBase.current !== null && dragBase.current !== historyRef.current.present;
      if (dirty.current || midDrag) saveNow(updateUi);
    },
    [saveNow],
  );
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    const onHide = () => flushRef.current(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      flushRef.current(false); // unmounting: no state to update
    };
  }, []);

  const apply = useCallback(
    (next: Design) => {
      if (readOnlyRef.current) return;
      const h = record(historyRef.current, next);
      if (h === historyRef.current) return;
      setHistory(h);
      scheduleSave();
    },
    [scheduleSave, setHistory],
  );

  const preview = useCallback(
    (next: Design) => {
      if (readOnlyRef.current) return;
      const h = historyRef.current;
      if (!dragBase.current) dragBase.current = h.present;
      // Hold any pending save until the drag ends; commit reschedules it.
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setHistory({ ...h, present: next });
    },
    [setHistory],
  );

  const commit = useCallback(() => {
    if (readOnlyRef.current) return;
    const base = dragBase.current;
    if (!base) return;
    dragBase.current = null;
    const h = historyRef.current;
    const present = h.present;
    const next = record({ ...h, present: base }, present);
    setHistory(next);
    if (present !== base || dirty.current) scheduleSave();
  }, [scheduleSave, setHistory]);

  /** History with any drag in progress dropped (back at its start). */
  const withoutDrag = useCallback((): History => {
    const base = dragBase.current;
    dragBase.current = null;
    return base ? { ...historyRef.current, present: base } : historyRef.current;
  }, []);

  const undo = useCallback(() => {
    if (readOnlyRef.current) return;
    const h = undoH(withoutDrag());
    if (h === historyRef.current) return;
    setHistory(h);
    scheduleSave();
  }, [scheduleSave, setHistory, withoutDrag]);

  const redo = useCallback(() => {
    if (readOnlyRef.current) return;
    const h = redoH(withoutDrag());
    if (h === historyRef.current) return;
    setHistory(h);
    scheduleSave();
  }, [scheduleSave, setHistory, withoutDrag]);

  const load = useCallback(
    (d: Design, o: { readOnly?: boolean; discardPending?: boolean } = {}) => {
      // Don't lose the last change to the design being replaced, unless it was just deleted.
      if (!o.discardPending) flush(true);
      const ro = o.readOnly ?? false;
      readOnlyRef.current = ro;
      setReadOnly(ro);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      dirty.current = false;
      dragBase.current = null;
      setHistory(createHistory(d));
      select(null);
      setSaveState("saved");
      setSaveMessage(null);
    },
    [flush, setHistory],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || isTypingTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (key === "y" && e.ctrlKey && !e.shiftKey) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  return {
    design: history.present,
    history,
    selection,
    saveState,
    saveMessage,
    apply,
    preview,
    commit,
    undo,
    redo,
    select,
    load,
    readOnly,
  };
}
