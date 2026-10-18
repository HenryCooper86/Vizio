import { useEffect, useState } from "react";
import { Keyboard, Trash2, X } from "lucide-react";
import type { Editor } from "../editor/useEditor";

const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: "V / H / C / N", action: "Select, pan, connect, note" },
  { keys: "Drag empty 2D canvas", action: "Box-select whole assets (⇧ adds)" },
  { keys: "⇧ + drag in 3D", action: "Box-select whole assets without orbiting" },
  { keys: "Delete / Backspace", action: "Remove the selection" },
  { keys: "⌘Z / ⇧⌘Z", action: "Undo / redo" },
  { keys: "⌘D", action: "Duplicate the selection" },
  { keys: "⌘G / ⇧⌘G", action: "Group / ungroup" },
  { keys: "M", action: "Mount the selected part" },
  { keys: "Arrows", action: "Nudge (⇧ = 10×)" },
  { keys: "Space + drag", action: "Pan the canvas" },
  { keys: "Scroll", action: "Zoom" },
  { keys: "Esc", action: "Cancel the gesture" },
];

/**
 * Toolbar removal control that lives on the canvas surface itself, so
 * deleting never depends on scrolling Properties or opening a panel — on
 * desktop or mobile, in 2D or 3D. Blocked attempts explain themselves.
 */
export function SelectionDeleteButton({ editor }: { editor: Editor }) {
  const count = editor.selectedIds.length;
  const label =
    count > 1 ? `Delete selection (${count} objects)` : "Delete selection";
  return (
    <div className="selection-actions">
      <button
        aria-label={label}
        title={`${label} (Delete/Backspace)`}
        disabled={!count}
        className={count ? "danger-ready" : ""}
        onClick={() => editor.removeSelection()}
      >
        <Trash2 size={20} />
      </button>
      <RemovalNotice editor={editor} />
    </div>
  );
}

/**
 * The one wording for blocked or partial removals: locked objects kept with
 * an explicit count, and robot body parts pointing at whole-asset selection.
 */
export function RemovalNotice({ editor }: { editor: Editor }) {
  const feedback = editor.removalFeedback;
  if (!feedback) return null;
  return (
    <div className="selection-notice" role="status">
      <span>{feedback.message}</span>
      {feedback.partBlocked && (
        <button
          className="notice-action"
          onClick={() => editor.setSelection(feedback.partBlocked!.itemId)}
        >
          Select {feedback.partBlocked.itemLabel}
        </button>
      )}
      <button
        aria-label="Dismiss message"
        onClick={() => editor.clearRemovalFeedback()}
      >
        <X size={14} />
      </button>
    </div>
  );
}

/** Shortcut reference reachable from the canvas surface, panels or not. */
export function ShortcutReference() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <div className="shortcut-reference">
      <button
        aria-label="Keyboard shortcuts"
        aria-expanded={open}
        title="Keyboard shortcuts"
        aria-pressed={open}
        className={open ? "subtle-active" : ""}
        onClick={() => setOpen((v) => !v)}
      >
        <Keyboard size={20} />
      </button>
      {open && (
        <div
          className="shortcut-popover"
          role="dialog"
          aria-label="Keyboard shortcuts"
        >
          <header>
            <strong>Keyboard shortcuts</strong>
            <button aria-label="Close shortcuts" onClick={() => setOpen(false)}>
              <X size={14} />
            </button>
          </header>
          <ul>
            {SHORTCUTS.map((shortcut) => (
              <li key={shortcut.keys}>
                <kbd>{shortcut.keys}</kbd>
                <span>{shortcut.action}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
