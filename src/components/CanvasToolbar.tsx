import {
  MousePointer2,
  Hand,
  Cable,
  StickyNote,
  Grid2X2,
  Magnet,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { SelectionDeleteButton, ShortcutReference } from "./SelectionActions";
export function CanvasToolbar({
  editor,
  grid,
  setGrid,
  snap,
  setSnap,
  hidden = false,
}: {
  editor: Editor;
  grid: boolean;
  setGrid: (v: boolean) => void;
  snap: boolean;
  setSnap: (v: boolean) => void;
  hidden?: boolean;
}) {
  return (
    <div
      className="canvas-toolbar"
      role="toolbar"
      aria-label="Canvas tools"
      hidden={hidden}
    >
      {(
        [
          {
            id: "select",
            label: "Select and move",
            icon: MousePointer2,
            key: "V",
          },
          { id: "pan", label: "Pan canvas", icon: Hand, key: "H" },
          { id: "connect", label: "Connect components", icon: Cable, key: "C" },
          { id: "note", label: "Add note", icon: StickyNote, key: "N" },
        ] as const
      ).map((t) => (
        <button
          key={t.id}
          aria-label={t.label}
          title={`${t.label} (${t.key})`}
          aria-pressed={editor.tool === t.id}
          className={editor.tool === t.id ? "active" : ""}
          onClick={() => editor.setTool(t.id)}
        >
          <t.icon size={20} />
        </button>
      ))}
      <span className="toolbar-divider" />
      <button
        aria-label="Toggle grid"
        aria-pressed={grid}
        title="Show grid"
        onClick={() => setGrid(!grid)}
        className={grid ? "subtle-active" : ""}
      >
        <Grid2X2 size={20} />
      </button>
      <button
        aria-label="Snap to grid"
        aria-pressed={snap}
        title="Snap to grid"
        onClick={() => setSnap(!snap)}
        className={snap ? "active" : ""}
      >
        <Magnet size={20} />
      </button>
      <span className="toolbar-divider" />
      <SelectionDeleteButton editor={editor} />
      <ShortcutReference />
    </div>
  );
}
