import { Fragment } from "react";
import { RobotPartTree } from "./RobotPartTree";
import { Layers, Lock, Car, StickyNote, Component, Cable } from "lucide-react";
import { allItems } from "../editor/commands";
import type { Editor } from "../editor/useEditor";
export function ItemList({
  editor,
  embedded = false,
}: {
  editor: Editor;
  embedded?: boolean;
}) {
  const items = allItems(editor.project);
  return (
    <div className="item-list">
      {!embedded && (
        <div className="section-title">
          <span>
            <Layers size={15} /> On the canvas
          </span>
          <span>{items.length}</span>
        </div>
      )}
      <div className="item-list-scroll">
        {items.map((i) => (
          <Fragment key={editor.project.id + ":" + i.id}>
            <button
              key={i.id}
              className={editor.selectedIds.includes(i.id) ? "selected" : ""}
              aria-label={`Select ${i.label || "Untitled item"}`}
              onClick={(e) => editor.setSelection(i.id, e.shiftKey)}
            >
              {i.kind === "vehicle" ? (
                <Car size={15} />
              ) : i.kind === "note" ? (
                <StickyNote size={15} />
              ) : (
                <Component size={15} />
              )}
              <span>{i.label || "Untitled item"}</span>
              {i.groupId && <Layers size={12} />}
              {i.locked && <Lock size={12} />}
            </button>
            {i.kind === "component" && (
              <RobotPartTree editor={editor} item={i} />
            )}
          </Fragment>
        ))}
        {editor.project.connections.map((e, i) => (
          <button
            key={e.id}
            className={editor.selection === e.id ? "selected" : ""}
            aria-label={`Select connection ${i + 1}`}
            onClick={() => editor.setSelection(e.id)}
          >
            <Cable size={15} />
            <span>{e.label || `Connection ${i + 1}`}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
