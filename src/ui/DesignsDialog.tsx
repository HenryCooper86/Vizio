import { lazy, useEffect, useRef, useState } from "react";
import { Loaded } from "./Loaded";
import { DialogHead } from "./DialogHead";
import { useModalDialog } from "./useModalDialog";
import { describeError, type ErrorCode, type ErrorParams } from "../design/errors";
import { errorText } from "../i18n/errors";
import { DEFAULT_DESIGN_NAME } from "../i18n/names";
import { useLang, useUi } from "../i18n/LangProvider";
import { renameDesign } from "../design/commands";
import { NAME_MAX } from "../design/types";
import { IMPORT_LOAD_FAIL, load } from "../export/loadFail";
import { storeFor, type DesignSummary, type Store } from "../storage/store";
import type { Design } from "../design/types";
import { openNewDesign } from "./openNewDesign";
import { WOKWI } from "../i18n/wokwi";
import type { ImportOpen } from "./WokwiDialog";
import { OPEN_ANYWAY, refusalCode, refusalMessage, type LoadResult } from "./useDesign";

// The Wokwi importer and its dialog load only when asked for (R184).
const WokwiDialog = lazy(() => import("./WokwiDialog"));

type Props = {
  /** Where designs are listed, read and written (this device's storage when left out). */
  store?: Store;
  open: boolean;
  currentId: string;
  /**
   * Opens a design in the editor. Refused while the open design's edits exist
   * nowhere else, unless `dropEdits` (the maker chose to drop them).
   */
  onOpenDesign(d: Design, discardPending?: boolean, dropEdits?: boolean): LoadResult;
  /** Rename the design that is currently open (goes through undo history). */
  onRenameCurrent(name: string): void;
  /** The open design was deleted and nothing else remains to open. */
  onDeletedCurrent(): void;
  onClose(): void;
  onNotice(message: string, code?: ErrorCode): void;
};

export function DesignsDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<DesignSummary[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const [confirming, setConfirming] = useState<DesignSummary | null>(null);
  const [error, setError] = useState<{ text: string; code?: ErrorCode; params?: ErrorParams } | null>(null);
  const { lang } = useLang();
  const t = useUi().designs;
  // An open the editor refused, waiting for the maker to drop the edits or not.
  // `created`: a new or imported design, stored only once it is opened.
  const [refused, setRefused] = useState<{ d: Design; created?: "new" | "import"; reason: "unsaved" | "conflict" } | null>(null);
  const store = p.store ?? storeFor();
  const refresh = () => setItems(store.listDesigns());
  // Where focus goes once the list or the confirm has rendered.
  const [focusNext, setFocusNext] = useState<{ id: string; action: "open" | "delete" } | { at: number } | null>(null);
  const confirmCancel = useRef<HTMLButtonElement>(null);
  const [wokwiOpen, setWokwiOpen] = useState(false);

  useEffect(() => {
    if (confirming) confirmCancel.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (!focusNext) return;
    setFocusNext(null);
    const rows = [...(ref.current?.querySelectorAll<HTMLLIElement>("li[data-id]") ?? [])];
    const row = "at" in focusNext ? rows[Math.min(focusNext.at, rows.length - 1)] : rows.find((r) => r.dataset.id === focusNext.id);
    const action = "at" in focusNext ? "open" : focusNext.action;
    row?.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`)?.focus();
  }, [focusNext, items]);

  const close = useModalDialog(ref, p.open, p.onClose, () => {
    refresh();
    setRenaming(null);
    setConfirming(null);
    setError(null);
    setRefused(null);
  });

  const open = (d: Design, discard = false, created?: "new" | "import") => {
    const r = p.onOpenDesign(d, discard);
    if (!r.ok) {
      // The dialog stays, with the reason; the open design keeps its edits,
      // and a design made just for this open isn't left behind in the list.
      if (created) store.deleteDesign(d.id);
      setError(null);
      setRefused({ d, created, reason: r.reason });
      refresh();
      return;
    }
    setRefused(null);
    close();
  };

  /** The maker chose to drop the open design's edits and open the refused one. */
  const openAnyway = () => {
    if (!refused) return;
    const { d, created } = refused;
    setRefused(null);
    if (created) {
      const r = store.saveDesign(d);
      if (!r.ok && created === "import") {
        setError({ text: r.message, code: r.code });
        return;
      }
    }
    if (p.onOpenDesign(d, false, true).ok) close();
  };

  /** A refused design renamed or deleted here: its "Open anyway" would open its old copy. */
  const forgetRefused = (id: string) => setRefused((r) => (r?.d.id === id ? null : r));

  // The field going away can fire its blur after Enter or Escape already settled the rename.
  const renameSettled = useRef(false);
  const commitRename = () => {
    if (!renaming || renameSettled.current) return;
    renameSettled.current = true;
    const { id, draft } = renaming;
    setRenaming(null);
    forgetRefused(id);
    if (id === p.currentId) {
      p.onRenameCurrent(draft);
    } else {
      const d = store.loadDesign(id);
      if (d) {
        const r = store.saveDesign(renameDesign(d, draft));
        if (!r.ok) setError({ text: r.message, code: r.code });
      }
    }
    // The open design's save is debounced; show the new name straight away.
    setItems((list) => list.map((i) => (i.id === id && draft.trim() ? { ...i, name: draft.trim() } : i)));
    setTimeout(refresh, 0);
  };

  const doDelete = (target: DesignSummary) => {
    const at = items.findIndex((i) => i.id === target.id);
    store.deleteDesign(target.id);
    setConfirming(null);
    forgetRefused(target.id);
    if (target.id === p.currentId) {
      const next = store.listDesigns()[0];
      const d = next ? store.loadDesign(next.id) : null;
      if (d) open(d, true);
      else {
        p.onDeletedCurrent();
        close();
      }
    } else {
      refresh();
      setFocusNext({ at: Math.max(0, at) }); // the row that took its place
    }
  };

  /** An example opens as the maker's own copy: saved first (fresh ids every build), then opened like an import. */
  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { importDesignJson } = await load(import("../export/json"), IMPORT_LOAD_FAIL);
      const d = importDesignJson(await file.text());
      const r = store.saveDesign(d);
      if (!r.ok) {
        setError({ text: r.message, code: r.code });
        return;
      }
      open(d, false, "import");
    } catch (e) {
      setError(describeError(e, { text: "This file isn't a Vizio design.", code: "not-vizio" }));
    }
  };

  /** A design made from a Wokwi project: saved first, then opened as a new one (the open design is never changed). */
  const openImported = (d: Design, dropEdits: boolean): ImportOpen => {
    const saved = store.saveDesign(d);
    if (!saved.ok) return { ok: false, text: saved.message, code: saved.code };
    const r = p.onOpenDesign(d, false, dropEdits);
    if (!r.ok) {
      store.deleteDesign(d.id);
      return { ok: false, refused: true, text: refusalMessage(r.reason), code: refusalCode(r.reason) };
    }
    close();
    return { ok: true };
  };

  return (
    <>
    <dialog
      ref={ref}
      className="designs-dialog"
      aria-labelledby="designs-title"
      onClose={p.onClose}
    >
      <DialogHead id="designs-title" title={t.title} closeLabel={t.close} onClose={close} />
      {error && (
        <p role="alert" className="dialog-error">
          {errorText(lang, error.code, error.params, error.text)}
        </p>
      )}
      {refused && (
        <div role="alert" className="dialog-error">
          <p>{errorText(lang, refusalCode(refused.reason), undefined, refusalMessage(refused.reason))}</p>
          <button type="button" className="icon-btn" onClick={openAnyway}>
            {errorText(lang, "open-anyway", undefined, OPEN_ANYWAY)}
          </button>
        </div>
      )}
      <ul className="design-list">
        {items.map((it) => (
          <li key={it.id} data-id={it.id}>
            {renaming?.id === it.id ? (
              <input
                aria-label={t.newName}
                autoFocus
                value={renaming.draft}
                maxLength={NAME_MAX}
                onChange={(e) => setRenaming({ id: it.id, draft: e.target.value })}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") {
                    // The field's Escape: the dialog's own cancel mustn't close it too.
                    e.preventDefault();
                    e.stopPropagation();
                    renameSettled.current = true;
                    setRenaming(null);
                  }
                }}
              />
            ) : (
              <span className="design-item-name">
                {it.name}
                {it.id === p.currentId && <em>{t.openMark}</em>}
              </span>
            )}
            <span className="design-actions">
              <button type="button" className="icon-btn" data-action="open" aria-label={t.open(it.name)} onClick={() => { const d = store.loadDesign(it.id); if (d) open(d); else { p.onNotice("Couldn't open that design.", "design-unopenable"); refresh(); } }}>
                {t.openBtn}
              </button>
              <button type="button" className="icon-btn" aria-label={t.rename(it.name)} onClick={() => { renameSettled.current = false; setRenaming({ id: it.id, draft: it.name }); }}>
                {t.renameBtn}
              </button>
              <button type="button" className="icon-btn" data-action="delete" aria-label={t.delete(it.name)} onClick={() => setConfirming(it)}>
                {t.deleteBtn}
              </button>
            </span>
          </li>
        ))}
      </ul>
      {confirming && (
        <div className="confirm" role="group" aria-label={t.confirmGroup}>
          <p>{t.confirmDelete(confirming.name)}</p>
          <button type="button" className="icon-btn danger" onClick={() => doDelete(confirming)}>
            {t.deleteBtn}
          </button>
          <button
            type="button"
            className="icon-btn"
            ref={confirmCancel}
            onClick={() => {
              setConfirming(null);
              setFocusNext({ id: confirming.id, action: "delete" });
            }}
          >
            {t.cancel}
          </button>
        </div>
      )}
      <div className="dialog-actions">
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            const r = openNewDesign(store, DEFAULT_DESIGN_NAME[lang], (d) => p.onOpenDesign(d, false));
            if (r.ok) {
              setRefused(null);
              close();
            } else if (r.reason === "store") {
              setError({ text: r.message, code: r.code });
            } else {
              setError(null);
              setRefused({ d: r.design, created: "new", reason: r.reason });
              refresh();
            }
          }}
        >
          {t.newDesign}
        </button>
        <label className="icon-btn file-btn">
          {t.importJson}
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              void doImport(f);
            }}
          />
        </label>
        <button type="button" className="icon-btn" onClick={() => setWokwiOpen(true)}>
          {WOKWI[lang].title}
        </button>
      </div>
    </dialog>
    {wokwiOpen && (
      <Loaded floating>
        <WokwiDialog open onOpenDesign={openImported} onClose={() => setWokwiOpen(false)} />
      </Loaded>
    )}
    </>
  );
}
