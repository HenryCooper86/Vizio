import { useState } from "react";
import { Search, Plus, Box, X } from "lucide-react";
import {
  ASSETS,
  CATEGORIES,
  COLLECTIONS,
  searchAssets,
  VEHICLES,
} from "../assets/catalog";
import { ComponentArt } from "../assets/ComponentArt";
import { VehicleArt, vehicleArtViewBox } from "../assets/VehicleArt";
import type { ComponentAsset, VehicleAsset, VisualStyle } from "../model/types";
export function Library({
  style = "realistic",
  onAdd,
  onVehicle,
  vehicle,
  close,
}: {
  style?: VisualStyle;
  onAdd: (id: ComponentAsset) => void;
  onVehicle: (id: VehicleAsset) => void;
  vehicle: VehicleAsset | undefined;
  close: () => void;
}) {
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("all"),
    [collection, setCollection] = useState("all"),
    [tab, setTab] = useState<"parts" | "vehicles">("parts");
  const assets = searchAssets(query, category, collection);
  const hasFilters = query !== "" || category !== "all" || collection !== "all";
  return (
    <aside className="library panel" aria-label="Asset library">
      <div className="panel-heading">
        <span>
          <Box size={17} /> Asset library
        </span>
        <button
          className="icon-button mobile-close"
          aria-label="Close library"
          onClick={close}
        >
          <X size={17} />
        </button>
        <span className="count-badge desktop-only">
          {ASSETS.length + VEHICLES.length}
        </span>
      </div>
      <div className="library-tabs">
        <button
          className={tab === "parts" ? "active" : ""}
          onClick={() => setTab("parts")}
        >
          Components <span>{ASSETS.length}</span>
        </button>
        <button
          className={tab === "vehicles" ? "active" : ""}
          onClick={() => setTab("vehicles")}
        >
          Vehicles <span>{VEHICLES.length}</span>
        </button>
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
            <kbd>⌕</kbd>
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
                draggable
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
          {!assets.length && (
            <div className="empty-results">No parts found.</div>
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
      ) : (
        <>
          <p className="library-hint">
            Choose a base for your idea. Parts stay in place when you switch.
          </p>
          <div className="vehicle-grid">
            {VEHICLES.map((v) => (
              <button
                key={v.id}
                onClick={() => onVehicle(v.id)}
                className={`vehicle-card ${vehicle === v.id ? "active" : ""}`}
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
                {vehicle === v.id && (
                  <span className="vehicle-selected">Selected</span>
                )}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="library-tip">
        <span className="tip-icon">
          <Plus size={15} />
        </span>
        <p>
          <strong>Build your idea, piece by piece.</strong>Click a part to add
          it, or drag it onto the canvas.
        </p>
      </div>
    </aside>
  );
}
