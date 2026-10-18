import { useState } from "react";
import { Trash2 } from "lucide-react";
import { NumberField, TextField } from "../components/Fields";
import { BEHAVIOR_LIMITS } from "./model";
import type { BehaviorModel } from "./types";

/**
 * Model management: pick or create models (empty, first-order response, PI
 * feedback example), delete one without touching its saved runs, and edit
 * the active model's identity plus its solver settings. The whole-number
 * step/stop rule is enforced by the shared schema, so a rejected edit is
 * reported verbatim instead of being silently coerced.
 */
export function ModelSettingsPanel({
  models,
  activeModel,
  locked,
  capReached,
  onSelect,
  onCreate,
  onDelete,
  updateModel,
}: {
  models: BehaviorModel[];
  activeModel: BehaviorModel | null;
  locked: boolean;
  capReached: boolean;
  onSelect: (modelId: string) => void;
  onCreate: (example: "empty" | "response" | "pi") => void;
  onDelete: (modelId: string) => void;
  updateModel: (change: (model: BehaviorModel) => BehaviorModel) => boolean;
}) {
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <div className="behavior-panel">
      <div className="section-title">
        <span>
          Models ({models.length}/{BEHAVIOR_LIMITS.models})
        </span>
      </div>
      {models.length === 0 ? (
        <p className="behavior-empty">
          No behavior models yet. Create one below — the examples arrive fully
          wired and ready to run.
        </p>
      ) : (
        models.map((model) => (
          <div
            className={`behavior-run-row${model.id === activeModel?.id ? " current" : ""}`}
            key={model.id}
          >
            <div className="behavior-run-row-info">
              <button
                onClick={() => onSelect(model.id)}
                disabled={locked}
                aria-current={model.id === activeModel?.id}
                style={{ fontWeight: 600, textAlign: "left" }}
              >
                {model.name}
              </button>
              <small>
                {model.blocks.length} blocks · {model.wires.length} wires ·{" "}
                {model.scenarios.length} scenarios
              </small>
            </div>
            {confirmDelete === model.id ? (
              <div className="behavior-run-row-actions">
                <button
                  className="behavior-icon-button danger"
                  onClick={() => {
                    onDelete(model.id);
                    setConfirmDelete(null);
                  }}
                  disabled={locked}
                >
                  <Trash2 size={13} aria-hidden />
                  Really delete
                </button>
                <button
                  className="behavior-icon-button"
                  onClick={() => setConfirmDelete(null)}
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                className="behavior-icon-button danger"
                onClick={() => setConfirmDelete(model.id)}
                disabled={locked}
                aria-label={`Delete model ${model.name}`}
              >
                <Trash2 size={13} aria-hidden />
                Delete
              </button>
            )}
          </div>
        ))
      )}

      <div className="behavior-row">
        <button
          className="behavior-icon-button"
          onClick={() => onCreate("empty")}
          disabled={locked || capReached}
        >
          New empty model
        </button>
        <button
          className="behavior-icon-button"
          onClick={() => onCreate("response")}
          disabled={locked || capReached}
        >
          First-order response example
        </button>
        <button
          className="behavior-icon-button"
          onClick={() => onCreate("pi")}
          disabled={locked || capReached}
        >
          PI feedback loop example
        </button>
      </div>
      {capReached && (
        <p className="behavior-hint">
          A project holds at most {BEHAVIOR_LIMITS.models} behavior models.
          Delete one to add another.
        </p>
      )}

      {activeModel && (
        <>
          <div className="section-title">
            <span>Model settings</span>
          </div>
          <label className="field-label behavior-field">
            <span>Name</span>
            <TextField
              value={activeModel.name}
              onCommit={(name) => updateModel((model) => ({ ...model, name }))}
              label="Model name"
              maxLength={80}
              disabled={locked}
            />
          </label>
          <label className="field-label behavior-field">
            <span>Description / assumptions</span>
            <TextField
              value={activeModel.description}
              onCommit={(description) =>
                updateModel((model) => ({ ...model, description }))
              }
              label="Model description and assumptions"
              multiline
              maxLength={2000}
              disabled={locked}
            />
          </label>
          <div className="behavior-grid2">
            <label className="field-label behavior-field">
              <span>Solver</span>
              <select
                className="behavior-select"
                value={activeModel.solver}
                disabled={locked}
                onChange={(event) =>
                  updateModel((model) => ({
                    ...model,
                    solver: event.target.value as BehaviorModel["solver"],
                  }))
                }
                aria-label="Solver"
              >
                <option value="euler">Euler (fixed step)</option>
                <option value="rk4">RK4 (fixed step)</option>
              </select>
            </label>
            <label className="field-label behavior-field">
              <span>Step size (s)</span>
              <NumberField
                value={activeModel.stepSize}
                onCommit={(stepSize) =>
                  updateModel((model) => ({ ...model, stepSize }))
                }
                label="Step size in seconds"
                disabled={locked}
                min={0.0001}
                max={10}
                step={0.0001}
                precision="exact"
              />
            </label>
            <label className="field-label behavior-field">
              <span>Stop time (s)</span>
              <NumberField
                value={activeModel.stopTime}
                onCommit={(stopTime) =>
                  updateModel((model) => ({ ...model, stopTime }))
                }
                label="Stop time in seconds"
                disabled={locked}
                min={0.0001}
                max={3600}
                step={0.01}
                precision="exact"
              />
            </label>
          </div>
          <p className="behavior-hint">
            Stop time must be a whole multiple of the step size, with at most{" "}
            {BEHAVIOR_LIMITS.samples - 1} steps per run. Deleting a model keeps
            its saved runs — they stay inspectable and exportable under Saved
            runs in Results.
          </p>
        </>
      )}
    </div>
  );
}
