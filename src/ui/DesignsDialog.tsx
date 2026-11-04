import { useEffect, useRef, useState } from "react";
import { renameDesign } from "../design/commands";
import { NAME_MAX } from "../design/types";
import { importDesignJson } from "../export/json";
import { storeFor, type DesignSummary, type Store } from "../storage/store";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { UNSAVED_OPEN_MESSAGE } from "./useDesign";

type Props = {
  /** Where designs are listed, read and written (this device's storage when left out). */
  store?: Store;
  open: boolean;
  currentId: string;
  /** Opens a design in the editor; false when it couldn't (the open design's edits aren't saved). */
  onOpenDesign(d: Design, discardPending?: boolean): boolean;
  /** Rename the design that is currently open (goes through undo history). */
  onRenameCurrent(name: string): void;
  /** The open design was deleted and nothing else remains to open. */
  onDeletedCurrent(): void;
  onClose(): void;
  onNotice(message: string): void;
};

export function DesignsDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<DesignSummary[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const [confirming, setConfirming] = useState<DesignSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const store = p.store ?? storeFor();
  const refresh = () => setItems(store.listDesigns());

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (p.open && !el.open) {
      refresh();
      setRenaming(null);
      setConfirming(null);
      setError(null);
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    } else if (!p.open && el.open) {
      if (typeof el.close === "function") el.close();
      else el.removeAttribute("open");
    }
  }, [p.open]);

  const open = (d: Design, discard = false) => {
    if (!p.onOpenDesign(d, discard)) {
      // The dialog stays, with the reason; the open design keeps its edits.
      setError(UNSAVED_OPEN_MESSAGE);
      refresh();
      return;
    }
    p.onClose();
  };

  const commitRename = () => {
    if (!renaming) return;
    const { id, draft } = renaming;
    setRenaming(null);
    if (id === p.currentId) {
      p.onRenameCurrent(draft);
    } else {
      const d = store.loadDesign(id);
      if (d) {
        const r = store.saveDesign(renameDesign(d, draft));
        if (!r.ok) setError(r.message);
      }
    }
    // The open design's save is debounced; show the new name straight away.
    setItems((list) => list.map((i) => (i.id === id && draft.trim() ? { ...i, name: draft.trim() } : i)));
    setTimeout(refresh, 0);
  };

  const doDelete = (target: DesignSummary) => {
    store.deleteDesign(target.id);
    setConfirming(null);
    if (target.id === p.currentId) {
      const next = store.listDesigns()[0];
      const d = next ? store.loadDesign(next.id) : null;
      if (d) open(d, true);
      else {
        p.onDeletedCurrent();
        p.onClose();
      }
    } else {
      refresh();
    }
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const d = importDesignJson(await file.text());
      const r = store.saveDesign(d);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      open(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file isn't a Vizio design.");
    }
  };

  return (
    <dialog
      ref={ref}
      className="designs-dialog"
      aria-labelledby="designs-title"
      onClose={p.onClose}
      onCancel={p.onClose}
    >
      <h2 id="designs-title">Designs</h2>
      {error && (
        <p role="alert" className="dialog-error">
          {error}
        </p>
      )}
      <ul className="design-list">
        {items.map((it) => (
          <li key={it.id}>
            {renaming?.id === it.id ? (
              <input
                aria-label="New name"
                autoFocus
                value={renaming.draft}
                maxLength={NAME_MAX}
                onChange={(e) => setRenaming({ id: it.id, draft: e.target.value })}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setRenaming(null);
                  }
                }}
              />
            ) : (
              <span className="design-item-name">
                {it.name}
                {it.id === p.currentId && <em> (open)</em>}
              </span>
            )}
            <span className="design-actions">
              <button type="button" className="icon-btn" aria-label={`Open ${it.name}`} onClick={() => { const d = store.loadDesign(it.id); if (d) open(d); else { p.onNotice("Couldn't open that design."); refresh(); } }}>
                Open
              </button>
              <button type="button" className="icon-btn" aria-label={`Rename ${it.name}`} onClick={() => setRenaming({ id: it.id, draft: it.name })}>
                Rename
              </button>
              <button type="button" className="icon-btn" aria-label={`Delete ${it.name}`} onClick={() => setConfirming(it)}>
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
      {confirming && (
        <div className="confirm" role="group" aria-label="Confirm delete">
          <p>{`Delete "${confirming.name}"? This can't be undone.`}</p>
          <button type="button" className="icon-btn danger" onClick={() => doDelete(confirming)}>
            Delete
          </button>
          <button type="button" className="icon-btn" onClick={() => setConfirming(null)}>
            Cancel
          </button>
        </div>
      )}
      <div className="dialog-actions">
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            const d = newDesign();
            store.saveDesign(d);
            open(d);
          }}
        >
          New design
        </button>
        <label className="icon-btn file-btn">
          Import JSON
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
        <button type="button" className="icon-btn" onClick={p.onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
