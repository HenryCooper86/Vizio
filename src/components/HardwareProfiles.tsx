import { useEffect, useRef, useState } from "react";
import { BatteryCharging, Box, Trash2 } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { ComponentItem, VehicleItem } from "../model/types";
import type { HardwareProfile, PhysicalProfile } from "../model/prototyping";
import {
  MAX_PHYSICAL_MASS_KG,
  isSupportedPhysicalMass,
  PHYSICAL_MATERIAL_PRESETS,
  resolvePhysicalProfile,
  type PhysicalMaterialId,
} from "../model/physicalMaterials";
import { TextField } from "./Fields";
import "./budgets.css";

/**
 * Hardware profiles hold only user-supplied values. Physical inputs can
 * explicitly inherit illustrative presets; a blank override never becomes
 * a measurement. Clearing a number removes the override; Escape cancels.
 * Shared profile commands validate commits and respect locks.
 */

function OptionalNumberField({
  value,
  onCommit,
  label,
  min,
  max,
  step,
  placeholder,
  disabled = false,
  precision = 3,
  strict = false,
  onInvalid,
  blankMeaning = "unknown",
}: {
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  min: number;
  max: number;
  step?: number;
  placeholder: string;
  disabled?: boolean;
  precision?: number | "exact";
  strict?: boolean;
  onInvalid?: () => void;
  blankMeaning?: string;
}) {
  const formatted = value === undefined ? "" :
    precision === "exact" ? String(value) : String(Number(value.toFixed(precision)));
  const [draft, setDraft] = useState(formatted);
  const edited = useRef(false);
  const cancelled = useRef(false);
  const badInput = useRef(false);
  useEffect(() => {
    setDraft(formatted);
    edited.current = false;
    badInput.current = false;
  }, [value, formatted]);
  return (
    <input
      type="number"
      aria-label={label}
      title={`${label} — blank means ${blankMeaning}`}
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        edited.current = true;
        badInput.current = e.currentTarget.validity.badInput;
        setDraft(e.target.value);
      }}
      onBlur={(event) => {
        if (!cancelled.current && strict && (badInput.current || event.currentTarget.validity.badInput)) {
          onInvalid?.();
        } else if (edited.current && !cancelled.current) {
          if (draft.trim() === "") {
            if (value !== undefined) onCommit(undefined);
          } else {
            const n = Number(draft);
            if (strict && (!Number.isFinite(n) || n < min || n > max)) {
              onInvalid?.();
            } else if (Number.isFinite(n)) {
              const clamped = strict ? n : Math.min(max, Math.max(min, n));
              if (clamped !== value) onCommit(clamped);
            }
          }
        }
        cancelled.current = false;
        edited.current = false;
        badInput.current = false;
        setDraft(formatted);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          cancelled.current = true;
          setDraft(formatted);
          e.currentTarget.blur();
          e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus();
        }
      }}
    />
  );
}

export function HardwareProfileFields({
  editor,
  item,
  disabled = false,
}: {
  editor: Editor;
  item: ComponentItem;
  disabled?: boolean;
}) {
  const profile = item.hardware;
  const locked = item.locked || disabled;
  const set = (patch: Partial<HardwareProfile>) =>
    editor.dispatch({
      type: "setHardwareProfile",
      id: item.id,
      profile: { ...profile, ...patch },
    });
  return (
    <div className="profile-panel">
      <div className="section-title">
        <BatteryCharging size={14} /> Hardware profile
      </div>
      <p className="hint">
        Unknown until entered — Vizio never infers specs from the catalog.
      </p>
      <div className="field-grid">
        <label className="number-field">
          <span>Power (W)</span>
          <OptionalNumberField
            label="Power draw in watts"
            value={profile?.powerW}
            min={0}
            max={1e9}
            step={0.1}
            placeholder="unknown"
            disabled={locked}
            onCommit={(powerW) => set({ powerW })}
          />
        </label>
        <label className="number-field">
          <span>Battery (Wh)</span>
          <OptionalNumberField
            label="Battery capacity in watt-hours"
            value={profile?.batteryWh}
            min={0}
            max={1e9}
            step={0.1}
            placeholder="unknown"
            disabled={locked}
            onCommit={(batteryWh) => set({ batteryWh })}
          />
        </label>
        <label className="number-field">
          <span>Usable (%)</span>
          <OptionalNumberField
            label="Usable battery percent"
            value={profile?.usableBatteryPercent}
            min={0}
            max={100}
            step={1}
            placeholder="assumed 100"
            disabled={locked}
            onCommit={(usableBatteryPercent) => set({ usableBatteryPercent })}
          />
        </label>
        <label className="number-field">
          <span>Data (Mbps)</span>
          <OptionalNumberField
            label="Data rate in megabits per second"
            value={profile?.dataRateMbps}
            min={0}
            max={1e9}
            step={1}
            placeholder="unknown"
            disabled={locked}
            onCommit={(dataRateMbps) => set({ dataRateMbps })}
          />
        </label>
        <label className="number-field">
          <span>Link cap (Mbps)</span>
          <OptionalNumberField
            label="Link capacity in megabits per second"
            value={profile?.linkCapacityMbps}
            min={0}
            max={1e9}
            step={1}
            placeholder="unknown"
            disabled={locked}
            onCommit={(linkCapacityMbps) => set({ linkCapacityMbps })}
          />
        </label>
        <label className="number-field">
          <span>Storage (GB)</span>
          <OptionalNumberField
            label="Storage in gigabytes"
            value={profile?.storageGB}
            min={0}
            max={1e9}
            step={1}
            placeholder="unknown"
            disabled={locked}
            onCommit={(storageGB) => set({ storageGB })}
          />
        </label>
      </div>
      <label className="field-label">
        Source / evidence
        <TextField
          label="Hardware source or evidence"
          value={profile?.source ?? ""}
          maxLength={1000}
          disabled={locked}
          onCommit={(source) => set({ source: source || undefined })}
        />
      </label>
    </div>
  );
}

export function PhysicalProfileFields({
  editor,
  item,
  disabled = false,
}: {
  editor: Editor;
  item: ComponentItem | VehicleItem;
  disabled?: boolean;
}) {
  const profile = item.physical;
  const resolved = resolvePhysicalProfile(profile);
  const locked = item.locked || disabled || editor.isGesturing;
  const [error, setError] = useState("");
  useEffect(() => setError(""), [editor.project.id, item.id]);
  const set = (patch: Partial<PhysicalProfile>) => {
    setError("");
    editor.dispatch({
      type: "setPhysicalProfile",
      id: item.id,
      profile: { ...profile, body: profile?.body ?? "fixed", ...patch },
    });
  };
  const contactPlaceholder = (value: number | undefined, fallback: number) =>
    value === undefined ? `simulation default ${fallback}` : `preset ${value}`;
  const invalidMass = resolved.massKg !== undefined && !isSupportedPhysicalMass(resolved.massKg);
  const overrides = profile?.densityKgM3 !== undefined ||
    profile?.friction !== undefined || profile?.restitution !== undefined;
  return (
    <div className="profile-panel" key={`${editor.project.id}:${item.id}`}>
      <div className="section-title">
        <Box size={14} /> Physical profile
      </div>
      <label className="field-label">
        Body
        <select
          aria-label="Rigid body type"
          value={profile?.body ?? ""}
          disabled={locked}
          onChange={(e) => {
            const body = e.target.value as PhysicalProfile["body"] | "";
            if (body) set({ body });
          }}
        >
          <option value="">Unspecified</option>
          <option value="fixed">Fixed</option>
          <option value="dynamic">Dynamic</option>
        </select>
      </label>
      <label className="field-label">
        Physical material preset
        <select
          aria-label="Physical material preset"
          value={profile?.materialPreset?.id ?? ""}
          disabled={locked}
          onChange={(e) => set({
            materialPreset: e.target.value
              ? { id: e.target.value as PhysicalMaterialId, version: 1 }
              : undefined,
          })}
        >
          <option value="">None — manual / simulation defaults</option>
          {PHYSICAL_MATERIAL_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>{preset.label}</option>
          ))}
        </select>
      </label>
      <p className="hint">
        Presets are illustrative bulk densities and contact tuning estimates,
        not measured material or contact-pair data. Appearance stays separate.
        Manual values take precedence; clear an override to inherit again.
      </p>
      <div className="field-grid physical-fields">
        <label className="number-field">
          <span>Total mass override (kg)</span>
          <OptionalNumberField
            label="Total mass in kilograms"
            value={profile?.massKg}
            min={Number.MIN_VALUE}
            max={MAX_PHYSICAL_MASS_KG}
            precision="exact"
            strict
            step={0.1}
            placeholder={resolved.massSource === "density-volume" ? "density estimate below" : "unknown"}
            disabled={locked}
            blankMeaning="use density × declared volume, or unknown"
            onInvalid={() => setError("Total mass must be positive and at most 1,000,000,000 kg.")}
            onCommit={(massKg) => set({ massKg })}
          />
        </label>
        <label className="number-field">
          <span>Density override (kg/m³)</span>
          <OptionalNumberField
            label="Density in kilograms per cubic meter"
            value={profile?.densityKgM3}
            min={Number.MIN_VALUE}
            max={1e6}
            precision="exact"
            strict
            step={1}
            placeholder={resolved.preset ? `preset ${resolved.preset.densityKgM3}` : "unknown"}
            disabled={locked}
            blankMeaning="use the selected preset, or unknown"
            onInvalid={() => setError("Density must be positive and at most 1,000,000 kg/m³.")}
            onCommit={(densityKgM3) => set({ densityKgM3 })}
          />
        </label>
        <label className="number-field">
          <span>Total material volume (m³)</span>
          <OptionalNumberField
            label="Total material volume in cubic meters"
            value={profile?.volumeM3}
            min={Number.MIN_VALUE}
            max={1e9}
            precision="exact"
            strict
            step={0.0001}
            placeholder="not inferred"
            disabled={locked}
            onInvalid={() => setError("Material volume must be positive and at most 1,000,000,000 m³.")}
            onCommit={(volumeM3) => set({ volumeM3 })}
          />
        </label>
        <label className="number-field">
          <span>Friction override</span>
          <OptionalNumberField
            label="Friction coefficient"
            value={profile?.friction}
            min={0}
            max={2}
            step={0.05}
            placeholder={contactPlaceholder(resolved.preset?.friction, 0.5)}
            disabled={locked}
            blankMeaning="use preset, then simulation default"
            onCommit={(friction) => set({ friction })}
          />
        </label>
        <label className="number-field">
          <span>Restitution override</span>
          <OptionalNumberField
            label="Restitution coefficient"
            value={profile?.restitution}
            min={0}
            max={1}
            step={0.05}
            placeholder={contactPlaceholder(resolved.preset?.restitution, 0)}
            disabled={locked}
            blankMeaning="use preset, then simulation default"
            onCommit={(restitution) => set({ restitution })}
          />
        </label>
      </div>
      {error && <p className="hint" role="alert">{error}</p>}
      <p className="hint" role="status">
        {invalidMass
          ? "The resolved total mass is outside the supported range for an unlocked Dynamic free root."
          : resolved.massSource === "declared"
            ? `Using declared total mass: ${resolved.massKg} kg. Density does not override it.`
            : resolved.massSource === "density-volume"
              ? `Estimated total mass: ${Number(resolved.massKg!.toPrecision(8))} kg from density × declared material volume.`
              : "Dynamic bodies need a declared total mass, or density and an explicitly entered material volume."}
      </p>
      <p className="hint">
        Total mass and material volume include everything mounted to this rigid
        body. Density estimation assumes one uniform bulk material; it never
        uses model dimensions or collider volume. Contact coefficients combine
        with the other surface, including the ground's simulation defaults.
      </p>
      {item.kind === "component" && item.mount && (
        <p className="hint">
          This component is mounted. Physics uses its free host's profile for the
          whole rigid compound; member masses and volumes are not added again.
        </p>
      )}
      {resolved.preset && (
        <button
          className="wide-button"
          disabled={locked || !overrides}
          onClick={() => set({ densityKgM3: undefined, friction: undefined, restitution: undefined })}
        >
          Use preset density and contact values
        </button>
      )}
      <label className="field-label">
        Source / evidence
        <TextField
          label="Physical source or evidence"
          value={profile?.source ?? ""}
          maxLength={1000}
          disabled={locked}
          onCommit={(source) => set({ source: source || undefined })}
        />
      </label>
      {profile && (
        <button
          className="danger-subtle wide-button"
          disabled={locked}
          onClick={() => editor.dispatch({
            type: "setPhysicalProfile", id: item.id, profile: undefined,
          })}
        >
          <Trash2 size={14} /> Clear physical profile
        </button>
      )}
    </div>
  );
}
