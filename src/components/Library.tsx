import { useState } from "react";
import { Search, Plus, Box, X, Upload, Trash2 } from "lucide-react";
import {
  ASSETS,
  CATEGORIES,
  COLLECTIONS,
  searchAssets,
  VEHICLES,
} from "../assets/catalog";
import type { CustomModelKind, CustomModelMeta } from "../assets/modelStore";
import { ComponentArt } from "../assets/ComponentArt";
import { VehicleArt, vehicleArtViewBox } from "../assets/VehicleArt";
import { CustomArt } from "../assets/CustomArt";
import type { ComponentAsset, VehicleAsset, VisualStyle } from "../model/types";
import type { Editor } from "../editor/useEditor";
import { AssembliesPanel } from "./AssembliesPanel";

export function Library({
  style = "realistic",
  onAdd,
  onVehicle,
  vehicle,
  vehicleModelId,
  close,
  customModels = [],
  onUploadModel,
  onDeleteModel,
  embedded = false,
  editor,
  onModelsChange,
}: {
  style?: VisualStyle;
  onAdd: (id: ComponentAsset, customModelId?: string) => void;
  onVehicle: (id: VehicleAsset, customModelId?: string) => void;
  vehicle: VehicleAsset | undefined;
  vehicleModelId?: string;
  close: () => void;
  embedded?: boolean;
  customModels?: CustomModelMeta[];
  onUploadModel?: (
    file: File,
    kind: CustomModelKind,
    name: string,
  ) => Promise<void>;
  onDeleteModel?: (id: string) => void;
  /** Present when the library runs inside a concept workspace; enables the
   * reusable Assemblies tab. */
  editor?: Editor;
  /** Notified when the Assemblies tab restores uploaded models from an
   * imported file, so model lists can refresh. */
  onModelsChange?: () => void;
}) {
  // A live gesture (e.g. a physics preview) owns the editor; catalog actions
  // that dispatch would be swallowed while it selects stale ids, so they wait.
  const gestureLock = editor?.isGesturing ?? false;
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("all"),
    [collection, setCollection] = useState("all"),
    [tab, setTab] = useState<"parts" | "vehicles" | "custom" | "assemblies">(
      "parts",
    ),
    [uploadKind, setUploadKind] = useState<CustomModelKind>("component"),
    [uploadName, setUploadName] = useState(""),
    [uploadError, setUploadError] = useState("");
  const assets = searchAssets(query, category, collection);
  const hasFilters = query !== "" || category !== "all" || collection !== "all";
  const customComponents = customModels.filter((m) => m.kind === "component"),
    customVehicles = customModels.filter((m) => m.kind === "vehicle");
  async function upload(file: File | undefined) {
    if (!file || !onUploadModel) return;
    setUploadError("");
    const fallback = file.name.replace(/\.glb$/i, "").trim() || "Custom model";
    try {
      await onUploadModel(
        file,
        uploadKind,
        (uploadName.trim() || fallback).slice(0, 120),
      );
      setUploadName("");
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "The upload did not complete.",
      );
    }
  }
  return (
    <aside
      className="library panel"
      aria-label={embedded ? undefined : "Asset library"}
    >
      {!embedded && (
        <div className="panel-heading">
          <span>
            <Box size={20} /> Asset library
          </span>
          <button
            className="icon-button mobile-close"
            aria-label="Close library"
            onClick={close}
          >
            <X size={20} />
          </button>
          <span className="count-badge desktop-only">
            {ASSETS.length + VEHICLES.length + customModels.length}
          </span>
        </div>
      )}
      <div className="library-tabs">
        <button
          className={tab === "parts" ? "active" : ""}
          onClick={() => setTab("parts")}
        >
          Components <span>{ASSETS.length + customComponents.length}</span>
        </button>
        <button
          className={tab === "vehicles" ? "active" : ""}
          onClick={() => setTab("vehicles")}
        >
          Vehicles <span>{VEHICLES.length + customVehicles.length}</span>
        </button>
        <button
          className={tab === "custom" ? "active" : ""}
          onClick={() => setTab("custom")}
        >
          Models <span>{customModels.length}</span>
        </button>
        {editor && (
          <button
            className={tab === "assemblies" ? "active" : ""}
            onClick={() => setTab("assemblies")}
          >
            Assemblies
          </button>
        )}
      </div>
      {tab === "parts" ? (
        <>
          <label className="search-field">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search components"
              placeholder="Find a component…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="library-filters">
            <label>
              <span>Collection</span>
              <select
                aria-label="Asset collection"
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
              >
                {COLLECTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Category</span>
              <select
                aria-label="Asset category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {hasFilters && (
              <button
                className="text-button library-clear"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                  setCollection("all");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
          <div className="library-intro">
            <span>
              {query
                ? "Search results"
                : CATEGORIES.find((c) => c.id === category)?.name}
            </span>
            <span>{assets.length} assets</span>
          </div>
          <div className="asset-grid">
            {assets.map((a) => (
              <button
                key={a.id}
                className="asset-card"
                aria-label={`Add ${a.name}`}
                title={a.description}
                onClick={() => onAdd(a.id)}
                disabled={gestureLock}
                draggable={!gestureLock}
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/vizio-asset", a.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
              >
                <span className="asset-plus">
                  <Plus size={12} />
                </span>
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <ComponentArt
                    preview
                    style={style}
                    asset={a.id}
                    color={a.id === "lidar" ? "#E48937" : "#6D96BB"}
                  />
                </svg>
                <strong>{a.name}</strong>
                <span>
                  {a.manufacturer && a.manufacturer !== "Generic"
                    ? a.manufacturer
                    : COLLECTIONS.find(
                        (c) => c.id === (a.collection ?? "automotive"),
                      )?.name}
                </span>
              </button>
            ))}
          </div>
          {!assets.length && !customComponents.length && (
            <div className="empty-results">No parts found.</div>
          )}
          {!!customComponents.length && (
            <>
              <div className="library-intro">
                <span>Uploaded models</span>
                <span>{customComponents.length} assets</span>
              </div>
              <div className="asset-grid">
                {customComponents.map((m) => (
                  <button
                    key={m.id}
                    className="asset-card"
                    aria-label={`Add ${m.name}`}
                    title="Uploaded GLB model"
                    onClick={() => onAdd("custom", m.id)}
                    disabled={gestureLock}
                    draggable={!gestureLock}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        "application/vizio-asset",
                        "custom",
                      );
                      e.dataTransfer.setData(
                        "application/vizio-custom-model",
                        m.id,
                      );
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                  >
                    <span className="asset-plus">
                      <Plus size={12} />
                    </span>
                    <svg viewBox="0 0 100 100" aria-hidden="true">
                      <CustomArt customModelId={m.id} color="#6D96BB" />
                    </svg>
                    <strong>{m.name}</strong>
                    <span>Uploaded · {Math.round(m.sizeBytes / 1024)} KB</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {collection === "horizon" && (
            <div className="library-resources">
              <strong>Horizon Robotics</strong>
              <p>
                Journey hardware and solution references. Models and dimensions
                are illustrative.
              </p>
              <a
                href="https://www.horizon.auto/en/solutions/horizon-journey/horizon-journey6?tp=1"
                target="_blank"
                rel="noreferrer"
              >
                Journey 6 & Matrix 6
              </a>
              <a
                href="https://www.horizon.auto/en/solutions/horizon-mono"
                target="_blank"
                rel="noreferrer"
              >
                Mono ADAS solution
              </a>
              <a
                href="https://www.horizon.auto/en/solutions/horizon-superdrive"
                target="_blank"
                rel="noreferrer"
              >
                SuperDrive solution
              </a>
            </div>
          )}
          {collection === "drobotics" && (
            <div className="library-resources">
              <strong>D-Robotics ecosystem</strong>
              <p>Boards and accessories from D-Robotics and its partners.</p>
              <a
                href="https://en.d-robotics.cc/accessories"
                target="_blank"
                rel="noreferrer"
              >
                Official accessories
              </a>
              <a
                href="https://developer.d-robotics.cc/rdk_x_doc/en/Quick_start/accessory"
                target="_blank"
                rel="noreferrer"
              >
                Compatibility guide
              </a>
              <a
                href="https://developer.d-robotics.cc/en/rdkstudio"
                target="_blank"
                rel="noreferrer"
              >
                RDK Studio
              </a>
              <a
                href="https://developer.d-robotics.cc/en/nodehub"
                target="_blank"
                rel="noreferrer"
              >
                NodeHub
              </a>
            </div>
          )}
        </>
      ) : tab === "custom" ? (
        <>
          <div className="custom-upload">
            <label>
              <span>Use as</span>
              <select
                aria-label="Upload usage"
                value={uploadKind}
                onChange={(e) =>
                  setUploadKind(e.target.value as CustomModelKind)
                }
              >
                <option value="component">Component</option>
                <option value="vehicle">Vehicle platform</option>
              </select>
            </label>
            <label>
              <span>Name</span>
              <input
                type="text"
                aria-label="Model name"
                placeholder="From file name"
                value={uploadName}
                maxLength={120}
                onChange={(e) => setUploadName(e.target.value)}
              />
            </label>
            <label
              className="upload-cta"
              aria-disabled={gestureLock}
              style={
                gestureLock
                  ? { opacity: 0.55, cursor: "not-allowed" }
                  : undefined
              }
            >
              <Upload size={16} />
              <span>Upload GLB</span>
              <input
                type="file"
                accept=".glb,model/gltf-binary"
                disabled={gestureLock}
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {uploadError && (
              <p role="alert" className="upload-error">
                {uploadError}
              </p>
            )}
          </div>
          <p className="library-hint">
            Binary glTF (.glb) up to 20 MB per model. Models stay on this
            device; projects reference them, so moving a JSON export to another
            device shows a placeholder until the model is uploaded there.
          </p>
          <div className="custom-list">
            {customModels.map((m) => (
              <div key={m.id} className="custom-row">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <CustomArt customModelId={m.id} color="#6D96BB" />
                </svg>
                <div className="custom-details">
                  <strong>{m.name}</strong>
                  <span>
                    {m.kind === "vehicle" ? "Vehicle platform" : "Component"} ·{" "}
                    {Math.round(m.sizeBytes / 1024)} KB
                  </span>
                </div>
                <button
                  className="text-button"
                  aria-label={`Use ${m.name}`}
                  disabled={gestureLock}
                  onClick={() =>
                    m.kind === "vehicle"
                      ? onVehicle("custom", m.id)
                      : onAdd("custom", m.id)
                  }
                >
                  Use
                </button>
                <button
                  className="icon-button"
                  aria-label={`Delete ${m.name}`}
                  disabled={gestureLock}
                  onClick={() => onDeleteModel?.(m.id)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {!customModels.length && (
              <div className="empty-results">No uploaded models yet.</div>
            )}
          </div>
        </>
      ) : tab === "vehicles" ? (
        <>
          <p className="library-hint">
            Choose a base for your idea. Parts stay in place when you switch.
          </p>
          <div className="vehicle-grid">
            {VEHICLES.map((v) => (
              <button
                key={v.id}
                onClick={() => onVehicle(v.id)}
                disabled={gestureLock}
                className={`vehicle-card ${vehicle === v.id && !vehicleModelId ? "active" : ""}`}
              >
                <svg
                  viewBox={vehicleArtViewBox(v.id, "side")}
                  aria-hidden="true"
                >
                  <VehicleArt
                    style={style}
                    asset={v.id}
                    view="side"
                    color="#C4D4E1"
                  />
                </svg>
                <span>{v.name}</span>
                {vehicle === v.id && !vehicleModelId && (
                  <span className="vehicle-selected">Selected</span>
                )}
              </button>
            ))}
            {customVehicles.map((m) => (
              <button
                key={m.id}
                onClick={() => onVehicle("custom", m.id)}
                disabled={gestureLock}
                className={`vehicle-card ${vehicle === "custom" && vehicleModelId === m.id ? "active" : ""}`}
              >
                <svg
                  viewBox={vehicleArtViewBox("custom", "side")}
                  aria-hidden="true"
                >
                  <VehicleArt
                    style={style}
                    asset="custom"
                    view="side"
                    color="#C4D4E1"
                    customModelId={m.id}
                  />
                </svg>
                <span>{m.name}</span>
                {vehicle === "custom" && vehicleModelId === m.id && (
                  <span className="vehicle-selected">Selected</span>
                )}
              </button>
            ))}
          </div>
        </>
      ) : tab === "assemblies" && editor ? (
        <AssembliesPanel
          editor={editor}
          style={style}
          onModelsChange={onModelsChange}
        />
      ) : null}
      <div className="library-tip">
        <span className="tip-icon">
          <Plus size={16} />
        </span>
        <p>
          <strong>Build your idea, piece by piece.</strong>Click a part to add
          it, or drag it onto the canvas.
        </p>
      </div>
    </aside>
  );
}
