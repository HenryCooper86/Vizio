import type { ReactNode } from "react";
import {
  Undo2,
  Redo2,
  ChevronRight,
  PanelLeft,
  SlidersHorizontal,
  CircleCheck,
  CircleAlert,
  Info,
  LoaderCircle,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { TextField } from "./Fields";
import { StudioTools } from "./StudioTools";
export function TopBar({
  editor,
  onLibrary,
  onInspector,
  actions,
  tools,
  panelAction,
  hidden = false,
  projectAction,
  modeAction,
  saveStatus = "Concept studio",
}: {
  editor: Editor;
  onLibrary: () => void;
  onInspector: () => void;
  actions?: ReactNode;
  tools?: ReactNode;
  panelAction?: ReactNode;
  hidden?: boolean;
  modeAction?: ReactNode;
  projectAction?: ReactNode;
  saveStatus?: string;
}) {
  const saveState =
    saveStatus === "Saved on this device"
      ? "saved"
      : saveStatus === "Saving…"
        ? "saving"
        : saveStatus === "Save failed" || saveStatus === "Save conflict"
          ? "error"
          : "idle";
  const SaveIcon =
    saveState === "saved"
      ? CircleCheck
      : saveState === "saving"
        ? LoaderCircle
        : saveState === "error"
          ? CircleAlert
          : Info;
  return (
    <header className="top-bar" hidden={hidden}>
      <div className="studio-identity">
        <div className="brand">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M3 7H10L16 21 22 7H29L18 29H14Z" fill="#246BCE" />
            <path d="M11 3H21L16 14Z" fill="#82ADE7" />
          </svg>
          <span>
            vizio<span className="brand-dot">.</span>
          </span>
        </div>
        <div className="project-breadcrumb">
          {projectAction ?? <span>Workspace</span>}
          <ChevronRight size={14} />
          <TextField
            value={editor.project.name}
            label="Project name"
            maxLength={120}
            disabled={editor.isGesturing}
            onCommit={(name) => editor.dispatch({ type: "rename", name })}
          />
        </div>
        <span
          className={`save-state ${saveState}`}
          role="status"
          aria-label="Project save status"
          title={saveStatus}
        >
          <SaveIcon size={16} />
          <span>{saveStatus}</span>
        </span>
      </div>
      {modeAction}
      <div className="top-actions">
        {actions}
        <StudioTools panelAction={panelAction}>
          <div className="history-buttons">
            <button
              aria-label="Undo"
              title="Undo (⌘Z)"
              className="icon-button"
              onClick={editor.undo}
              disabled={!editor.canUndo || editor.isGesturing}
            >
              <Undo2 size={20} />
              <span className="tool-label">Undo</span>
            </button>
            <button
              aria-label="Redo"
              title="Redo (⌘⇧Z)"
              className="icon-button"
              onClick={editor.redo}
              disabled={!editor.canRedo || editor.isGesturing}
            >
              <Redo2 size={20} />
              <span className="tool-label">Redo</span>
            </button>
          </div>
          <button
            aria-label="Open library"
            title="Open library"
            className="icon-button library-toggle"
            onClick={onLibrary}
          >
            <PanelLeft size={20} />
            <span className="tool-label">Asset library</span>
          </button>
          <button
            aria-label="Open properties"
            title="Open properties"
            className="icon-button inspector-toggle"
            onClick={onInspector}
          >
            <SlidersHorizontal size={20} />
            <span className="tool-label">Properties</span>
          </button>
          {tools}
        </StudioTools>
      </div>
    </header>
  );
}
