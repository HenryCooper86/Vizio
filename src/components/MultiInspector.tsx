import { useState } from "react";
import type { Editor } from "../editor/useEditor";
import { RemovalNotice } from "./SelectionActions";
export function MultiInspector({ editor }: { editor: Editor }) {
  const [name, setName] = useState("Component group");
  const ids = editor.selectedIds;
  const group = editor.project.groups.find((g) =>
    editor.project.items.some((i) => ids.includes(i.id) && i.groupId === g.id),
  );
  return (
    <div className="multi-inspector">
      <h3>{ids.length} objects selected</h3>
      <p>
        Shift-click objects or entries below to change your selection. Locked
        objects stay in place.
      </p>
      {group && <div className="group-name">{group.name}</div>}
      <label className="field-label">
        Group name
        <input
          aria-label="Group name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="item-actions">
        <button onClick={() => editor.dispatch({ type: "group", ids, name })}>
          Group selection
        </button>
        <button
          disabled={!group}
          onClick={() => editor.dispatch({ type: "ungroup", ids })}
        >
          Ungroup
        </button>
      </div>
      <div className="section-title">Align in 2D</div>
      <div className="align-buttons">
        {(
          [
            ["x", "start", "Left"],
            ["x", "center", "Center"],
            ["x", "end", "Right"],
            ["y", "start", "Top"],
            ["y", "center", "Middle"],
            ["y", "end", "Bottom"],
          ] as const
        ).map(([axis, edge, label]) => (
          <button
            key={label}
            aria-label={`Align ${label.toLowerCase()}`}
            onClick={() => editor.dispatch({ type: "align", ids, axis, edge })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="item-actions">
        <button onClick={() => editor.dispatch({ type: "duplicateMany", ids })}>
          Duplicate selection
        </button>
        <button
          className="danger-subtle"
          onClick={() => editor.removeSelection()}
        >
          Delete selection
        </button>
      </div>
      <RemovalNotice editor={editor} />
    </div>
  );
}
