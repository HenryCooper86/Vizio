import { AlertTriangle, Trash2 } from "lucide-react";
import { NumberField, TextField } from "../components/Fields";
import { BEHAVIOR_LIMITS, BLOCK_SPECS } from "./model";
import type { BehaviorBlock, BehaviorDiagnostic, BehaviorModel } from "./types";

/**
 * Authoring surface for one selected block: identity, declared unit label,
 * watch flag, every catalog parameter of its kind (real specs only — no
 * duplicated catalog), its live connections with keyboard-reachable wire
 * removal, and the diagnostics that name this block.
 */
export function BlockInspector({
  block,
  model,
  locked,
  diagnostics,
  onPatch,
  onRemove,
  onRemoveWire,
}: {
  block: BehaviorBlock;
  model: BehaviorModel;
  locked: boolean;
  diagnostics: BehaviorDiagnostic[];
  onPatch: (patch: Partial<BehaviorBlock>) => void;
  onRemove: () => void;
  onRemoveWire: (wireId: string) => void;
}) {
  const spec = BLOCK_SPECS[block.kind];
  const nameOf = (id: string) => model.blocks.find((b) => b.id === id)?.name;
  const incoming = model.wires.filter((wire) => wire.target === block.id);
  const outgoing = model.wires.filter((wire) => wire.source === block.id);
  const blockDiagnostics = diagnostics.filter(
    (diagnostic) => diagnostic.blockId === block.id,
  );

  return (
    <div className="behavior-inspector">
      <div className="behavior-inspector-head">
        <div className="section-title">
          <span>{spec.name} block</span>
        </div>
        <button
          className="behavior-icon-button danger"
          onClick={onRemove}
          disabled={locked}
          aria-label={`Delete ${block.name} and its wires`}
        >
          <Trash2 size={13} aria-hidden />
          Delete block
        </button>
      </div>
      <p className="behavior-hint">{spec.help}</p>
      <label className="field-label behavior-field">
        <span>Name</span>
        <TextField
          value={block.name}
          onCommit={(name) => onPatch({ name })}
          label={`Name of ${block.name}`}
          maxLength={80}
          disabled={locked}
        />
      </label>
      <div className="behavior-grid2">
        {spec.parameters.map((parameter) =>
          parameter.choices ? (
            <label className="field-label behavior-field" key={parameter.key}>
              <span>{parameter.label}</span>
              <select
                value={String(block.params[parameter.key])}
                disabled={locked}
                onChange={(event) =>
                  onPatch({
                    params: {
                      ...block.params,
                      [parameter.key]: Number(event.target.value),
                    },
                  })
                }
                aria-label={`${parameter.label} of ${block.name}`}
              >
                {parameter.choices.map((choice) => (
                  <option key={choice} value={choice}>
                    {choice === -1 ? "−1" : String(choice)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="field-label behavior-field" key={parameter.key}>
              <span>{parameter.label}</span>
              <NumberField
                value={block.params[parameter.key]}
                onCommit={(value) =>
                  onPatch({
                    params: { ...block.params, [parameter.key]: value },
                  })
                }
                label={`${parameter.label} of ${block.name}`}
                disabled={locked}
                min={parameter.min}
                max={parameter.max}
                precision="exact"
              />
            </label>
          ),
        )}
        <label className="field-label behavior-field">
          <span>Unit label</span>
          <TextField
            value={block.unit ?? ""}
            onCommit={(unit) =>
              onPatch({ unit: unit.trim() ? unit : undefined })
            }
            label={`Unit label of ${block.name}`}
            maxLength={24}
            disabled={locked}
          />
        </label>
      </div>
      <label className="behavior-check">
        <input
          type="checkbox"
          checked={block.watch}
          disabled={locked}
          onChange={(event) => onPatch({ watch: event.target.checked })}
        />
        Watch this signal (logged in results; at most {BEHAVIOR_LIMITS.signals}{" "}
        logged signals per run)
      </label>

      {blockDiagnostics.length > 0 && (
        <div>
          {blockDiagnostics.map((diagnostic, index) => (
            <p className="behavior-diagnostic" key={index} role="status">
              <AlertTriangle size={13} aria-hidden />
              <span>{diagnostic.message}</span>
            </p>
          ))}
        </div>
      )}

      {(incoming.length > 0 || outgoing.length > 0) && (
        <div>
          <div className="section-title">
            <span>Connections</span>
          </div>
          {incoming.map((wire) => (
            <div className="behavior-wire-row" key={wire.id}>
              <span>
                {wire.input} ← {nameOf(wire.source) ?? "a removed block"}
              </span>
              <button
                className="behavior-icon-button danger"
                onClick={() => onRemoveWire(wire.id)}
                disabled={locked}
                aria-label={`Remove wire from ${nameOf(wire.source) ?? "removed block"} to ${block.name} ${wire.input}`}
              >
                Remove
              </button>
            </div>
          ))}
          {outgoing.map((wire) => (
            <div className="behavior-wire-row" key={wire.id}>
              <span>
                output → {nameOf(wire.target) ?? "a removed block"} ·{" "}
                {wire.input}
              </span>
              <button
                className="behavior-icon-button danger"
                onClick={() => onRemoveWire(wire.id)}
                disabled={locked}
                aria-label={`Remove wire from ${block.name} to ${nameOf(wire.target) ?? "removed block"}`}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
