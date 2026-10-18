import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createId } from "../model/id";
import { NumberField, TextField } from "../components/Fields";
import { BEHAVIOR_LIMITS, BLOCK_SPECS } from "./model";
import type {
  BehaviorAssertion,
  BehaviorModel,
  BehaviorRequirement,
  BehaviorScenario,
} from "./types";

const parametersOf = (model: BehaviorModel, blockId?: string) => {
  const block = model.blocks.find((entry) => entry.id === blockId);
  return block ? BLOCK_SPECS[block.kind].parameters : [];
};

const uniqueName = (taken: string[], base: string) => {
  if (!taken.includes(base)) return base;
  let suffix = 2;
  while (taken.includes(`${base} ${suffix}`)) suffix++;
  return `${base} ${suffix}`;
};

/**
 * Named scenario authoring: parameter overrides drawn from the real catalog
 * keys of the chosen block, and time-window value-range assertions that may
 * target a block and link an existing project requirement. Block references
 * survive block deletion — the entry keeps its parameter with the block
 * cleared — and nothing is auto-invented or silently reconnected.
 */
export function ScenarioEditor({
  model,
  requirements,
  locked,
  updateModel,
}: {
  model: BehaviorModel;
  requirements: BehaviorRequirement[];
  locked: boolean;
  updateModel: (change: (model: BehaviorModel) => BehaviorModel) => boolean;
}) {
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (scenarioId && !model.scenarios.some((s) => s.id === scenarioId))
      setScenarioId(null);
  }, [model.scenarios, scenarioId]);

  const scenario =
    model.scenarios.find((entry) => entry.id === scenarioId) ??
    model.scenarios[0] ??
    null;

  const patchScenario = (
    change: (scenario: BehaviorScenario) => BehaviorScenario,
  ) => {
    if (!scenario) return;
    updateModel((current) => ({
      ...current,
      scenarios: current.scenarios.map((entry) =>
        entry.id === scenario.id ? change(entry) : entry,
      ),
    }));
  };

  const addScenario = () => {
    const created: BehaviorScenario = {
      id: createId(),
      name: uniqueName(
        model.scenarios.map((s) => s.name),
        "Scenario",
      ),
      overrides: [],
      assertions: [],
    };
    if (
      updateModel((current) => ({
        ...current,
        scenarios: [...current.scenarios, created],
      }))
    )
      setScenarioId(created.id);
  };

  const removeScenario = (id: string) => {
    if (
      updateModel((current) => ({
        ...current,
        scenarios: current.scenarios.filter((entry) => entry.id !== id),
      }))
    )
      setScenarioId(null);
  };

  const blockName = (blockId?: string) =>
    (blockId && model.blocks.find((block) => block.id === blockId)?.name) ||
    "(block removed)";

  const addOverride = () => {
    const host = model.blocks.find(
      (block) => BLOCK_SPECS[block.kind].parameters.length > 0,
    );
    if (!host) return;
    const parameter = BLOCK_SPECS[host.kind].parameters[0];
    patchScenario((entry) => ({
      ...entry,
      overrides: [
        ...entry.overrides,
        { blockId: host.id, param: parameter.key, value: parameter.initial },
      ],
    }));
  };

  const patchOverride = (
    index: number,
    change: (
      override: BehaviorScenario["overrides"][number],
    ) => BehaviorScenario["overrides"][number],
  ) =>
    patchScenario((entry) => ({
      ...entry,
      overrides: entry.overrides.map((override, position) =>
        position === index ? change(override) : override,
      ),
    }));

  /** Keeps an assertion editable only while it is internally consistent;
   * ordering violations are explained locally, not silently dispatched. */
  const patchAssertion = (
    index: number,
    change: (assertion: BehaviorAssertion) => BehaviorAssertion,
  ) => {
    if (!scenario) return;
    const next = scenario.assertions.map((assertion, position) =>
      position === index ? change(assertion) : assertion,
    );
    const broken = next[index];
    if (broken.start > broken.end) {
      setLocalError(
        `"${broken.name}": the window start must not exceed its end.`,
      );
      return;
    }
    if (broken.min > broken.max) {
      setLocalError(
        `"${broken.name}": the lower bound must not exceed the upper bound.`,
      );
      return;
    }
    if (broken.end > model.stopTime) {
      setLocalError(
        `"${broken.name}": the window ends after the model's stop time (${model.stopTime} s).`,
      );
      return;
    }
    setLocalError(null);
    patchScenario((entry) => ({ ...entry, assertions: next }));
  };

  const addAssertion = () => {
    const target =
      model.blocks.find((block) => block.kind === "scope") ??
      model.blocks.find((block) => block.watch);
    const created: BehaviorAssertion = {
      id: createId(),
      name: uniqueName(
        (scenario?.assertions ?? []).map((a) => a.name),
        "Check",
      ),
      blockId: target?.id,
      start: 0,
      end: model.stopTime,
      min: 0,
      max: 1,
    };
    patchScenario((entry) => ({
      ...entry,
      assertions: [...entry.assertions, created],
    }));
  };

  return (
    <div className="behavior-panel">
      <div className="section-title">
        <span>
          Scenarios ({model.scenarios.length}/{BEHAVIOR_LIMITS.scenarios})
        </span>
      </div>
      <div className="behavior-scenario-bar">
        <select
          className="behavior-select"
          value={scenario?.id ?? ""}
          onChange={(event) => {
            setLocalError(null);
            setScenarioId(event.target.value || null);
          }}
          disabled={locked || model.scenarios.length === 0}
          aria-label="Scenario to edit"
        >
          {model.scenarios.length === 0 && (
            <option value="">No scenarios</option>
          )}
          {model.scenarios.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
        <button
          className="behavior-icon-button"
          onClick={addScenario}
          disabled={
            locked || model.scenarios.length >= BEHAVIOR_LIMITS.scenarios
          }
        >
          <Plus size={13} aria-hidden />
          New scenario
        </button>
        {scenario &&
          (confirmDelete ? (
            <>
              <button
                className="behavior-icon-button danger"
                onClick={() => {
                  removeScenario(scenario.id);
                  setConfirmDelete(false);
                }}
                disabled={locked}
              >
                <Trash2 size={13} aria-hidden />
                Really delete
              </button>
              <button
                className="behavior-icon-button"
                onClick={() => setConfirmDelete(false)}
              >
                Keep
              </button>
            </>
          ) : (
            <button
              className="behavior-icon-button danger"
              onClick={() => setConfirmDelete(true)}
              disabled={locked}
              aria-label={`Delete scenario ${scenario.name}`}
            >
              <Trash2 size={13} aria-hidden />
              Delete
            </button>
          ))}
      </div>

      {!scenario ? (
        <p className="behavior-empty">
          Scenarios hold parameter overrides and requirement-linked range
          checks. Create one to author them.
        </p>
      ) : (
        <>
          <label className="field-label behavior-field">
            <span>Scenario name</span>
            <TextField
              value={scenario.name}
              onCommit={(name) =>
                patchScenario((entry) => ({ ...entry, name }))
              }
              label="Scenario name"
              maxLength={80}
              disabled={locked}
            />
          </label>

          <div className="section-title">
            <span>Parameter overrides ({scenario.overrides.length}/80)</span>
            <button
              className="behavior-icon-button"
              onClick={addOverride}
              disabled={locked}
            >
              <Plus size={13} aria-hidden />
              Add override
            </button>
          </div>
          {scenario.overrides.length === 0 && (
            <p className="behavior-hint">
              No overrides: the scenario runs the model exactly as authored.
            </p>
          )}
          {scenario.overrides.map((override, index) => {
            const parameters = parametersOf(model, override.blockId);
            const parameterKnown = parameters.some(
              (parameter) => parameter.key === override.param,
            );
            return (
              <div className="behavior-entry" key={index}>
                <div className="behavior-entry-fields">
                  <label className="field-label behavior-field">
                    <span>Block</span>
                    <select
                      value={override.blockId ?? ""}
                      disabled={locked}
                      onChange={(event) => {
                        const blockId = event.target.value || undefined;
                        const nextParameters = parametersOf(model, blockId);
                        patchOverride(index, (current) => ({
                          ...current,
                          blockId,
                          param: nextParameters.some(
                            (p) => p.key === current.param,
                          )
                            ? current.param
                            : (nextParameters[0]?.key ?? current.param),
                        }));
                      }}
                      aria-label={`Block of override ${index + 1}`}
                    >
                      {!override.blockId && (
                        <option value="">(block removed)</option>
                      )}
                      {model.blocks.map((block) => (
                        <option key={block.id} value={block.id}>
                          {block.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label behavior-field">
                    <span>Parameter</span>
                    {parameters.length === 0 ? (
                      <select disabled aria-label="Parameter">
                        <option>{override.param || "—"}</option>
                      </select>
                    ) : (
                      <select
                        value={parameterKnown ? override.param : ""}
                        disabled={locked}
                        onChange={(event) =>
                          patchOverride(index, (current) => ({
                            ...current,
                            param: event.target.value,
                          }))
                        }
                        aria-label={`Parameter of override ${index + 1}`}
                      >
                        {!parameterKnown && (
                          <option value="">{override.param} (kept)</option>
                        )}
                        {parameters.map((parameter) => (
                          <option key={parameter.key} value={parameter.key}>
                            {parameter.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                  <label className="field-label behavior-field">
                    <span>Value</span>
                    <NumberField
                      value={override.value}
                      onCommit={(value) =>
                        patchOverride(index, (current) => ({
                          ...current,
                          value,
                        }))
                      }
                      label={`Override value ${index + 1}`}
                      disabled={locked}
                      precision="exact"
                    />
                  </label>
                  <button
                    className="behavior-icon-button danger behavior-entry-remove"
                    onClick={() =>
                      patchScenario((entry) => ({
                        ...entry,
                        overrides: entry.overrides.filter(
                          (_, position) => position !== index,
                        ),
                      }))
                    }
                    disabled={locked}
                    aria-label={`Remove override ${index + 1}`}
                  >
                    <Trash2 size={13} aria-hidden />
                    Remove
                  </button>
                </div>
              </div>
            );
          })}

          <div className="section-title">
            <span>
              Assertions ({scenario.assertions.length}/
              {BEHAVIOR_LIMITS.assertions})
            </span>
            <button
              className="behavior-icon-button"
              onClick={addAssertion}
              disabled={
                locked ||
                scenario.assertions.length >= BEHAVIOR_LIMITS.assertions
              }
            >
              <Plus size={13} aria-hidden />
              Add assertion
            </button>
          </div>
          {scenario.assertions.length === 0 && (
            <p className="behavior-hint">
              Without assertions a run has no checks — results are signals only,
              never a pass.
            </p>
          )}
          {localError && (
            <p className="behavior-diagnostic" role="alert">
              {localError}
            </p>
          )}
          {scenario.assertions.map((assertion, index) => {
            const linked = requirements.find(
              (entry) => entry.id === assertion.requirementId,
            )?.text;
            return (
              <div className="behavior-entry" key={assertion.id}>
                <label className="field-label behavior-field">
                  <span>Assertion {index + 1} name</span>
                  <TextField
                    value={assertion.name}
                    onCommit={(name) =>
                      patchAssertion(index, (current) => ({
                        ...current,
                        name,
                      }))
                    }
                    label={`Assertion ${index + 1} name`}
                    maxLength={160}
                    disabled={locked}
                  />
                </label>
                <div className="behavior-entry-fields">
                  <label className="field-label behavior-field">
                    <span>Target block</span>
                    <select
                      value={assertion.blockId ?? ""}
                      disabled={locked}
                      onChange={(event) =>
                        patchAssertion(index, (current) => ({
                          ...current,
                          blockId: event.target.value || undefined,
                        }))
                      }
                      aria-label={`Target block of assertion ${index + 1}`}
                    >
                      {!assertion.blockId && (
                        <option value="">(no block — kept)</option>
                      )}
                      {model.blocks.map((block) => (
                        <option key={block.id} value={block.id}>
                          {block.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label behavior-field">
                    <span>Requirement</span>
                    <select
                      value={assertion.requirementId ?? ""}
                      disabled={locked}
                      onChange={(event) =>
                        patchAssertion(index, (current) => ({
                          ...current,
                          requirementId: event.target.value || undefined,
                        }))
                      }
                      aria-label={`Requirement of assertion ${index + 1}`}
                    >
                      <option value="">(none)</option>
                      {assertion.requirementId && linked === undefined && (
                        <option value={assertion.requirementId}>
                          (removed requirement — kept)
                        </option>
                      )}
                      {requirements.map((requirement) => (
                        <option key={requirement.id} value={requirement.id}>
                          {requirement.text.slice(0, 70)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="behavior-entry-fields">
                  <label className="field-label behavior-field">
                    <span>Window start (s)</span>
                    <NumberField
                      value={assertion.start}
                      onCommit={(start) =>
                        patchAssertion(index, (current) => ({
                          ...current,
                          start,
                        }))
                      }
                      label={`Window start of assertion ${index + 1}`}
                      disabled={locked}
                      min={0}
                      max={3600}
                      step={0.01}
                      precision="exact"
                    />
                  </label>
                  <label className="field-label behavior-field">
                    <span>Window end (s)</span>
                    <NumberField
                      value={assertion.end}
                      onCommit={(end) =>
                        patchAssertion(index, (current) => ({
                          ...current,
                          end,
                        }))
                      }
                      label={`Window end of assertion ${index + 1}`}
                      disabled={locked}
                      min={0}
                      max={3600}
                      step={0.01}
                      precision="exact"
                    />
                  </label>
                  <label className="field-label behavior-field">
                    <span>Minimum</span>
                    <NumberField
                      value={assertion.min}
                      onCommit={(min) =>
                        patchAssertion(index, (current) => ({
                          ...current,
                          min,
                        }))
                      }
                      label={`Minimum of assertion ${index + 1}`}
                      disabled={locked}
                      precision="exact"
                    />
                  </label>
                  <label className="field-label behavior-field">
                    <span>Maximum</span>
                    <NumberField
                      value={assertion.max}
                      onCommit={(max) =>
                        patchAssertion(index, (current) => ({
                          ...current,
                          max,
                        }))
                      }
                      label={`Maximum of assertion ${index + 1}`}
                      disabled={locked}
                      precision="exact"
                    />
                  </label>
                  <button
                    className="behavior-icon-button danger behavior-entry-remove"
                    onClick={() =>
                      patchScenario((entry) => ({
                        ...entry,
                        assertions: entry.assertions.filter(
                          (_, position) => position !== index,
                        ),
                      }))
                    }
                    disabled={locked}
                    aria-label={`Remove assertion ${assertion.name}`}
                  >
                    <Trash2 size={13} aria-hidden />
                    Remove
                  </button>
                </div>
                <p className="behavior-hint">
                  {blockName(assertion.blockId)} must stay within [
                  {assertion.min}, {assertion.max}] from {assertion.start} s to{" "}
                  {assertion.end} s
                  {assertion.requirementId
                    ? ` · linked requirement${linked ? `: ${linked.slice(0, 90)}` : " (removed)"}`
                    : ""}
                  .
                </p>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
