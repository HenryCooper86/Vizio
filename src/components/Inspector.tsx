import { assetDefinition, fullCircleCoverage } from "../assets/catalog";
import { MultiInspector } from "./MultiInspector";
import { SpatialFields } from "../spatial/SpatialFields";
import {
  SlidersHorizontal,
  Lock,
  Unlock,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  MousePointer2,
  X,
  ScanLine,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { allItems, type ItemPatch } from "../editor/commands";
import { ComponentArt } from "../assets/ComponentArt";
import { TextField, NumberField } from "./Fields";
import { ItemList } from "./ItemList";
const COLORS = [
  "#246BCE",
  "#E48937",
  "#39A58C",
  "#8D72B4",
  "#CCD7E1",
  "#FFF2CE",
  "#D8EEF5",
  "#E8E0F6",
];
export function Inspector({
  editor,
  close,
  mode = "2d",
}: {
  editor: Editor;
  mode?: "2d" | "3d";
  close: () => void;
}) {
  const item = allItems(editor.project).find((i) => i.id === editor.selection),
    edge = editor.project.connections.find((e) => e.id === editor.selection);
  const definition =
    item?.kind === "component" ? assetDefinition(item.asset) : undefined;
  const patch = (patch: ItemPatch) => {
    if (item) editor.dispatch({ type: "patch", id: item.id, patch });
  };
  return (
    <aside className="inspector panel" aria-label="Properties">
      <div className="panel-heading">
        <span>
          <SlidersHorizontal size={17} /> Properties
        </span>
        <button
          className="icon-button inspector-close"
          aria-label="Close properties"
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
      <div className="inspector-content">
        {editor.selectedIds.length > 1 && mode === "2d" ? (
          <MultiInspector editor={editor} />
        ) : item ? (
          <>
            <div className="selected-summary">
              <span className="selected-art">
                {item.kind === "component" ? (
                  <svg viewBox="0 0 100 100">
                    <ComponentArt
                      asset={item.asset}
                      color={item.color}
                      style={editor.project.visualStyle ?? "realistic"}
                    />
                  </svg>
                ) : item.kind === "note" ? (
                  <span>✎</span>
                ) : (
                  <ScanLine size={25} />
                )}
              </span>
              <div>
                <strong>{item.label || "Untitled item"}</strong>
                <span>
                  {item.kind === "component"
                    ? "Component"
                    : item.kind === "vehicle"
                      ? "Vehicle base"
                      : "Annotation"}
                </span>
              </div>
              <button
                className={`icon-button ${item.locked ? "is-locked" : ""}`}
                aria-label={item.locked ? "Unlock item" : "Lock item"}
                title={item.locked ? "Unlock item" : "Lock item"}
                onClick={() => patch({ locked: !item.locked })}
              >
                {item.locked ? <Lock size={16} /> : <Unlock size={16} />}
              </button>
            </div>
            <label className="field-label">
              {item.kind === "note" ? "Title" : "Label"}
              <TextField
                label={
                  item.kind === "component" ? "Component label" : "Item label"
                }
                value={item.label}
                disabled={item.locked}
                onCommit={(label) => patch({ label })}
              />
            </label>
            {item.kind === "note" && (
              <label className="field-label">
                Note
                <TextField
                  label="Note text"
                  value={item.text}
                  disabled={item.locked}
                  onCommit={(text) => patch({ text })}
                  multiline
                  maxLength={2000}
                />
              </label>
            )}
            {mode === "3d" && item.kind !== "note" && (
              <SpatialFields editor={editor} item={item} />
            )}
            {mode === "3d" && item.kind === "note" && (
              <p className="mode-note">Notes are edited on the 2D layout.</p>
            )}
            <div className="section-title">
              {mode === "3d" ? "2D layout" : "Transform"}{" "}
              {item.locked && <span className="locked-label">Locked</span>}
            </div>
            <div className="field-grid">
              {(["x", "y", "width", "height", "rotation"] as const).map(
                (key, i) => (
                  <label
                    className={`number-field ${key === "rotation" ? "full-width" : ""}`}
                    key={key}
                  >
                    <span>{["X", "Y", "W", "H", "°"][i]}</span>
                    <NumberField
                      label={
                        [
                          "X position",
                          "Y position",
                          "Width",
                          "Height",
                          "Rotation",
                        ][i]
                      }
                      value={item[key]}
                      disabled={item.locked}
                      onCommit={(value) => patch({ [key]: value })}
                      min={key === "width" || key === "height" ? 8 : undefined}
                      max={key === "rotation" ? 360 : undefined}
                    />
                  </label>
                ),
              )}
            </div>
            {definition?.collection && (
              <div className="asset-reference">
                <strong>
                  {definition.manufacturer === "Generic"
                    ? "Generic concept hardware"
                    : definition.manufacturer}
                </strong>
                <p>{definition.description}</p>
                {definition.modelSize && (
                  <p>
                    Illustrative model:{" "}
                    {definition.modelSize
                      .map((n) => Math.round(n * 1000))
                      .join(" × ")}{" "}
                    mm (W × H × D).
                  </p>
                )}
                {definition.sourceUrl && (
                  <a
                    href={definition.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Product reference ↗
                  </a>
                )}
              </div>
            )}
            <div className="section-title">Color</div>
            <div className="color-swatches">
              {COLORS.map((color) => (
                <button
                  key={color}
                  aria-label={`Set color ${color}`}
                  disabled={item.locked}
                  className={item.color === color ? "selected" : ""}
                  style={{ background: color }}
                  onClick={() => patch({ color })}
                />
              ))}
            </div>
            {item.kind === "component" && item.coverage && (
              <div className="coverage-panel">
                <label className="switch-row">
                  <span>
                    <ScanLine size={16} /> Sensor coverage
                  </span>
                  <input
                    aria-label="Show sensor coverage"
                    type="checkbox"
                    checked={item.coverage.visible}
                    disabled={item.locked}
                    onChange={(e) =>
                      patch({
                        coverage: {
                          ...item.coverage!,
                          visible: e.target.checked,
                        },
                      })
                    }
                  />
                </label>
                {item.coverage.visible && (
                  <>
                    <label className="field-label">
                      Radius{" "}
                      <NumberField
                        label="Coverage radius"
                        value={item.coverage.radius}
                        min={10}
                        max={5000}
                        disabled={item.locked}
                        onCommit={(radius) =>
                          patch({ coverage: { ...item.coverage!, radius } })
                        }
                      />
                    </label>
                    {!fullCircleCoverage(item.asset) && (
                      <label className="field-label">
                        Field of view{" "}
                        <NumberField
                          label="Coverage angle"
                          value={item.coverage.angle}
                          min={5}
                          max={360}
                          disabled={item.locked}
                          onCommit={(angle) =>
                            patch({ coverage: { ...item.coverage!, angle } })
                          }
                        />
                      </label>
                    )}
                    <p>Illustrative coverage in canvas units.</p>
                  </>
                )}
              </div>
            )}
            <div className="item-actions">
              <button
                disabled={item.locked || item.kind === "vehicle"}
                onClick={() =>
                  editor.dispatch({ type: "duplicate", id: item.id })
                }
              >
                <Copy size={15} /> Duplicate
              </button>
              <button
                className="danger-subtle"
                disabled={item.locked}
                onClick={() => {
                  editor.dispatch({ type: "delete", id: item.id });
                  editor.setSelection(null);
                }}
              >
                <Trash2 size={15} /> Delete
              </button>
            </div>
            {item.kind !== "vehicle" && (
              <div className="item-actions">
                <button
                  onClick={() =>
                    editor.dispatch({
                      type: "reorder",
                      id: item.id,
                      direction: 1,
                    })
                  }
                >
                  <ArrowUp size={15} /> Forward
                </button>
                <button
                  onClick={() =>
                    editor.dispatch({
                      type: "reorder",
                      id: item.id,
                      direction: -1,
                    })
                  }
                >
                  <ArrowDown size={15} /> Backward
                </button>
              </div>
            )}
          </>
        ) : edge ? (
          <>
            <div className="selected-summary">
              <strong>System connection</strong>
            </div>
            <label className="field-label">
              Label
              <TextField
                label="Connection label"
                value={edge.label}
                onCommit={(label) =>
                  editor.dispatch({
                    type: "patchConnection",
                    id: edge.id,
                    patch: { label },
                  })
                }
              />
            </label>
            <label className="switch-row">
              Show arrow
              <input
                type="checkbox"
                checked={edge.arrow}
                onChange={(e) =>
                  editor.dispatch({
                    type: "patchConnection",
                    id: edge.id,
                    patch: { arrow: e.target.checked },
                  })
                }
              />
            </label>
            <button
              className="danger-subtle wide-button"
              onClick={() => {
                editor.dispatch({ type: "delete", id: edge.id });
                editor.setSelection(null);
              }}
            >
              <Trash2 size={15} /> Delete connection
            </button>
          </>
        ) : (
          <div className="inspector-empty">
            <span>
              <MousePointer2 size={24} />
            </span>
            <h3>Make it your own</h3>
            <p>Select a vehicle, component, or note to edit its properties.</p>
            <div className="quick-guide">
              <p>
                <kbd>V</kbd> Select & move
              </p>
              <p>
                <kbd>H</kbd> Pan the canvas
              </p>
              <p>
                <kbd>C</kbd> Connect components
              </p>
              <p>
                <kbd>N</kbd> Add a note
              </p>
            </div>
          </div>
        )}
      </div>
      <ItemList editor={editor} />
    </aside>
  );
}
