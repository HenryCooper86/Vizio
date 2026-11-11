import { useCallback, useEffect, useRef, useState } from "react";
import { createHistory, record, redo as redoH, undo as undoH, type History } from "../design/history";
import { parseDesign } from "../design/schema";
import { getPart } from "../parts/catalog";
import { setDesignCustomParts } from "../parts/customRegistry";
import type { ErrorCode } from "../design/errors";
import type { Design, PinRef, PortRef } from "../design/types";
import { designStorageKey, storeFor, type Store } from "../storage/store";

export type Selection =
  | { kind: "part"; id: string }
  | { kind: "wire"; id: string }
  | { kind: "pin"; ref: PinRef }
  | { kind: "cable"; id: string }
  | { kind: "port"; ref: PortRef }
  | null;

/** The store, or the part of it a caller stands in for; the app fills in the rest from this device. */
export type StoreLike = Pick<Store, "saveDesign"> & Partial<Omit<Store, "saveDesign">>;
export type SaveState = "saved" | "saving" | "error";
/**
 * Whether `load` opened the design. It refuses while the open design's edits
 * exist nowhere else: their save failed ("unsaved"), or the save found another
 * tab's newer version ("conflict"; the conflict bar then offers a copy).
 */
export type LoadResult = { ok: true } | { ok: false; reason: "unsaved" | "conflict" };
/** Another tab saved a newer version of this design, or deleted it. */
export type Conflict = "changed" | "deleted";

export const SAVE_DEBOUNCE_MS = 400;
export const CONFLICT_MESSAGE =
  "This design was changed in another tab. Your edits here are kept until you close this tab.";
export const DELETED_MESSAGE = "This design was deleted in another tab.";
/** Shown where an open was asked for, when `load` refused it because saving failed. */
export const UNSAVED_OPEN_MESSAGE =
  "Your edits here couldn't be saved. Export a JSON backup to keep them, or delete designs you don't need to make room, then try again.";
/** Shown where an open was asked for, when the save it tried found another tab's version. */
export const CONFLICT_OPEN_MESSAGE =
  "This design was changed in another tab, so it stays open. Try again to keep your edits here as a copy.";
/** The explicit way past a refused open: it drops this design's unsaved edits. */
export const OPEN_ANYWAY = "Open anyway (drop my edits)";
export const refusalMessage = (reason: "unsaved" | "conflict") =>
  reason === "conflict" ? CONFLICT_OPEN_MESSAGE : UNSAVED_OPEN_MESSAGE;
/** The code that localizes `refusalMessage`. */
export const refusalCode = (reason: "unsaved" | "conflict"): ErrorCode =>
  reason === "conflict" ? "open-refused-conflict" : "open-refused-unsaved";
/** This device's store, for a caller that passes none (the app passes its own). */
const defaultStore: StoreLike = storeFor();

/** True while a modal dialog is open: the design behind it takes no shortcuts. */
export const modalOpen = (): boolean => document.querySelector("dialog[open]") !== null;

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
  // The one place a design reaches the app: its own parts' copies are what
  // getPart finds for it, before anything below or in the app renders or
  // checks it (rulings R151). The same array again costs nothing.
  setDesignCustomParts(history.present.customParts);
  const historyRef = useRef(history);
  const dragBase = useRef<Design | null>(null);
  const [selection, select] = useState<Selection>(null);
  const [saveState, setSaveStateRaw] = useState<SaveState>("saved");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveCode, setSaveCode] = useState<ErrorCode | null>(null);
  // The last status that wasn't "saving", for a drag to show while it holds the save back.
  const settled = useRef<{ state: SaveState; message: string | null; code: ErrorCode | null }>({ state: "saved", message: null, code: null });
  const setSaveState = useCallback((state: SaveState, message: string | null = null, code: ErrorCode | null = null) => {
    if (state !== "saving") settled.current = { state, message, code };
    setSaveStateRaw(state);
    setSaveMessage(message);
    setSaveCode(code);
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [readOnly, setReadOnly] = useState(opts.readOnly ?? false);
  const readOnlyRef = useRef(readOnly);
  // The stored updatedAt this tab last loaded or saved. A stored copy newer
  // than this was saved by another tab.
  const storedAt = (d: Design) => storeRef.current.updatedAtOf?.(d.id) ?? d.updatedAt;
  const base = useRef<string | null>(null);
  if (base.current === null) base.current = storedAt(initial);

  const setHistory = useCallback((h: History) => {
    historyRef.current = h;
    setDesignCustomParts(h.present.customParts);
    setHistoryState(h);
  }, []);

  // A save is due (scheduled, held back by a drag in progress, or failed).
  const dirty = useRef(false);

  // Once another tab has saved over this tab's unsaved edits, or deleted the
  // design, this tab stops saving and stops following the other tab. Its
  // edits and history stay in memory until the maker picks a way out (the
  // app loads another design, which clears this).
  const conflictRef = useRef<Conflict | null>(null);
  const [conflict, setConflictState] = useState<Conflict | null>(null);
  const enterConflict = useCallback((c: Conflict, updateUi = true) => {
    conflictRef.current = c;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!updateUi) return;
    setConflictState(c);
    setSaveState(
      "error",
      c === "deleted" ? DELETED_MESSAGE : CONFLICT_MESSAGE,
      c === "deleted" ? "deleted-in-other-tab" : "changed-in-other-tab",
    );
  }, [setSaveState]);

  const saveNow = useCallback((updateUi: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (conflictRef.current) return; // never overwrite the other tab's save or bring back a deleted design
    const present = historyRef.current.present;
    const stored = storeRef.current.updatedAtOf?.(present.id) ?? null;
    if (stored !== null && base.current !== null && stored > base.current) {
      // Another tab saved since this one loaded: keep both, overwrite neither.
      enterConflict("changed", updateUi);
      return;
    }
    const result = storeRef.current.saveDesign(present);
    dirty.current = !result.ok; // a failed save stays due (a drag's too), so another tab's save can't replace it
    if (result.ok && result.updatedAt) base.current = result.updatedAt;
    if (!updateUi) return;
    if (result.ok) setSaveState("saved");
    else setSaveState("error", result.message, result.code ?? null);
  }, [enterConflict, setSaveState]);

  const scheduleSave = useCallback(() => {
    if (readOnlyRef.current) return;
    if (timer.current) clearTimeout(timer.current);
    dirty.current = true;
    if (conflictRef.current) return; // the status keeps showing the conflict
    setSaveState("saving");
    timer.current = setTimeout(() => saveNow(true), SAVE_DEBOUNCE_MS);
  }, [saveNow, setSaveState]);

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

  // pagehide doesn't always fire (mobile Safari switching apps), so a page
  // going hidden saves too.
  useEffect(() => {
    const onHide = () => flushRef.current(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushRef.current(true);
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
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
      // Hold any pending save until the drag ends; commit reschedules it (and
      // says "Saving…" again). Meanwhile the status is the last settled one.
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        setSaveState(settled.current.state, settled.current.message, settled.current.code);
      }
      setHistory({ ...h, present: next });
    },
    [setHistory, setSaveState],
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
    (d: Design, o: { readOnly?: boolean; discardPending?: boolean } = {}): LoadResult => {
      // Don't lose the last change to the design being replaced, unless it was just deleted.
      if (!o.discardPending && !readOnlyRef.current) {
        // A conflict from before this call: the app has kept the edits as a
        // copy already (or refused), and saving is off on purpose.
        const wasConflict = conflictRef.current;
        flush(true);
        // Otherwise edits that exist nowhere else stay, with the status saying why:
        // the save failed, or it found another tab's newer version just now.
        if (!wasConflict && conflictRef.current) return { ok: false, reason: "conflict" };
        if (!wasConflict && dirty.current) return { ok: false, reason: "unsaved" };
      }
      const ro = o.readOnly ?? false;
      readOnlyRef.current = ro;
      setReadOnly(ro);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      dirty.current = false;
      dragBase.current = null;
      conflictRef.current = null;
      setConflictState(null);
      base.current = storedAt(d);
      setHistory(createHistory(d));
      select(null);
      setSaveState("saved");
      return { ok: true };
    },
    [flush, setHistory, setSaveState],
  );

  /** Save any pending change now (before the app replaces the design). */
  const flushPending = useCallback(() => flush(true), [flush]);

  /** Take the stored copy as this tab's latest (after the app stores the open design itself). */
  const rebase = useCallback(() => {
    base.current = storedAt(historyRef.current.present);
  }, []);

  // Another tab saved this design: show its version if nothing here is waiting
  // to be saved. Pending edits stay, and the tab goes into conflict. Another
  // tab deleted it: keep it in memory, but never save it back.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      const present = historyRef.current.present;
      if (readOnlyRef.current || e.key !== designStorageKey(present.id)) return;
      if (e.newValue === null) {
        enterConflict("deleted");
        return;
      }
      if (conflictRef.current) return;
      let next: Design;
      try {
        next = parseDesign(JSON.parse(e.newValue));
      } catch {
        return;
      }
      if (next.id !== present.id || (base.current !== null && next.updatedAt <= base.current)) return;
      if (dirty.current || dragBase.current) {
        enterConflict("changed");
        return;
      }
      base.current = next.updatedAt;
      setHistory(createHistory(next));
      select((s) => {
        if (s?.kind === "part") return next.parts.some((p) => p.id === s.id) ? s : null;
        if (s?.kind === "wire") return next.wires.some((w) => w.id === s.id) ? s : null;
        if (s?.kind === "pin") return next.parts.some((p) => p.id === s.ref.part) ? s : null;
        if (s?.kind === "cable") return next.cables.some((c) => c.id === s.id) ? s : null;
        if (s?.kind === "port") {
          const ref = s.ref;
          const part = next.parts.find((p) => p.id === ref.part);
          return getPart(part?.type ?? "")?.ports?.some((x) => x.id === ref.port) ? s : null;
        }
        return s;
      });
      setSaveState("saved");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [enterConflict, setHistory, setSaveState]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || isTypingTarget(e.target) || modalOpen()) return;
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
    saveCode,
    conflict,
    apply,
    preview,
    commit,
    undo,
    redo,
    select,
    load,
    rebase,
    flush: flushPending,
    readOnly,
  };
}
