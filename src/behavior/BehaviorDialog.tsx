import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Redo2, Undo2 } from "lucide-react";
import { Dialog } from "../components/Dialog";
import type { Editor } from "../editor/useEditor";
import { behaviorFingerprint, validateBehaviorModel } from "./engine";
import { BEHAVIOR_LIMITS, createBehaviorModel } from "./model";
import type {
  BehaviorDiagnostic,
  BehaviorModel,
  BehaviorRequirement,
  BehaviorRun,
} from "./types";
import { DiagramEditor } from "./DiagramEditor";
import { ModelSettingsPanel } from "./ModelSettingsPanel";
import { ResultsPanel } from "./ResultsPanel";
import { ScenarioEditor } from "./ScenarioEditor";
import { useBehaviorRunArchive } from "./useBehaviorRunArchive";
import { useBehaviorRunSession } from "./useBehaviorRunSession";
import "./behavior.css";

type TabId = "model" | "diagram" | "scenarios" | "results";

const TABS: { id: TabId; label: string }[] = [
  { id: "model", label: "Model" },
  { id: "diagram", label: "Diagram" },
  { id: "scenarios", label: "Scenarios" },
  { id: "results", label: "Results" },
];

/**
 * Executable block-diagram workflow: author models on the project document
 * through the immutable `setBehaviorModels` command (one committed change is
 * one project undo step), run them with the shared fixed-step engine, and
 * keep run data strictly outside the project — results live in component
 * state or the dedicated saved-run store, never in autosaves.
 */
export default function BehaviorDialog({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const project = editor.committedProject;
  const models = project.behavior?.models ?? [];
  const requirements = useMemo<BehaviorRequirement[]>(
    () => project.review?.requirements ?? [],
    [project.review],
  );

  const [tab, setTab] = useState<TabId>(models.length ? "diagram" : "model");
  const [activeId, setActiveId] = useState<string | null>(
    () => models[0]?.id ?? null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [runScenarioId, setRunScenarioId] = useState<string | null>(null);
  const [viewedRun, setViewedRun] = useState<BehaviorRun | null>(null);
  const [focus, setFocus] = useState<{ blockId: string; nonce: number } | null>(
    null,
  );

  const activeModel =
    models.find((model) => model.id === activeId) ?? models[0] ?? null;

  useEffect(() => {
    if (activeModel && activeModel.id !== activeId) setActiveId(activeModel.id);
  }, [activeModel, activeId]);

  // A different project or model means every view-through of results and the
  // run scenario selection belongs to the new document, not the old one.
  useEffect(() => {
    setViewedRun(null);
    setRunScenarioId(null);
  }, [project.id, activeModel?.id]);

  useEffect(() => {
    if (
      runScenarioId !== null &&
      !activeModel?.scenarios.some((scenario) => scenario.id === runScenarioId)
    )
      setRunScenarioId(null);
  }, [activeModel, runScenarioId]);

  const commit = useCallback(
    (next: BehaviorModel[]): boolean => {
      try {
        editor.dispatch({ type: "setBehaviorModels", models: next });
        setActionError(null);
        return true;
      } catch (error) {
        setActionError(
          error instanceof Error
            ? `Change rejected: ${error.message}`
            : "The change was rejected by project validation.",
        );
        return false;
      }
    },
    [editor],
  );

  const session = useBehaviorRunSession(
    activeModel,
    runScenarioId,
    requirements,
  );
  const archive = useBehaviorRunArchive(project.id);
  const locked = session.active;

  const updateModel = useCallback(
    (change: (model: BehaviorModel) => BehaviorModel): boolean => {
      if (!activeModel || locked) return false;
      return commit(
        models.map((model) =>
          model.id === activeModel.id ? change(model) : model,
        ),
      );
    },
    [activeModel, models, locked, commit],
  );

  const diagnostics = useMemo<BehaviorDiagnostic[]>(() => {
    if (!activeModel) return [];
    try {
      return validateBehaviorModel(activeModel, runScenarioId ?? undefined);
    } catch (error) {
      return [
        {
          message:
            error instanceof Error
              ? `The model could not be validated: ${error.message}`
              : "The model could not be validated.",
        },
      ];
    }
  }, [activeModel, runScenarioId]);

  const currentFingerprint = useMemo(() => {
    if (!activeModel) return null;
    try {
      return behaviorFingerprint(activeModel, requirements);
    } catch {
      return null;
    }
  }, [activeModel, requirements]);

  const createModel = (example: "empty" | "response" | "pi") => {
    if (locked) return;
    const created = createBehaviorModel(example);
    if (commit([...models, created])) {
      setActiveId(created.id);
      setTab("diagram");
    }
  };

  const deleteModel = (modelId: string) => {
    if (locked) return;
    // Saved runs of the deleted model stay in the project-wide archive;
    // only the authored definition disappears from the document.
    if (commit(models.filter((model) => model.id !== modelId))) {
      if (activeId === modelId) setActiveId(null);
      setViewedRun(null);
      setRunScenarioId(null);
    }
  };

  const focusBlock = useCallback((blockId?: string) => {
    setTab("diagram");
    if (blockId) setFocus({ blockId, nonce: Date.now() });
  }, []);

  const runTabDot =
    session.status === "running" ? (
      <span className="behavior-tab-dot" aria-hidden />
    ) : session.status === "paused" ? (
      <span className="behavior-tab-dot paused" aria-hidden />
    ) : null;

  return (
    <Dialog title="Behavior models" onClose={onClose}>
      <div className="behavior-root">
        <p className="dialog-intro">
          Author executable block diagrams, run them with a fixed-step solver,
          and check requirement-linked value ranges. Diagram signals are
          mathematics, not hardware wiring, and results never modify the concept
          document.
        </p>

        <div className="behavior-toolbar">
          <select
            value={activeModel?.id ?? ""}
            onChange={(event) => {
              setActiveId(event.target.value || null);
            }}
            disabled={locked || models.length < 2}
            aria-label="Active behavior model"
          >
            {models.length === 0 && <option value="">No models yet</option>}
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </select>
          <button
            className="icon-button"
            onClick={editor.undo}
            disabled={locked || !editor.canUndo}
            aria-label="Undo last project change"
            title="Undo (project-wide history)"
          >
            <Undo2 size={16} aria-hidden />
          </button>
          <button
            className="icon-button"
            onClick={editor.redo}
            disabled={locked || !editor.canRedo}
            aria-label="Redo project change"
            title="Redo (project-wide history)"
          >
            <Redo2 size={16} aria-hidden />
          </button>
        </div>

        <div
          className="behavior-tabs"
          role="tablist"
          aria-label="Behavior sections"
        >
          {TABS.map((entry) => (
            <button
              key={entry.id}
              role="tab"
              aria-selected={tab === entry.id}
              className="behavior-tab"
              onClick={() => setTab(entry.id)}
              disabled={
                (entry.id === "diagram" || entry.id === "scenarios") &&
                !activeModel
              }
            >
              {entry.label}
              {entry.id === "results" && runTabDot}
            </button>
          ))}
        </div>

        {actionError && (
          <p className="behavior-notice" role="alert">
            <AlertTriangle size={14} aria-hidden />
            <span>{actionError}</span>
            <button
              className="behavior-notice-dismiss"
              onClick={() => setActionError(null)}
              aria-label="Dismiss message"
            >
              ✕
            </button>
          </p>
        )}

        <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
          {tab === "model" && (
            <ModelSettingsPanel
              models={models}
              activeModel={activeModel}
              locked={locked}
              capReached={models.length >= BEHAVIOR_LIMITS.models}
              onSelect={(modelId) => setActiveId(modelId)}
              onCreate={createModel}
              onDelete={deleteModel}
              updateModel={updateModel}
            />
          )}
          {tab === "diagram" && activeModel && (
            <DiagramEditor
              model={activeModel}
              locked={locked}
              diagnostics={diagnostics}
              updateModel={updateModel}
              focusBlock={focus}
            />
          )}
          {tab === "scenarios" && activeModel && (
            <ScenarioEditor
              model={activeModel}
              requirements={requirements}
              locked={locked}
              updateModel={updateModel}
            />
          )}
          {tab === "results" && (
            <ResultsPanel
              model={activeModel}
              models={models}
              diagnostics={diagnostics}
              currentFingerprint={currentFingerprint}
              session={session}
              archive={archive}
              runScenarioId={runScenarioId}
              setRunScenarioId={setRunScenarioId}
              viewedRun={viewedRun}
              onViewRun={setViewedRun}
              focusBlock={focusBlock}
            />
          )}
        </div>
      </div>
    </Dialog>
  );
}
