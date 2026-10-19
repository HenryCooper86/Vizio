import { RobotPartInspector } from "./RobotPartInspector";
import {
  assetDefinition,
  fullCircleCoverage,
  VEHICLES,
} from "../assets/catalog";
import {
  CONNECTION_KINDS,
  MOUNTS,
  TECHNOLOGIES,
  findCompatibleMounts,
  mountDefinition,
  portsOf,
  resolveHost,
  type ConnectionKind,
} from "../assets/interactions";
import type { ComponentAsset, ComponentItem } from "../model/types";
import type { MountPoint } from "../assets/interactions";
import {
  HardwareProfileFields,
  PhysicalProfileFields,
} from "./HardwareProfiles";
import { MaterialFields } from "./MaterialFields";
import type { MaterialRegionMap } from "../model/materials";
import { MultiInspector } from "./MultiInspector";
import { PlatformMounts } from "./PlatformMounts";
import { RemovalNotice } from "./SelectionActions";
import "./budgets.css";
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
  Pin,
  Unlink,
  StickyNote,
  ExternalLink,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { allItems, type ItemPatch } from "../editor/commands";
import { ComponentArt } from "../assets/ComponentArt";
import { TextField, NumberField } from "./Fields";
import { ItemList } from "./ItemList";
import { ChecksPanel } from "./ChecksPanel";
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
  onPlatformMounts,
  embedded = false,
  poseEnabled = true,
  disabledReason,
  materialRegions = {},
}: {
  editor: Editor;
  mode?: "2d" | "3d";
  close: () => void;
  embedded?: boolean;
  poseEnabled?: boolean;
  disabledReason?: string;
  materialRegions?: MaterialRegionMap;
  onPlatformMounts?: (modelId: string, mounts: MountPoint[]) => void;
}) {
  const item = allItems(editor.project).find((i) => i.id === editor.selection),
    edge = editor.project.connections.find((e) => e.id === editor.selection);
  const definition =
    item?.kind === "component" ? assetDefinition(item.asset) : undefined;
  const patch = (patch: ItemPatch) => {
    if (item) editor.dispatch({ type: "patch", id: item.id, patch });
  };
  const hostLabelOf = (hostId: string) => {
    const host = resolveHost(editor.project, hostId);
    if (!host) return "host";
    if (host.id === editor.project.vehicle?.id)
      return (
        editor.project.vehicle.label ||
        VEHICLES.find((v) => v.id === host.asset)?.name ||
        "platform"
      );
    return (
      editor.project.items.find((i) => i.id === host.id)?.label ||
      assetDefinition(host.asset as ComponentAsset)?.name ||
      "host"
    );
  };
  return (
    <aside
      className="inspector panel"
      aria-label={embedded ? undefined : "Properties"}
    >
      {!embedded && (
        <div className="panel-heading">
          <span>
            <SlidersHorizontal size={20} /> Properties
          </span>
          <button
            className="icon-button inspector-close"
            aria-label="Close properties"
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>
      )}
      <div className="inspector-content">
        {editor.partSelection && item?.kind === "component" ? (
          <RobotPartInspector
            key={
              editor.project.id +
              ":" +
              mode +
              ":" +
              item.id +
              ":" +
              editor.partSelection.partId
            }
            editor={editor}
            item={item}
            selection={editor.partSelection}
            poseEnabled={poseEnabled}
            disabledReason={disabledReason}
            mode={mode}
            materialRegions={materialRegions}
          />
        ) : editor.selectedIds.length > 1 ? (
          <MultiInspector
            editor={editor}
            mode={mode}
            materialRegions={materialRegions}
          />
        ) : item ? (
          <fieldset className="inspector-fields" disabled={editor.isGesturing}>
            <div className="selected-summary">
              <span className="selected-art">
                {item.kind === "component" ? (
                  <svg viewBox="0 0 100 100">
                    <ComponentArt
                      asset={item.asset}
                      color={item.color}
                      style={editor.project.visualStyle ?? "realistic"}
                      customModelId={item.customModelId}
                    />
                  </svg>
                ) : item.kind === "note" ? (
                  <StickyNote size={24} />
                ) : (
                  <ScanLine size={24} />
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
              <SpatialFields
                editor={editor}
                item={item}
                enabled={poseEnabled && !editor.isGesturing}
              />
            )}
            {mode === "3d" && item.kind === "note" && (
              <p className="mode-note">Notes are edited on the 2D layout.</p>
            )}
            {item.kind !== "note" && (
              <MaterialFields
                editor={editor}
                items={[item]}
                materialRegions={materialRegions}
                mode={mode}
              />
            )}
            {item.kind === "component" &&
              (() => {
                if (item.mount) {
                  const mount = (() => {
                    const host = resolveHost(
                      editor.project,
                      item.mount!.hostId,
                    );
                    return host
                      ? mountDefinition(host, item.mount!.mountId)
                      : null;
                  })();
                  return (
                    <div className="mount-panel">
                      <div className="section-title">Mount</div>
                      <p className="mount-status">
                        <Pin size={14} />
                        {hostLabelOf(item.mount.hostId)}
                        {mount ? ` · ${mount.label}` : ""}
                      </p>
                      <p className="hint">
                        Follows its host; drag to fine-tune the offset.
                      </p>
                      <button
                        disabled={item.locked}
                        onClick={() =>
                          editor.dispatch({ type: "detach", id: item.id })
                        }
                      >
                        <Unlink size={14} /> Detach
                      </button>
                    </div>
                  );
                }
                const options = [
                  ...(editor.project.vehicle &&
                  MOUNTS[editor.project.vehicle.asset]
                    ? [
                        {
                          hostId: editor.project.vehicle.id,
                          mounts: findCompatibleMounts(
                            editor.project,
                            editor.project.vehicle.id,
                            item.asset,
                          ),
                        },
                      ]
                    : []),
                  ...editor.project.items
                    .filter(
                      (i): i is typeof item =>
                        i.kind === "component" && !!MOUNTS[i.asset],
                    )
                    .map((host) => ({
                      hostId: host.id,
                      mounts: findCompatibleMounts(
                        editor.project,
                        host.id,
                        item.asset,
                      ),
                    })),
                ].flatMap(({ hostId, mounts }) =>
                  mounts.map((m) => ({
                    value: `${hostId}:${m.id}`,
                    label: `${hostLabelOf(hostId)} · ${m.label}`,
                  })),
                );
                if (!options.length) return null;
                return (
                  <div className="mount-panel">
                    <div className="section-title">Mount</div>
                    <label className="field-label">
                      Attach to a position
                      <select
                        aria-label="Attach component to a mount position"
                        value=""
                        disabled={item.locked}
                        onChange={(e) => {
                          const [hostId, mountId] = e.target.value.split(":");
                          editor.dispatch({
                            type: "mount",
                            id: item.id,
                            hostId,
                            mountId,
                          });
                        }}
                      >
                        <option value="">Choose a position…</option>
                        {options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                );
              })()}
            {item.kind === "vehicle" &&
              item.asset === "custom" &&
              item.customModelId &&
              onPlatformMounts && (
                <PlatformMounts
                  modelId={item.customModelId}
                  onChange={(mounts) =>
                    onPlatformMounts(item.customModelId!, mounts)
                  }
                />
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
                    Product reference <ExternalLink size={16} />
                  </a>
                )}
              </div>
            )}
            <div className="section-title">
              {mode === "3d" ? "2D layout color" : "Color"}
            </div>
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
            {mode === "3d" && (
              <p className="hint">
                Layout color affects the 2D canvas only; 3D materials are set
                above.
              </p>
            )}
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
            {item.kind === "component" && (
              <HardwareProfileFields
                editor={editor}
                item={item}
                disabled={item.locked || editor.isGesturing}
              />
            )}
            {item.kind !== "note" && (
              <PhysicalProfileFields
                editor={editor}
                item={item}
                disabled={item.locked || editor.isGesturing}
              />
            )}
            <div className="item-actions">
              <button
                disabled={item.locked || item.kind === "vehicle"}
                onClick={() =>
                  editor.dispatch({ type: "duplicate", id: item.id })
                }
              >
                <Copy size={16} /> Duplicate
              </button>
              <button
                className="danger-subtle"
                onClick={() => editor.removeSelection()}
              >
                <Trash2 size={16} /> Delete
              </button>
            </div>
            <RemovalNotice editor={editor} />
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
                  <ArrowUp size={16} /> Forward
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
                  <ArrowDown size={16} /> Backward
                </button>
              </div>
            )}
          </fieldset>
        ) : edge ? (
          <fieldset className="inspector-fields" disabled={editor.isGesturing}>
            <div className="selected-summary">
              <strong>System connection</strong>
            </div>
            <div className="section-title">Hardware</div>
            <label className="field-label">
              Kind
              <select
                aria-label="Connection kind"
                value={edge.kind}
                onChange={(e) =>
                  editor.dispatch({
                    type: "patchConnection",
                    id: edge.id,
                    patch: { kind: e.target.value as ConnectionKind },
                  })
                }
              >
                {CONNECTION_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind.charAt(0).toUpperCase() + kind.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Medium
              <select
                aria-label="Connection medium"
                value={edge.technology ?? ""}
                onChange={(e) =>
                  editor.dispatch({
                    type: "patchConnection",
                    id: edge.id,
                    patch: { technology: e.target.value || undefined },
                  })
                }
              >
                <option value="">Unspecified</option>
                {TECHNOLOGIES[edge.kind].map((technology) => (
                  <option key={technology} value={technology}>
                    {technology}
                  </option>
                ))}
              </select>
            </label>
            {(
              [
                ["source", "From port", edge.source, edge.sourcePort],
                ["target", "To port", edge.target, edge.targetPort],
              ] as const
            ).map(([side, labelText, itemId, current]) => {
              const asset = editor.project.items.find(
                (i): i is ComponentItem =>
                  i.kind === "component" && i.id === itemId,
              )?.asset;
              const ports = (asset ? portsOf(asset) : []).filter(
                (port) => port.kind === edge.kind,
              );
              if (!ports.length) return null;
              return (
                <label className="field-label" key={side}>
                  {labelText}
                  <select
                    aria-label={labelText}
                    value={current ?? ""}
                    onChange={(e) =>
                      editor.dispatch({
                        type: "patchConnection",
                        id: edge.id,
                        patch:
                          side === "source"
                            ? { sourcePort: e.target.value }
                            : { targetPort: e.target.value },
                      })
                    }
                  >
                    <option value="">Not specified</option>
                    {ports.map((port) => (
                      <option key={port.id} value={port.id}>
                        {port.label}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
            <div className="section-title">Presentation</div>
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
              onClick={() => editor.removeSelection()}
            >
              <Trash2 size={16} /> Delete connection
            </button>
            <RemovalNotice editor={editor} />
          </fieldset>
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
      {!embedded && (
        <>
          <ChecksPanel editor={editor} />
          <ItemList editor={editor} />
        </>
      )}
    </aside>
  );
}
