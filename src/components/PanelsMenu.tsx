import { useEffect, useRef, useState } from "react";
import { PanelsTopLeft, Maximize, RotateCcw } from "lucide-react";
import type { WorkspaceController } from "../workspace/useWorkspace";
import { PANEL_IDS, type PanelId } from "../workspace/panels";

export const PANEL_TITLES: Record<PanelId, string> = {
  library: "Asset library",
  properties: "Properties",
  checks: "Checks",
  items: "On the canvas",
  assistant: "Assistant",
};
export function PanelsMenu({ workspace }: { workspace: WorkspaceController }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      className="panels-menu"
      ref={root}
      data-keep-tools-open
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        className="revision-action"
        aria-label="Panels"
        title="Show and hide workspace panels"
        data-workspace-panels-trigger
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <PanelsTopLeft size={16} />
        <span>Panels</span>
      </button>
      {open && (
        <div
          className="panels-popover"
          role="group"
          aria-label="Workspace panel visibility"
        >
          <strong>Workspace panels</strong>
          {PANEL_IDS.map((id) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={workspace.isVisible(id)}
                onChange={() => workspace.toggle(id)}
              />
              {PANEL_TITLES[id]}
            </label>
          ))}
          <div className="panel-menu-divider" />
          {(
            [
              ["tools", "Canvas tools"],
              ["views", "View controls"],
              ["statusBar", "Status bar"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={workspace.prefs.chrome[key]}
                onChange={(event) =>
                  workspace.setChrome(key, event.target.checked)
                }
              />
              {label}
            </label>
          ))}
          <button
            onClick={() => {
              workspace.reset();
              setOpen(false);
            }}
          >
            <RotateCcw size={16} />
            Reset panel layout
          </button>
          <button
            onClick={() => {
              workspace.setFocus(true);
              setOpen(false);
            }}
          >
            <Maximize size={16} />
            Focus canvas
          </button>
        </div>
      )}
    </div>
  );
}

export function focusPanelsControl() {
  const tools = document.querySelector<HTMLButtonElement>(
    ".studio-tools-trigger",
  );
  const button = document.querySelector<HTMLButtonElement>(
    "[data-workspace-panels-trigger]",
  );
  (button?.getClientRects().length ? button : (tools ?? button))?.focus();
}
