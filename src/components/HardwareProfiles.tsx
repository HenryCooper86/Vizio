import { useEffect, useRef, useState } from "react";
import { BatteryCharging, Box, Trash2 } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { ComponentItem, VehicleItem } from "../model/types";
import type { HardwareProfile, PhysicalProfile } from "../model/prototyping";
import { TextField } from "./Fields";
import "./budgets.css";

/**
 * Hardware and physical profiles hold only what the user actually supplied:
 * blank means unknown, never a catalog guess. Clearing a number commits
 * "unknown"; Escape cancels the edit. Every change dispatches the shared
 * profile commands, which validate against the schema and respect locks.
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
}: {
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  min: number;
  max: number;
  step?: number;
  placeholder: string;
  disabled?: boolean;
}) {
  const formatted = value === undefined ? "" : String(Number(value.toFixed(3)));
  const [draft, setDraft] = useState(formatted);
  const edited = useRef(false);
  const cancelled = useRef(false);
  useEffect(() => {
    setDraft(formatted);
    edited.current = false;
  }, [value, formatted]);
  return (
    <input
      type="number"
      aria-label={label}
      title={`${label} — blank means unknown`}
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        edited.current = true;
        setDraft(e.target.value);
      }}
      onBlur={() => {
        if (edited.current && !cancelled.current) {
          if (draft.trim() === "") {
            if (value !== undefined) onCommit(undefined);
          } else {
            const n = Number(draft);
            if (Number.isFinite(n)) {
              const clamped = Math.min(max, Math.max(min, n));
              if (clamped !== value) onCommit(clamped);
            }
          }
        }
        cancelled.current = false;
        edited.current = false;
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
  const locked = item.locked || disabled;
  const set = (patch: Partial<PhysicalProfile>) =>
    editor.dispatch({
      type: "setPhysicalProfile",
      id: item.id,
      profile: { ...profile, body: profile?.body ?? "fixed", ...patch },
    });
  return (
    <div className="profile-panel">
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
      <div className="field-grid">
        <label className="number-field">
          <span>Mass (kg)</span>
          <OptionalNumberField
            label="Total mass in kilograms"
            value={profile?.massKg}
            min={0.01}
            max={1e9}
            step={0.1}
            placeholder="unknown"
            disabled={locked}
            onCommit={(massKg) => set({ massKg })}
          />
        </label>
        <label className="number-field">
          <span>Friction</span>
          <OptionalNumberField
            label="Friction coefficient"
            value={profile?.friction}
            min={0}
            max={2}
            step={0.05}
            placeholder="default 0.5"
            disabled={locked}
            onCommit={(friction) => set({ friction })}
          />
        </label>
        <label className="number-field">
          <span>Restitution</span>
          <OptionalNumberField
            label="Restitution coefficient"
            value={profile?.restitution}
            min={0}
            max={1}
            step={0.05}
            placeholder="default 0"
            disabled={locked}
            onCommit={(restitution) => set({ restitution })}
          />
        </label>
      </div>
      <p className="hint">
        Mass is the whole rigid body, including anything mounted to it. Friction
        and restitution are optional — the physics panel discloses the
        simulation defaults of 0.5 and 0.
      </p>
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
          onClick={() =>
            editor.dispatch({
              type: "setPhysicalProfile",
              id: item.id,
              profile: undefined,
            })
          }
        >
          <Trash2 size={14} /> Clear physical profile
        </button>
      )}
    </div>
  );
}
