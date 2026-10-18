import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Eye,
  FileJson,
  FileSpreadsheet,
  Pause,
  Play,
  RotateCcw,
  Save,
  SkipForward,
  Trash2,
} from "lucide-react";
import { downloadBehaviorRun } from "./export";
import { BLOCK_SPECS } from "./model";
import type {
  AssertionResult,
  BehaviorDiagnostic,
  BehaviorModel,
  BehaviorRun,
} from "./types";
import { SignalPlot } from "./SignalPlot";
import type { BehaviorRunArchive } from "./useBehaviorRunArchive";
import type { BehaviorRunSession } from "./useBehaviorRunSession";

const sampleCount = (run: BehaviorRun) =>
  `${run.times.length.toLocaleString()} samples`;

const createdLabel = (run: BehaviorRun) =>
  new Date(run.createdAt).toLocaleString();

/**
 * Run console and evidence view: sliced Run/Pause/Step/Reset against the
 * live session, blocking diagnostics, assertion outcomes, plotted signals
 * with exact inspection, and the project-wide saved-run archive. The
 * archive and saved-run inspection stay available with no authored model
 * (runs of deleted models included); only simulation controls need one.
 * Live results never enter the project; only an explicit save writes to
 * browser storage, and its asynchronous completion is generation-guarded
 * against model or view switches.
 */
export function ResultsPanel({
  model,
  models,
  diagnostics,
  currentFingerprint,
  session,
  archive,
  runScenarioId,
  setRunScenarioId,
  viewedRun,
  onViewRun,
  focusBlock,
}: {
  model: BehaviorModel | null;
  models: BehaviorModel[];
  diagnostics: BehaviorDiagnostic[];
  currentFingerprint: string | null;
  session: BehaviorRunSession;
  archive: BehaviorRunArchive;
  runScenarioId: string | null;
  setRunScenarioId: (scenarioId: string | null) => void;
  viewedRun: BehaviorRun | null;
  onViewRun: (run: BehaviorRun | null) => void;
  focusBlock: (blockId?: string) => void;
}) {
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  /** Async save/delete continuations capture this generation; a different
   * model or saved view by completion time means the result is not theirs
   * to publish and no selection is cleared on their behalf. */
  const viewGeneration = useRef(0);

  useEffect(() => {
    viewGeneration.current++;
    setSaveMessage(null);
    setConfirmDelete(null);
    return () => {
      viewGeneration.current++;
    };
  }, [model?.id, viewedRun?.id]);

  const liveRun = session.run;
  const run = viewedRun ?? liveRun;
  const blocked = diagnostics.length > 0;
  const running = session.status === "running";
  const scenario =
    model === null
      ? null
      : (model.scenarios.find((entry) => entry.id === runScenarioId) ?? null);

  const progress =
    model && liveRun && liveRun.times.length > 0 && model.stopTime > 0
      ? Math.min(
          100,
          Math.round(((liveRun.times.at(-1) ?? 0) / model.stopTime) * 100),
        )
      : 0;

  const statusLine = () => {
    if (session.status === "running")
      return `Running — t = ${liveRun?.times.at(-1) ?? 0} / ${model?.stopTime ?? 0} s (${liveRun ? sampleCount(liveRun) : "starting…"})`;
    if (session.status === "paused")
      return `Paused at t = ${liveRun?.times.at(-1) ?? 0} s (${liveRun ? sampleCount(liveRun) : "0 samples"}) — Resume to continue, or edit after Reset.`;
    if (session.status === "completed")
      return liveRun
        ? `Completed — ${sampleCount(liveRun)}, t = 0 … ${liveRun.times.at(-1) ?? 0} s.`
        : "Completed.";
    if (session.status === "failed")
      return `Failed — ${session.failure ?? liveRun?.error ?? "the simulation stopped early."}`;
    return blocked
      ? `Ready, but ${diagnostics.length} issue${diagnostics.length === 1 ? "" : "s"} must be fixed before running.`
      : "Ready to run.";
  };

  const saveRun = async () => {
    if (!model || !liveRun?.completed) return;
    const generation = viewGeneration.current;
    setSaveMessage(null);
    const error = await archive.save(liveRun);
    if (generation !== viewGeneration.current) return;
    setSaveMessage(error ?? null);
    if (!error) onViewRun(null);
  };

  const removeSavedRun = async (runId: string) => {
    const generation = viewGeneration.current;
    const error = await archive.remove(runId);
    if (generation !== viewGeneration.current) return;
    if (error) {
      setSaveMessage(error);
      return;
    }
    if (viewedRun?.id === runId) onViewRun(null);
  };

  const modelExists = (runId: string) =>
    models.some((entry) => entry.id === runId);

  const freshness = (target: BehaviorRun) => {
    if (!model || target.modelId !== model.id)
      return modelExists(target.modelId)
        ? { label: "Saved snapshot", tone: "saved" }
        : { label: "Archived — model deleted", tone: "saved" };
    return target.fingerprint === currentFingerprint
      ? { label: "Current", tone: "current" }
      : { label: "Stale — model changed", tone: "stale" };
  };

  const requirementText = (assertion: AssertionResult) => {
    if (!assertion.requirementId) return null;
    return (
      run?.requirements.find((entry) => entry.id === assertion.requirementId)
        ?.text ?? "(linked requirement was removed)"
    );
  };

  const statusTone: Record<AssertionResult["status"], string> = {
    passed: "passed",
    failed: "failed",
    incomplete: "incomplete",
    unassessed: "unassessed",
  };

  return (
    <div className="behavior-panel">
      {model ? (
        <>
          <div className="behavior-run-bar">
            <label className="behavior-select" style={{ maxWidth: 200 }}>
              <span className="behavior-mini-label">Run scenario</span>
              <select
                value={runScenarioId ?? ""}
                disabled={session.active}
                onChange={(event) => {
                  setRunScenarioId(event.target.value || null);
                  onViewRun(null);
                }}
                aria-label="Scenario to run"
              >
                <option value="">Base model (no overrides)</option>
                {model.scenarios.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="behavior-run-buttons">
              <button
                className="behavior-icon-button"
                onClick={session.startOrResume}
                disabled={blocked || running}
                title={
                  blocked
                    ? "Fix the listed issues before running"
                    : session.status === "paused"
                      ? "Resume the paused run"
                      : "Run the simulation in bounded time slices"
                }
              >
                <Play size={13} aria-hidden />
                {session.status === "paused" ? "Resume" : "Run"}
              </button>
              <button
                className="behavior-icon-button"
                onClick={session.pause}
                disabled={!running}
              >
                <Pause size={13} aria-hidden />
                Pause
              </button>
              <button
                className="behavior-icon-button"
                onClick={session.stepOnce}
                disabled={blocked || running || session.status === "completed"}
                title="Advance exactly one sample"
              >
                <SkipForward size={13} aria-hidden />
                Step
              </button>
              <button
                className="behavior-icon-button"
                onClick={() => {
                  session.reset();
                  onViewRun(null);
                  setSaveMessage(null);
                }}
                disabled={session.status === "idle" && !liveRun && !viewedRun}
              >
                <RotateCcw size={13} aria-hidden />
                Reset
              </button>
            </div>
          </div>
          <p className="behavior-run-status" aria-live="polite">
            {statusLine()}
            {scenario
              ? ` Scenario: ${scenario.name} (${scenario.assertions.length} assertion${scenario.assertions.length === 1 ? "" : "s"}).`
              : ""}
          </p>
          <div
            className="behavior-progress"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Simulation progress"
          >
            <div style={{ width: `${progress}%` }} />
          </div>

          {blocked && (
            <div>
              <div className="section-title">
                <span>Fix before running</span>
              </div>
              {diagnostics.map((diagnostic, index) => (
                <p className="behavior-diagnostic" key={index}>
                  <AlertTriangle size={13} aria-hidden />
                  <span>
                    {diagnostic.message}
                    {diagnostic.blockId ? " " : ""}
                    {diagnostic.blockId && (
                      <button
                        type="button"
                        onClick={() => focusBlock(diagnostic.blockId)}
                      >
                        Show block
                      </button>
                    )}
                  </span>
                </p>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="behavior-hint">
          This project has no behavior model. Its saved runs below remain
          inspectable and exportable — including runs of deleted models.
        </p>
      )}

      {session.failure && session.status === "failed" && (
        <p className="behavior-notice" role="alert">
          <AlertTriangle size={14} aria-hidden />
          <span>{session.failure}</span>
        </p>
      )}

      {run && (
        <>
          <div className="behavior-result-head">
            <span
              className={`behavior-chip ${run.completed ? "completed" : run.error ? "failed" : "partial"}`}
            >
              {viewedRun ? "Saved run" : "Live run"} ·{" "}
              {run.completed ? "completed" : run.error ? "failed" : "partial"}
            </span>
            <span className={`behavior-chip ${freshness(run).tone}`}>
              {freshness(run).label}
            </span>
            <span className="behavior-chip saved">
              {run.modelName} · {run.scenarioName || "base"}
            </span>
            {viewedRun && liveRun && (
              <button
                className="behavior-icon-button"
                onClick={() => onViewRun(null)}
              >
                Back to live
              </button>
            )}
          </div>

          {run.error && (
            <p className="behavior-notice" role="alert">
              <AlertTriangle size={14} aria-hidden />
              <span>Simulation error: {run.error}</span>
            </p>
          )}

          <div className="section-title">
            <span>Checks ({run.assertions.length})</span>
          </div>
          {run.assertions.length === 0 ? (
            <p className="behavior-hint">
              No checks were authored for this run — these results assert
              nothing, which is not a pass.
            </p>
          ) : (
            run.assertions.map((assertion) => (
              <div className="behavior-assertion" key={assertion.id}>
                <div className="behavior-assertion-head">
                  <strong>{assertion.name}</strong>
                  <span
                    className={`behavior-chip ${statusTone[assertion.status]}`}
                  >
                    {assertion.status}
                  </span>
                </div>
                <div className="behavior-assertion-detail">
                  {assertion.observedMin !== undefined &&
                  assertion.observedMax !== undefined
                    ? `observed ${assertion.observedMin} … ${assertion.observedMax}`
                    : "no samples observed yet"}
                  {assertion.firstFailureTime !== undefined
                    ? ` · first outside value at t = ${assertion.firstFailureTime} s`
                    : ""}
                </div>
                <p className="behavior-assertion-message">
                  {assertion.message}
                  {requirementText(assertion)
                    ? ` Linked requirement: ${requirementText(assertion)}`
                    : ""}
                </p>
              </div>
            ))
          )}

          <div className="section-title">
            <span>Signals ({run.signals.length})</span>
          </div>
          <SignalPlot times={run.times} signals={run.signals} />
          {new Set(run.signals.map((signal) => signal.unit ?? "")).size > 1 && (
            <p className="behavior-hint">
              Signals with different declared units share one value axis —
              compare shapes, not absolute units.
            </p>
          )}

          <p className="behavior-assumptions">
            {run.solver.toUpperCase()} solver, fixed step {run.stepSize} s,{" "}
            {sampleCount(run)}, 0–{run.stopTime} s. Units are author labels
            only, not dimensional analysis; fixed-step results are not hardware
            certification. Model note: {run.model.description}
          </p>

          {viewedRun && (
            <details className="behavior-snapshot">
              <summary>Model snapshot of this saved run</summary>
              <ul>
                <li>
                  {viewedRun.model.name} — {viewedRun.model.blocks.length}{" "}
                  blocks, {viewedRun.model.wires.length} wires,{" "}
                  {viewedRun.model.scenarios.length} scenarios
                </li>
                {viewedRun.model.blocks.map((block) => (
                  <li key={block.id}>
                    {block.name} ({BLOCK_SPECS[block.kind].name})
                    {Object.entries(block.params).length > 0
                      ? `: ${Object.entries(block.params)
                          .map(([key, value]) => `${key}=${value}`)
                          .join(", ")}`
                      : ""}
                    {block.unit ? ` [${block.unit}]` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="behavior-row">
            {model && (
              <button
                className="behavior-icon-button"
                onClick={() => void saveRun()}
                disabled={!liveRun?.completed || archive.saving}
                title={
                  liveRun?.completed
                    ? "Save this completed run to browser storage"
                    : "Only completed runs can be saved; partial or failed runs cannot masquerade as evidence"
                }
              >
                <Save size={13} aria-hidden />
                {archive.saving ? "Saving…" : "Save completed run"}
              </button>
            )}
            <button
              className="behavior-icon-button"
              onClick={() => downloadBehaviorRun(run, "json")}
              disabled={run.times.length === 0}
              title="Full JSON snapshot: model, solver, requirements, assertions, samples"
            >
              <FileJson size={13} aria-hidden />
              JSON
            </button>
            <button
              className="behavior-icon-button"
              onClick={() => downloadBehaviorRun(run, "csv")}
              disabled={run.times.length === 0}
              title="CSV table of the sampled signals"
            >
              <FileSpreadsheet size={13} aria-hidden />
              CSV
            </button>
            {!run.completed && run.times.length > 0 && (
              <span className="behavior-hint">
                Partial data only — not a completed run.
              </span>
            )}
          </div>
        </>
      )}

      {saveMessage && (
        <p className="behavior-notice" role="alert">
          <AlertTriangle size={14} aria-hidden />
          <span>{saveMessage}</span>
          <button
            className="behavior-notice-dismiss"
            onClick={() => setSaveMessage(null)}
            aria-label="Dismiss message"
          >
            ✕
          </button>
        </p>
      )}

      <div className="section-title">
        <span>Saved runs ({archive.runs.length})</span>
        {archive.busy && <span className="behavior-hint">Loading…</span>}
      </div>
      {archive.error && (
        <p className="behavior-notice" role="alert">
          <AlertTriangle size={14} aria-hidden />
          <span>{archive.error}</span>
          <button className="behavior-notice-dismiss" onClick={archive.reload}>
            Retry
          </button>
        </p>
      )}
      {archive.unreadableCount > 0 && (
        <p className="behavior-notice warning" role="status">
          <AlertTriangle size={14} aria-hidden />
          <span>
            {archive.unreadableCount} saved run
            {archive.unreadableCount === 1 ? "" : "s"} could not be read and
            stayed untouched; the readable runs below are unaffected.
          </span>
        </p>
      )}
      {archive.runs.length === 0 && !archive.error && (
        <p className="behavior-hint">
          No saved runs yet for this project. Complete a run, then save it —
          saved runs survive reloads and stay exportable even after their model
          is deleted.
        </p>
      )}
      {archive.runs.map((saved) => (
        <div
          className={`behavior-run-row${viewedRun?.id === saved.id ? " current" : ""}`}
          key={saved.id}
        >
          <div className="behavior-run-row-info">
            <strong>
              {saved.modelName}
              {!modelExists(saved.modelId) ? " (model deleted)" : ""}
            </strong>
            <small>
              <span>{createdLabel(saved)}</span>
              <span>{saved.scenarioName || "base"}</span>
              <span
                className={`behavior-chip ${saved.completed ? "completed" : saved.error ? "failed" : "partial"}`}
              >
                {saved.completed
                  ? "completed"
                  : saved.error
                    ? "failed"
                    : "partial"}
              </span>
              <span>{sampleCount(saved)}</span>
              {saved.assertions.length > 0 && (
                <span>
                  {saved.assertions.filter((a) => a.status === "passed").length}
                  /{saved.assertions.length} checks passed
                </span>
              )}
            </small>
          </div>
          <div className="behavior-run-row-actions">
            <button
              className="behavior-icon-button"
              onClick={() => onViewRun(saved)}
              aria-pressed={viewedRun?.id === saved.id}
            >
              <Eye size={13} aria-hidden />
              View
            </button>
            <button
              className="behavior-icon-button"
              onClick={() => downloadBehaviorRun(saved, "json")}
              aria-label={`Download ${saved.modelName} run as JSON`}
            >
              <FileJson size={13} aria-hidden />
            </button>
            <button
              className="behavior-icon-button"
              onClick={() => downloadBehaviorRun(saved, "csv")}
              aria-label={`Download ${saved.modelName} run as CSV`}
            >
              <FileSpreadsheet size={13} aria-hidden />
            </button>
            {confirmDelete === saved.id ? (
              <>
                <button
                  className="behavior-icon-button danger"
                  onClick={() => {
                    setConfirmDelete(null);
                    void removeSavedRun(saved.id);
                  }}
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
              </>
            ) : (
              <button
                className="behavior-icon-button danger"
                onClick={() => setConfirmDelete(saved.id)}
                aria-label={`Delete saved run of ${saved.modelName} from ${createdLabel(saved)}`}
              >
                <Trash2 size={13} aria-hidden />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
