import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { MOUNTS, MOUNT_ACCEPT_CHOICES, type MountPoint } from "../assets/interactions";
import { modelMeta } from "../assets/modelStore";
import type { ComponentAsset } from "../model/types";

/**
 * Per-platform mount editor for uploaded GLB platforms. Positions are in the
 * normalized 4.5 m envelope (x width, y height, z length, forward −z); 2D
 * anchors derive from the pose so both workspaces agree. Edits are device
 * library metadata: every project using this platform sees them, and items
 * bound to a removed mount surface as unresolved in prototype checks.
 */

const ENVELOPE: [number, number, number] = [1.9, 1.5, 4.5];

function anchorsFor(pose: { x: number; y: number; z: number }) {
  const [w, h, l] = ENVELOPE;
  return {
    top: {
      x: 50 + (pose.x / (w / 2)) * 50,
      y: 50 + (pose.z / (l / 2)) * 50,
    },
    side: {
      x: 50 - (pose.z / (l / 2)) * 50,
      y: 50 - (pose.y / (h / 2)) * 50,
    },
  };
}

function mount(
  id: string,
  label: string,
  accepts: ComponentAsset[],
  pose: { x: number; y: number; z: number },
): MountPoint {
  return {
    id,
    label,
    accepts,
    anchor: anchorsFor(pose),
    orientation: { top: 0, side: 0 },
    pose: { ...pose, rx: 0, ry: 0, rz: 0 },
  };
}

function acceptsPreset(mountPoint: MountPoint) {
  const match = MOUNT_ACCEPT_CHOICES.find((choice) =>
    choice.accepts.length === mountPoint.accepts.length &&
    mountPoint.accepts.every((asset) => choice.accepts.includes(asset)),
  );
  return match?.id ?? "custom";
}

export function PlatformMounts({
  modelId,
  onChange,
}: {
  modelId: string;
  onChange: (mounts: MountPoint[]) => void;
}) {
  const saved = modelMeta(modelId)?.mounts;
  const [draft, setDraft] = useState<MountPoint[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  // Once the saved layout catches up with a commit, drop the local draft.
  useEffect(() => {
    setDraft(null);
  }, [saved]);
  const mounts = useMemo(
    () => draft ?? saved ?? MOUNTS.custom.map((m) => ({ ...m })),
    [draft, saved],
  );
  const commit = (next: MountPoint[]) => {
    setDraft(next);
    onChange(next);
  };
  const update = (id: string, patch: (m: MountPoint) => MountPoint) =>
    commit(mounts.map((m) => (m.id === id ? patch(m) : m)));
  return (
    <div className="inspector-section platform-mounts">
      <button
        className="text-button platform-mounts-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        Platform mounts <span>{mounts.length}</span>
      </button>
      {expanded && (
        <>
          <p className="field-hint">
            Positions are meters in the platform's normalized envelope (x
            width, y height, z length; forward is −z). Applies to every
            concept using this platform on this device.
          </p>
          {mounts.map((m) => (
            <div className="mount-row" key={m.id}>
              <input
                aria-label={`Name of mount ${m.id}`}
                className="mount-name"
                value={m.label}
                maxLength={40}
                onChange={(e) =>
                  update(m.id, (entry) => ({ ...entry, label: e.target.value }))
                }
              />
              <select
                aria-label={`Accepted parts for mount ${m.id}`}
                value={acceptsPreset(m)}
                onChange={(e) => {
                  const choice = MOUNT_ACCEPT_CHOICES.find(
                    (c) => c.id === e.target.value,
                  );
                  if (choice)
                    update(m.id, (entry) => ({
                      ...entry,
                      accepts: [...choice.accepts],
                    }));
                }}
              >
                {MOUNT_ACCEPT_CHOICES.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
                {acceptsPreset(m) === "custom" && (
                  <option value="custom">Custom list</option>
                )}
              </select>
              {(["x", "y", "z"] as const).map((axis) => (
                <label key={axis} className="mount-axis">
                  <span>{axis}</span>
                  <input
                    type="number"
                    aria-label={`${axis} position of mount ${m.id}`}
                    value={m.pose[axis]}
                    step={0.1}
                    min={-10}
                    max={10}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (!Number.isFinite(value)) return;
                      update(m.id, (entry) => {
                        const pose = { ...entry.pose, [axis]: value };
                        return { ...entry, pose, anchor: anchorsFor(pose) };
                      });
                    }}
                  />
                </label>
              ))}
              <button
                className="icon-button"
                aria-label={`Delete mount ${m.label}`}
                onClick={() =>
                  commit(mounts.filter((entry) => entry.id !== m.id))
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <button
            className="text-button"
            onClick={() => {
              const id = `mount-${Date.now().toString(36)}`;
              const next = [
                ...mounts,
                mount(id, `Mount ${mounts.length + 1}`, [...MOUNT_ACCEPT_CHOICES[0].accepts], {
                  x: 0,
                  y: 1.2,
                  z: 0,
                }),
              ];
              commit(next);
            }}
          >
            <Plus size={14} /> Add mount
          </button>
        </>
      )}
    </div>
  );
}
