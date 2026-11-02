import { FolderOpen, PanelLeft, Redo2, Share2, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NAME_MAX } from "../design/types";
import type { Design } from "../design/types";
import { ExportMenu, type ExportNotice } from "./ExportMenu";
import type { Conflict, SaveState } from "./useDesign";

type Props = {
  design: Design;
  onNotice(n: ExportNotice): void;
  name: string;
  onRename(name: string): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  saveState: SaveState;
  saveMessage: string | null;
  /** Another tab changed or deleted this design: offer the ways out. */
  conflict?: Conflict | null;
  onLoadTheirs?(): void;
  onKeepCopy?(): void;
  onOpenLibrary(): void;
  readOnly?: boolean;
  onOpenDesigns(): void;
  onShare(): void;
  designsRef?: React.Ref<HTMLButtonElement>;
};

export const READ_ONLY_REASON = "Not saved — make your own copy to keep it.";

const SAVE_TEXT: Record<SaveState, string> = {
  saved: "Saved on this device",
  saving: "Saving…",
  error: "Couldn't save",
};

export function TopBar(p: Props) {
  const [draft, setDraft] = useState(p.name);
  useEffect(() => setDraft(p.name), [p.name]);
  const commitName = () => {
    if (draft.trim() && draft !== p.name) p.onRename(draft);
    else setDraft(p.name);
  };

  return (
    <header className="topbar">
      <button type="button" className="icon-btn parts-toggle" onClick={p.onOpenLibrary}>
        <PanelLeft aria-hidden size={18} />
        <span>Parts</span>
      </button>
      <h1 className="brand">Vizio</h1>
      <input
        className="design-name"
        aria-label="Design name"
        value={draft}
        maxLength={NAME_MAX}
        readOnly={p.readOnly}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setDraft(p.name);
        }}
      />
      <div className="topbar-group">
        <button type="button" className="icon-btn" aria-label="Undo" title="Undo" disabled={!p.canUndo} onClick={p.onUndo}>
          <Undo2 aria-hidden size={18} />
        </button>
        <button type="button" className="icon-btn" aria-label="Redo" title="Redo" disabled={!p.canRedo} onClick={p.onRedo}>
          <Redo2 aria-hidden size={18} />
        </button>
      </div>
      <div className="topbar-group">
        <button type="button" className="icon-btn" ref={p.designsRef} onClick={p.onOpenDesigns}>
          <FolderOpen aria-hidden size={18} />
          <span>Designs</span>
        </button>
        <button type="button" className="icon-btn" onClick={p.onShare}>
          <Share2 aria-hidden size={18} />
          <span>Share</span>
        </button>
        <ExportMenu design={p.design} onNotice={p.onNotice} />
      </div>
      <p role="status" className={`save-state save-${p.readOnly ? "readonly" : p.saveState}`}>
        {p.readOnly ? READ_ONLY_REASON : SAVE_TEXT[p.saveState]}
        {!p.readOnly && p.saveState === "error" && p.saveMessage ? ` ${p.saveMessage}` : ""}
      </p>
      {!p.readOnly && p.conflict && (
        <ConflictActions conflict={p.conflict} onLoadTheirs={p.onLoadTheirs} onKeepCopy={p.onKeepCopy} />
      )}
    </header>
  );
}

function ConflictActions(p: { conflict: Conflict; onLoadTheirs?(): void; onKeepCopy?(): void }) {
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const loadRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  const canLoad = p.conflict === "changed" && !!p.onLoadTheirs;
  // Keep focus on the choice: Cancel while asking, back on the button after.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (asked.current) loadRef.current?.focus();
    asked.current = confirming;
  }, [confirming]);
  if (confirming && canLoad) {
    const cancel = () => setConfirming(false);
    return (
      <div className="conflict-actions" role="group" aria-label="Load the other tab's version">
        <span>Discard your edits here and load the other tab's version?</span>
        <button type="button" className="icon-btn" onClick={() => p.onLoadTheirs?.()}>
          Discard and load
        </button>
        <button type="button" className="icon-btn" ref={cancelRef} onClick={cancel}>
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div className="conflict-actions">
      {canLoad && (
        <button type="button" className="icon-btn" ref={loadRef} onClick={() => setConfirming(true)}>
          Load the other tab's version
        </button>
      )}
      {p.onKeepCopy && (
        <button type="button" className="icon-btn" onClick={() => p.onKeepCopy?.()}>
          Keep mine as a copy
        </button>
      )}
    </div>
  );
}
