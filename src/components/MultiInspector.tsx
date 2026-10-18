import { useState } from "react";
import type { Editor } from "../editor/useEditor";
import type { MaterialRegionMap } from "../model/materials";
import { MaterialFields } from "./MaterialFields";
import { RemovalNotice } from "./SelectionActions";
export function MultiInspector({
  editor,
  mode = "2d",
  materialRegions = {},
}: {
  editor: Editor;
  mode?: "2d" | "3d";
  materialRegions?: MaterialRegionMap;
}) {
  const [name, setName] = useState("Component group");
  const ids = editor.selectedIds;
  // The platform itself can be part of a selection; MaterialFields skips
  // notes (with an explicit count) and treats vehicle plus components as
  // the material-capable objects.
  const items = [
    ...(editor.project.vehicle ? [editor.project.vehicle] : []),
    ...editor.project.items,
  ].filter((i) => ids.includes(i.id));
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
      {mode === "2d" ? (
        <>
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
                onClick={() =>
                  editor.dispatch({ type: "align", ids, axis, edge })
                }
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <MaterialFields
          editor={editor}
          items={items}
          materialRegions={materialRegions}
          mode={mode}
        />
      )}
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
