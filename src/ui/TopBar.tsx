import { Download, FolderOpen, PanelLeft, Redo2, Share2, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { NAME_MAX } from "../design/types";
import type { SaveState } from "./useDesign";

type Props = {
  name: string;
  onRename(name: string): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  saveState: SaveState;
  saveMessage: string | null;
  onOpenLibrary(): void;
  readOnly?: boolean;
  onOpenDesigns(): void;
  onShare(): void;
  designsRef?: React.Ref<HTMLButtonElement>;
};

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
  const soon = { "aria-disabled": true, title: "Coming soon", onClick: (e: { preventDefault(): void }) => e.preventDefault() } as const;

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
        <button type="button" className="icon-btn is-soon" {...soon}>
          <Download aria-hidden size={18} />
          <span>Export</span>
        </button>
      </div>
      <p role="status" className={`save-state save-${p.saveState}`}>
        {SAVE_TEXT[p.saveState]}
        {p.saveState === "error" && p.saveMessage ? ` ${p.saveMessage}` : ""}
      </p>
    </header>
  );
}
