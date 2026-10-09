import type { ReactNode } from "react";
import {
  Undo2,
  Redo2,
  ChevronRight,
  PanelLeft,
  SlidersHorizontal,
  CheckCircle2,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { TextField } from "./Fields";
export function TopBar({
  editor,
  onLibrary,
  onInspector,
  actions,
  projectAction,
  modeAction,
  saveStatus = "Concept studio",
}: {
  editor: Editor;
  onLibrary: () => void;
  onInspector: () => void;
  actions?: ReactNode;
  modeAction?: ReactNode;
  projectAction?: ReactNode;
  saveStatus?: string;
}) {
  return (
    <header className="top-bar">
      <div className="brand">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M3 7H10L16 21 22 7H29L18 29H14Z" fill="#246BCE" />
          <path d="M11 3H21L16 14Z" fill="#82ADE7" />
        </svg>
        <span>
          vizio<span className="brand-dot">.</span>
        </span>
      </div>
      <div className="top-divider" />
      <div className="project-breadcrumb">
        {projectAction ?? <span>Workspace</span>}
        <ChevronRight size={14} />
        <TextField
          value={editor.project.name}
          label="Project name"
          maxLength={120}
          onCommit={(name) => editor.dispatch({ type: "rename", name })}
        />
      </div>
      <span className="save-state">
        <CheckCircle2 size={14} />
        {saveStatus}
      </span>
      {modeAction}
      <div className="top-actions">
        <div className="history-buttons">
          <button
            aria-label="Undo"
            title="Undo (⌘Z)"
            className="icon-button"
            onClick={editor.undo}
            disabled={!editor.canUndo}
          >
            <Undo2 size={18} />
          </button>
          <button
            aria-label="Redo"
            title="Redo (⌘⇧Z)"
            className="icon-button"
            onClick={editor.redo}
            disabled={!editor.canRedo}
          >
            <Redo2 size={18} />
          </button>
        </div>
        <button
          aria-label="Open library"
          className="icon-button library-toggle"
          onClick={onLibrary}
        >
          <PanelLeft size={19} />
        </button>
        <button
          aria-label="Open properties"
          className="icon-button inspector-toggle"
          onClick={onInspector}
        >
          <SlidersHorizontal size={19} />
        </button>
        {actions}
      </div>
    </header>
  );
}
