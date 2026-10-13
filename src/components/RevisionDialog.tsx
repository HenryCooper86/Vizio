import { useEffect, useMemo, useRef, useState } from "react";
import { Columns2, History, Save, RotateCcw } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { Project } from "../model/types";
import { parseProject } from "../model/schema";
import type { NamedRevision, RevisionRepository } from "../storage/revisions";
import { Scene } from "../canvas/Scene";
import { revisionDiff } from "../model/diff";
import { contentBounds } from "../editor/geometry";
import { Dialog } from "./Dialog";
import "./revision.css";

function details(project: Project) {
  return `${project.items.filter((i) => i.kind === "component").length} components · ${project.items.filter((i) => i.kind === "note").length} notes · ${project.connections.length} connections · ${project.presentation?.scenes.length ?? 0} scenes`;
}
function snapshotContent(project: Project) {
  return JSON.stringify({
    ...parseProject(project),
    createdAt: "",
    updatedAt: "",
  });
}
function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Could not access revision storage. Your current work is still here.";
}
export function RevisionDialog({
  editor,
  repository,
  onClose,
}: {
  editor: Editor;
  repository: RevisionRepository;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [revisions, setRevisions] = useState<NamedRevision[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [busy, setBusy] = useState<"save" | "restore" | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = useRef(editor);
  current.current = editor;
  const mounted = useRef(true);
  const busyRef = useRef(false);
  const [comparing, setComparing] = useState(false);
  const selected = revisions.find((r) => r.id === selectedId) ?? revisions[0];
  const bounds = selected ? contentBounds(selected.project) : null;
  const currentBounds = contentBounds(editor.committedProject);
  const diff = selected
    ? revisionDiff(selected.project, editor.committedProject)
    : null;
  const alreadyCurrent = useMemo(
    () =>
      !!selected &&
      snapshotContent(selected.project) ===
        snapshotContent(editor.committedProject),
    [selected, editor.committedProject],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setRevisions([]);
    setSelectedId(null);
    setUnreadable(0);
    repository
      .list(editor.committedProject.id)
      .then((result) => {
        if (!active) return;
        setRevisions(result.revisions);
        setUnreadable(result.unreadableCount);
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [repository, editor.committedProject.id]);
  async function refresh(projectId: string, selected?: string) {
    const result = await repository.list(projectId);
    if (!mounted.current || current.current.committedProject.id !== projectId)
      return;
    setRevisions(result.revisions);
    setUnreadable(result.unreadableCount);
    if (selected) setSelectedId(selected);
  }
  function unchanged(expected: Project) {
    return (
      mounted.current &&
      current.current.committedProject === expected &&
      !current.current.isGesturing
    );
  }
  async function save() {
    if (busyRef.current || editor.isGesturing || !name.trim()) return;
    busyRef.current = true;
    setBusy("save");
    setError("");
    setNotice("");
    const expected = editor.committedProject;
    try {
      const revision = await repository.save(expected, name);
      if (!mounted.current) return;
      if (current.current.committedProject.id !== expected.id) return;
      setName("");
      setNotice(`Saved “${revision.label}”.`);
      await refresh(expected.id, revision.id);
    } catch (error) {
      if (mounted.current) setError(errorMessage(error));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(null);
    }
  }
  async function restore() {
    if (!selected || busyRef.current || editor.isGesturing || alreadyCurrent)
      return;
    busyRef.current = true;
    setBusy("restore");
    setError("");
    setNotice("");
    const expected = editor.committedProject;
    try {
      const revision = await repository.load(expected.id, selected.id);
      if (!unchanged(expected))
        throw Error(
          "Your project changed while the revision was loading. Review your current work and try again.",
        );
      await repository.save(
        expected,
        `Before restoring ${revision.label}`.slice(0, 120),
        "recovery",
      );
      if (
        !unchanged(expected) ||
        !current.current.restoreRevision(revision.project, expected)
      )
        throw Error(
          "Your project changed while the recovery snapshot was saving. Your current work is unchanged; choose the revision again to restore.",
        );
      setNotice(
        `Restored “${revision.label}”. Undo returns to your previous work.`,
      );
      await refresh(expected.id, revision.id);
    } catch (error) {
      if (mounted.current) setError(errorMessage(error));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(null);
    }
  }
  return (
    <Dialog title="Named revisions" onClose={onClose}>
      <div className="revision-content">
        <p className="dialog-intro">
          Save a milestone for {editor.committedProject.name}. Revisions stay in
          this browser on this device.
        </p>
        <form
          className="revision-create"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="sr-only" htmlFor="revision-name">
            Revision name
          </label>
          <input
            id="revision-name"
            placeholder="Name this milestone"
            maxLength={120}
            value={name}
            disabled={!!busy}
            onChange={(event) => setName(event.target.value)}
          />
          <button
            className="primary-button"
            type="submit"
            disabled={!!busy || loading || editor.isGesturing || !name.trim()}
          >
            <Save size={15} />
            {busy === "save" ? "Saving…" : "Save revision"}
          </button>
        </form>
        <p className="revision-policy">
          Up to 30 revisions per concept, with 6 MB shared across concepts. The
          oldest snapshots expire first, including recovery snapshots.
        </p>
        {editor.isGesturing && (
          <p className="revision-policy">
            Finish the current edit before saving or restoring a revision.
          </p>
        )}
        {loading ? (
          <p role="status">Loading revisions…</p>
        ) : revisions.length ? (
          <div className="revision-workspace">
            <div className="revision-list" aria-label="Saved revisions">
              {revisions.map((revision) => (
                <button
                  className={`revision-row ${selected?.id === revision.id ? "active" : ""}`}
                  key={revision.id}
                  aria-label={`Preview ${revision.label}`}
                  aria-pressed={selected?.id === revision.id}
                  disabled={!!busy}
                  onClick={() => {
                    setSelectedId(revision.id);
                    setNotice("");
                  }}
                >
                  <History size={16} />
                  <span>
                    <strong>{revision.label}</strong>
                    <time dateTime={revision.createdAt}>
                      {new Date(revision.createdAt).toLocaleString()}
                    </time>
                    <small>{details(revision.project)}</small>
                    {revision.kind === "recovery" && (
                      <small>Recovery snapshot</small>
                    )}
                  </span>
                </button>
              ))}
            </div>
            {selected && bounds && (
              <section
                className="revision-preview"
                aria-label="Revision preview"
              >
                <div className="revision-preview-heading">
                  <strong>{selected.project.name}</strong>
                  <button
                    className={`text-button ${comparing ? "" : "compare-toggle"}`}
                    aria-pressed={comparing}
                    disabled={alreadyCurrent}
                    title={
                      alreadyCurrent
                        ? "This revision matches the current concept"
                        : "Show this revision beside the current concept"
                    }
                    onClick={() => setComparing((v) => !v)}
                  >
                    <Columns2 size={14} />
                    {comparing ? "Hide compare" : "Compare with current"}
                  </button>
                </div>
                {comparing && !alreadyCurrent ? (
                  <div
                    className="revision-compare"
                    aria-label="Side-by-side comparison"
                  >
                    <figure>
                      <figcaption>{selected.label}</figcaption>
                      <svg
                        role="img"
                        aria-label={`Layout in ${selected.label}`}
                        viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
                      >
                        <Scene
                          project={selected.project}
                          idPrefix={`revision-${selected.id}`}
                        />
                      </svg>
                    </figure>
                    <figure>
                      <figcaption>Current</figcaption>
                      <svg
                        role="img"
                        aria-label="Current layout"
                        viewBox={`${currentBounds!.x} ${currentBounds!.y} ${currentBounds!.width} ${currentBounds!.height}`}
                      >
                        <Scene
                          project={editor.committedProject}
                          idPrefix="revision-current"
                        />
                      </svg>
                    </figure>
                  </div>
                ) : (
                  <svg
                    role="img"
                    aria-label={`Layout in ${selected.label}`}
                    viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
                  >
                    <Scene
                      project={selected.project}
                      idPrefix={`revision-${selected.id}`}
                    />
                  </svg>
                )}
                {comparing && !alreadyCurrent && diff && (
                  <ul
                    className="revision-diff"
                    aria-label="Differences from current"
                  >
                    {diff.platformChanged && (
                      <li>The platform changed since this revision.</li>
                    )}
                    {diff.addedComponents.map((name) => (
                      <li key={`add-${name}`} className="diff-added">
                        Added {name}
                      </li>
                    ))}
                    {diff.removedComponents.map((name) => (
                      <li key={`remove-${name}`} className="diff-removed">
                        Removed {name}
                      </li>
                    ))}
                    {diff.renamedComponents.map((rename) => (
                      <li key={`rename-${rename.from}-${rename.to}`}>
                        Renamed {rename.from} to {rename.to}
                      </li>
                    ))}
                    {diff.poseChanges.map((pose, index) => (
                      <li key={`pose-${index}`}>
                        Posed {pose.name}: {pose.summary}
                      </li>
                    ))}
                    {diff.mountChanges > 0 && (
                      <li>
                        {diff.mountChanges} mount change
                        {diff.mountChanges > 1 ? "s" : ""}
                      </li>
                    )}
                    {diff.connectionsAdded > 0 && (
                      <li>{diff.connectionsAdded} new connection(s)</li>
                    )}
                    {diff.connectionsRemoved > 0 && (
                      <li>{diff.connectionsRemoved} removed connection(s)</li>
                    )}
                    {!diff.platformChanged &&
                      !diff.addedComponents.length &&
                      !diff.removedComponents.length &&
                      !diff.renamedComponents.length &&
                      !diff.mountChanges &&
                      !diff.poseChanges.length &&
                      !diff.connectionsAdded &&
                      !diff.connectionsRemoved && (
                        <li>Only positions moved.</li>
                      )}
                  </ul>
                )}
                <p>{details(selected.project)}</p>
                <p>
                  {selected.project.vehicle
                    ? `${selected.project.vehicle.label} · ${selected.project.vehicle.view} view`
                    : "No vehicle"}{" "}
                  · {selected.project.visualStyle ?? "realistic"} style
                </p>
                <p className="revision-restore-note">
                  Restores the layout, 3D poses, and saved scenes in this
                  concept. Your current work is saved as a recovery revision
                  first.
                </p>
                <button
                  className="primary-button"
                  disabled={!!busy || editor.isGesturing || alreadyCurrent}
                  onClick={() => void restore()}
                >
                  <RotateCcw size={15} />
                  {busy === "restore"
                    ? "Restoring…"
                    : alreadyCurrent
                      ? "Already current"
                      : "Restore revision"}
                </button>
              </section>
            )}
          </div>
        ) : (
          <div className="revision-empty">
            <History size={28} />
            <p>No revisions yet. Save your first milestone above.</p>
          </div>
        )}
        {unreadable > 0 && (
          <p className="dialog-error">
            {unreadable} revision(s) could not be read and were left untouched.
          </p>
        )}
        {error && (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="revision-notice" role="status">
            {notice}
          </p>
        )}
      </div>
    </Dialog>
  );
}
