import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { Item } from "../model/types";
import {
  MAX_MATERIAL_REGIONS,
  MAX_PART_MATERIAL_REGIONS,
  MATERIAL_PRESETS,
  SURFACE_FINISHES,
  type AssetMaterials,
  type MaterialOverride,
  type MaterialPreset,
  type MaterialRegionMap,
  type SurfaceFinish,
} from "../model/materials";

type EditableAsset = Extract<Item, { kind: "vehicle" | "component" }>;

/** Sentinel select value while the selected objects disagree on a value. */
const MIXED = "__mixed__";
/** Display placeholder only; explicitly choosing this shade saves it normally. */
const DEFAULT_COLOR = "#8d949c";

const HEX_COLOR = /^#[0-9a-f]{6}$/;

function normalizeHex(value: string): string | null {
  const hex = value.trim().toLowerCase();
  return HEX_COLOR.test(hex) ? hex : null;
}

/** Readable label for a saved override whose region is no longer reported by
 *  the 3D renderer (for example after an uploaded model was replaced). These
 *  are shown read-only with a remove control, never as editable options. */
function describeRegion(id: string): string {
  if (id === "body") return "Body";
  if (id.startsWith("finish:")) {
    const finish = id.slice("finish:".length);
    return `${finish.charAt(0).toUpperCase()}${finish.slice(1)} finish`;
  }
  if (id.startsWith("slot:")) return `Material ${id.slice("slot:".length)}`;
  return id;
}

/**
 * `slot:N` ids are per-model traversal positions, not shared names: two
 * different uploads can both have a `slot:0` meaning different materials.
 * Bulk edits merge slot regions only for the same uploaded model
 * (customModelId), or — for built-in GLB assets without one — the same
 * original material label. Semantic ids (`body`, `finish:*`) are global.
 */
function regionIdentity(item: EditableAsset, regionId: string, label: string) {
  if (!regionId.startsWith("slot:")) return "";
  return item.customModelId
    ? `model:${item.customModelId}`
    : `label:${label || regionId}`;
}

/** One shared value across objects, or "mixed" when they disagree (including
 *  set on some and unset on others). Undefined means uniformly unset. */
function uniformValue<T>(values: (T | undefined)[]): T | "mixed" | undefined {
  const first = values[0];
  return values.every((v) => v === first) ? first : "mixed";
}

type RegionEntry = {
  id: string;
  label: string;
  /** Editable items this region can be applied to in bulk. */
  itemIds: string[];
};

/**
 * Visual material editor for the current selection. Region choices come only
 * from the renderer-reported `materialRegions` map — options are never
 * fabricated — while saved overrides for regions that are no longer available
 * stay visible read-only so they can be removed instead of silently rebound.
 * Every control dispatches exactly one atomic editor command.
 */
export function MaterialFields({
  editor,
  items,
  materialRegions = {},
  mode,
  partId,
  partLabel,
  disabled = false,
}: {
  editor: Editor;
  /** Everything currently selected; notes are skipped with an explicit
   *  count rather than silently ignored. */
  items: readonly Item[];
  materialRegions?: MaterialRegionMap;
  mode: "2d" | "3d";
  /** Exact selected robot part; omitted for whole-asset editing. */
  partId?: string;
  partLabel?: string;
  disabled?: boolean;
}) {
  const candidates = items.filter((item): item is EditableAsset =>
    partId === undefined
      ? item.kind === "vehicle" || item.kind === "component"
      : item.kind === "component",
  );
  const skippedNotes = items.length - candidates.length;
  const editable = candidates.filter((item) => !item.locked);
  const skippedLocked = candidates.length - editable.length;
  const gesturing = editor.isGesturing || disabled;

  const ownMaterials = (item: EditableAsset): AssetMaterials | undefined =>
    partId === undefined
      ? item.materials
      : item.kind === "component"
        ? item.partMaterials?.[partId]
        : undefined;
  const reportedRegions = (item: EditableAsset) =>
    (materialRegions[item.id] ?? []).filter(
      (region) => region.partId === partId,
    );
  const overriddenParts =
    partId === undefined
      ? editable.reduce(
          (count, item) =>
            count +
            (item.kind === "component"
              ? Object.keys(item.partMaterials ?? {}).length
              : 0),
          0,
        )
      : 0;
  const byId = new Map(editable.map((item) => [item.id, item]));
  // Union of renderer-reported regions across the editable selection, keyed
  // so slot regions of different models never merge. Coverage counts keep
  // bulk edits honest about the objects a region applies to.
  const regionIndex = new Map<string, RegionEntry>();
  for (const item of editable) {
    const seen = new Set<string>();
    for (const region of reportedRegions(item)) {
      if (!region?.id || seen.has(region.id)) continue;
      seen.add(region.id);
      const label = region.label || region.id;
      const key = `${partId === undefined ? "" : partId + "\u0000"}${region.id}\u0000${regionIdentity(item, region.id, label)}`;
      const entry = regionIndex.get(key);
      if (entry) entry.itemIds.push(item.id);
      else regionIndex.set(key, { id: region.id, label, itemIds: [item.id] });
    }
  }

  const savedCounts = new Map<string, number>();
  for (const item of editable)
    for (const key of Object.keys(ownMaterials(item) ?? {}))
      savedCounts.set(key, (savedCounts.get(key) ?? 0) + 1);
  const unavailable = new Map<string, string[]>();
  for (const item of editable) {
    const available = new Set(reportedRegions(item).map((region) => region.id));
    for (const id of Object.keys(ownMaterials(item) ?? {})) {
      if (available.has(id)) continue;
      const ids = unavailable.get(id) ?? [];
      ids.push(item.id);
      unavailable.set(id, ids);
    }
  }

  // A stored choice that vanished from the reported list falls back to the
  // explicit choose state — a stale region is never rebound to new slots.
  // A single-region selection starts on that region; bulk edits always ask.
  const [chosenKey, setChosenKey] = useState("");
  const onlyKey =
    editable.length === 1 && regionIndex.size === 1
      ? (regionIndex.keys().next().value ?? "")
      : "";
  const key = regionIndex.has(chosenKey) ? chosenKey : onlyKey;
  const entry = key ? regionIndex.get(key)! : undefined;
  const atCapacity =
    entry?.itemIds.filter((id) => {
      const item = byId.get(id)!;
      const materials = ownMaterials(item);
      const partRegionCount =
        item.kind === "component"
          ? Object.values(item.partMaterials ?? {}).reduce(
              (sum, regions) => sum + Object.keys(regions ?? {}).length,
              0,
            )
          : 0;
      return (
        !materials?.[entry.id] &&
        (Object.keys(materials ?? {}).length >= MAX_MATERIAL_REGIONS ||
          (partId !== undefined &&
            partRegionCount >= MAX_PART_MATERIAL_REGIONS))
      );
    }).length ?? 0;
  const blocked = gesturing || (!!entry && atCapacity === entry.itemIds.length);

  const overrides = entry
    ? entry.itemIds.map((id) => ownMaterials(byId.get(id)!)?.[entry.id])
    : [];
  const preset = uniformValue(overrides.map((o) => o?.preset));
  const finish = uniformValue(overrides.map((o) => o?.finish));
  const color = uniformValue(overrides.map((o) => o?.color));
  const anyColor = overrides.some((o) => o?.color);
  const anyOverride = savedCounts.size > 0 || overriddenParts > 0;
  const inherited =
    partId !== undefined && entry && editable.length === 1
      ? editable[0].materials?.[entry.id]
      : undefined;
  const inheritedPreset = MATERIAL_PRESETS.find(
    (preset) => preset.id === inherited?.preset,
  )?.label;
  const inheritedFinish = SURFACE_FINISHES.find(
    (finish) => finish.id === inherited?.finish,
  )?.label;

  const [colorDraft, setColorDraft] = useState<string | null>(null);
  useEffect(
    () => setColorDraft(null),
    [
      color,
      key,
      partId,
      inherited?.color,
      editor.project.id,
      editor.selectedIds,
    ],
  );
  const shownColor =
    colorDraft ??
    (color && color !== "mixed" ? color : (inherited?.color ?? DEFAULT_COLOR));

  if (!candidates.length) return null;
  if (partId !== undefined && candidates.length !== 1) return null;

  if (mode === "2d") {
    const saved =
      anyOverride ||
      candidates.some(
        (item) => ownMaterials(item) && Object.keys(ownMaterials(item)!).length,
      );
    return (
      <div className="material-fields">
        <div className="section-title">
          {partId === undefined
            ? "3D materials"
            : `${partLabel ?? "Part"} materials`}
        </div>
        <p className="hint">
          {saved
            ? "This asset has saved 3D materials. Open the 3D workspace to edit paint, metal, plastic, rubber and glass finishes."
            : "Paint, metal, plastic, rubber and glass finishes are applied in the 3D workspace."}
        </p>
      </div>
    );
  }

  const apply = (patch: Partial<MaterialOverride> | undefined) => {
    if (!entry || gesturing) return;
    if (partId !== undefined) {
      editor.dispatch({
        type: "setPartMaterial",
        id: entry.itemIds[0],
        partId,
        region: entry.id,
        patch,
      });
    } else {
      editor.dispatch({
        type: "setMaterial",
        ids: entry.itemIds,
        region: entry.id,
        patch,
      });
    }
  };
  const removeSaved = (savedRegion: string) => {
    const ids = unavailable.get(savedRegion) ?? [];
    if (!ids.length || gesturing) return;
    if (partId !== undefined) {
      editor.dispatch({
        type: "setPartMaterial",
        id: ids[0],
        partId,
        region: savedRegion,
        patch: undefined,
      });
    } else {
      editor.dispatch({
        type: "setMaterial",
        ids,
        region: savedRegion,
        patch: undefined,
      });
    }
  };
  const resetAll = () => {
    if (gesturing) return;
    if (partId !== undefined && editable.length === 1) {
      editor.dispatch({
        type: "resetPartMaterials",
        id: editable[0].id,
        partId,
      });
    } else if (partId === undefined) {
      editor.dispatch({
        type: "resetMaterials",
        ids: editable.map((item) => item.id),
      });
    }
  };

  return (
    <div className="material-fields">
      <div className="section-title">
        {partId === undefined
          ? "3D materials"
          : `${partLabel ?? "Part"} materials`}
      </div>
      <p className="hint">
        {partId !== undefined
          ? "Only this part is edited. Unset fields inherit the whole asset; other parts and physical settings stay unchanged."
          : editable.length <= 1
            ? "Saved visual materials on this asset. The 2D layout color further below stays separate."
            : `Saved visual materials across ${editable.length} objects. The 2D layout color further below stays separate.`}
      </p>
      {overriddenParts > 0 && (
        <p className="hint">
          {overriddenParts}{" "}
          {overriddenParts === 1 ? "part has its" : "parts have their"} own
          overrides. Asset edits preserve them; Reset all materials clears them.
        </p>
      )}
      {editor.project.visualStyle === "cad" && (
        <p className="material-style-note" role="status">
          CAD style shows neutral materials and edges. Saved material choices
          are kept and show their finishes in Realistic style.
        </p>
      )}
      {editor.project.visualStyle === "stylized" && (
        <p className="material-style-note" role="status">
          Stylized view shades simplified and matte. Saved material choices are
          kept and show their finishes in Realistic style.
        </p>
      )}
      {skippedNotes > 0 && (
        <p className="material-skip" role="status">
          {skippedNotes === 1
            ? "1 note was skipped — notes do not take materials."
            : `${skippedNotes} notes were skipped — notes do not take materials.`}
        </p>
      )}
      {skippedLocked > 0 && (
        <p className="material-skip" role="status">
          {skippedLocked === 1
            ? "1 locked object was skipped — unlock it to edit materials."
            : `${skippedLocked} locked objects were skipped — unlock them to edit materials.`}
        </p>
      )}
      {editable.length > 0 && regionIndex.size > 0 && (
        <label className="field-label">
          Material region
          <select
            aria-label="Material region"
            value={key}
            disabled={gesturing}
            onChange={(e) => setChosenKey(e.target.value)}
          >
            <option value="" disabled>
              Choose a region…
            </option>
            {[...regionIndex].map(([optionKey, region]) => (
              <option key={optionKey} value={optionKey}>
                {editable.length > 1 && region.itemIds.length < editable.length
                  ? `${region.label} · ${region.itemIds.length} of ${editable.length}`
                  : region.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {editable.length > 0 && regionIndex.size === 0 && (
        <p className="hint">
          No editable material regions are reported for this selection yet.
        </p>
      )}
      {atCapacity > 0 && (
        <p className="material-skip" role="status">
          {atCapacity} selected {atCapacity === 1 ? "target is" : "targets are"}{" "}
          at the material override limit. Remove an unused override before
          adding another.
        </p>
      )}
      {entry && (
        <div className="material-controls">
          <label className="field-label">
            Material
            <select
              aria-label="Material preset"
              value={preset === "mixed" ? MIXED : (preset ?? "")}
              disabled={blocked}
              onChange={(e) => {
                const value = e.target.value;
                if (value === MIXED) return;
                apply(
                  value
                    ? { preset: value as MaterialPreset }
                    : { preset: undefined },
                );
              }}
            >
              {preset === "mixed" && (
                <option value={MIXED} disabled>
                  Mixed values…
                </option>
              )}
              <option value="">
                {partId === undefined
                  ? "Original"
                  : `Inherit asset${inheritedPreset ? ": " + inheritedPreset : " (Original)"}`}
              </option>
              {MATERIAL_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Finish
            <select
              aria-label="Surface finish"
              value={finish === "mixed" ? MIXED : (finish ?? "")}
              disabled={blocked}
              onChange={(e) => {
                const value = e.target.value;
                if (value === MIXED) return;
                apply(
                  value
                    ? { finish: value as SurfaceFinish }
                    : { finish: undefined },
                );
              }}
            >
              {finish === "mixed" && (
                <option value={MIXED} disabled>
                  Mixed finishes…
                </option>
              )}
              <option value="">
                {partId === undefined
                  ? "Default"
                  : `Inherit asset${inheritedFinish ? ": " + inheritedFinish : " (Default)"}`}
              </option>
              {SURFACE_FINISHES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div className="material-color">
            <label className="field-label">
              Color
              <span className="material-color-controls">
                <input
                  type="color"
                  aria-label="Material color"
                  value={shownColor}
                  disabled={blocked}
                  onChange={(e) => setColorDraft(e.target.value)}
                  onBlur={() => {
                    if (colorDraft === null) return;
                    const next = normalizeHex(colorDraft);
                    if (next && next !== color) apply({ color: next });
                    setColorDraft(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setColorDraft(null);
                  }}
                />
                <button
                  type="button"
                  aria-label={
                    partId === undefined
                      ? "Reset material color to default"
                      : "Inherit asset color"
                  }
                  disabled={gesturing || (!anyColor && color !== "mixed")}
                  onClick={() => apply({ color: undefined })}
                >
                  {partId === undefined ? "Default" : "Inherit"}
                </button>
              </span>
            </label>
            {color === "mixed" && (
              <p className="material-mixed">
                Mixed colors across the selection.
              </p>
            )}
            {color !== "mixed" && !color && (
              <p className="material-mixed">
                {partId === undefined ? (
                  <>Using the material&rsquo;s default color.</>
                ) : (
                  "Using the asset's inherited color."
                )}
              </p>
            )}
          </div>
          <div className="item-actions">
            <button
              type="button"
              disabled={gesturing}
              onClick={() => apply(undefined)}
            >
              <RotateCcw size={14} />{" "}
              {partId === undefined ? "Reset region" : "Inherit asset region"}
            </button>
          </div>
        </div>
      )}
      {anyOverride && (
        <div className="item-actions">
          <button type="button" disabled={gesturing} onClick={resetAll}>
            <RotateCcw size={14} />{" "}
            {partId === undefined
              ? "Reset all materials"
              : "Reset part materials"}
          </button>
        </div>
      )}
      {[...unavailable].map(([id, ids]) => (
        <div className="material-saved-region" key={id}>
          <span>{describeRegion(id)}</span>
          <span className="material-saved-note">
            Not available on the current model
            {editable.length > 1
              ? ` · saved on ${ids.length} of ${editable.length}`
              : ""}
          </span>
          <button
            type="button"
            aria-label={`Remove saved material ${describeRegion(id)}`}
            disabled={gesturing}
            onClick={() => removeSaved(id)}
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
