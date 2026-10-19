import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Download,
  Package,
  Pencil,
  Save,
  StickyNote,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { VisualStyle } from "../model/types";
import { createId } from "../model/id";
import {
  browserModelRepository,
  registerModel,
  type ModelRepository,
} from "../assets/modelStore";
import { ComponentArt } from "../assets/ComponentArt";
import { CustomArt } from "../assets/CustomArt";
import {
  assemblyName,
  captureSelection,
  defaultAssemblyName,
  insertAssemblyInto,
  type AssemblyDraft,
  type AssemblyRecipe,
} from "../assemblies/recipe";
import { browserAssemblyStore, type AssemblyStore } from "../assemblies/store";
import {
  downloadAssemblyBundle,
  parseAssemblyBundle,
} from "../assemblies/assemblyFile";
import "./assemblies.css";

type Status = {
  kind: "success" | "warning" | "error";
  text: string;
};

type PortChoice = { selected: boolean; label: string };

/** "3 requirements, 1 assumption, 2 decisions" — only the kinds carried. */
function reviewCountsText(notice: {
  requirements: number;
  assumptions: number;
  functions: number;
  decisions: number;
}): string {
  const parts: string[] = [];
  const add = (count: number, singular: string) => {
    if (count) parts.push(`${count} ${singular}${count === 1 ? "" : "s"}`);
  };
  add(notice.requirements, "requirement");
  add(notice.assumptions, "assumption");
  add(notice.functions, "function");
  add(notice.decisions, "decision");
  return parts.join(", ");
}

function selectionSummary(draft: AssemblyDraft): string {
  const components = draft.items.filter((i) => i.kind === "component").length;
  const notes = draft.items.length - components;
  const mounted = draft.items.filter(
    (i) => i.kind === "component" && i.mount,
  ).length;
  const parts = [`${components} component${components === 1 ? "" : "s"}`];
  if (notes) parts.push(`${notes} note${notes === 1 ? "" : "s"}`);
  if (mounted) parts.push(`${mounted} mounted in place`);
  if (draft.connections.length)
    parts.push(
      `${draft.connections.length} link${draft.connections.length === 1 ? "" : "s"}`,
    );
  if (draft.ports?.length)
    parts.push(
      `${draft.ports.length} boundary port${draft.ports.length === 1 ? "" : "s"}`,
    );
  return parts.join(", ");
}

function recipeSummary(recipe: AssemblyRecipe): string {
  const components = recipe.items.filter((i) => i.kind === "component").length;
  const notes = recipe.items.length - components;
  const parts = [
    `${recipe.items.length} object${recipe.items.length === 1 ? "" : "s"}`,
  ];
  if (components)
    parts.push(`${components} part${components === 1 ? "" : "s"}`);
  if (notes) parts.push(`${notes} note${notes === 1 ? "" : "s"}`);
  if (recipe.connections.length)
    parts.push(
      `${recipe.connections.length} link${recipe.connections.length === 1 ? "" : "s"}`,
    );
  if (recipe.ports?.length)
    parts.push(
      `${recipe.ports.length} boundary port${recipe.ports.length === 1 ? "" : "s"}`,
    );
  if (recipe.review) {
    const counts = reviewCountsText({
      requirements: recipe.review.requirements.length,
      assumptions: recipe.review.assumptions.length,
      functions: recipe.review.functions?.length ?? 0,
      decisions: recipe.review.decisions?.length ?? 0,
    });
    if (counts) parts.push(counts);
  }
  if (recipe.modelIds.length)
    parts.push(
      `${recipe.modelIds.length} uploaded model${recipe.modelIds.length === 1 ? "" : "s"}`,
    );
  return parts.join(" · ");
}

function AssemblyPreview({
  items,
  style,
}: {
  items: AssemblyRecipe["items"];
  style: VisualStyle;
}) {
  const first = items.find((i) => i.kind === "component");
  if (!first || first.kind !== "component")
    return <StickyNote size={30} aria-hidden="true" />;
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      {first.asset === "custom" ? (
        <CustomArt customModelId={first.customModelId} color="#6D96BB" />
      ) : (
        <ComponentArt
          preview
          style={style}
          asset={first.asset}
          color={first.asset === "lidar" ? "#E48937" : "#6D96BB"}
        />
      )}
    </svg>
  );
}

/**
 * The Assemblies tab of the library: save the current selection as a
 * device-local reusable assembly, then insert independent copies into any
 * concept. Recipes persist in IndexedDB and travel as portable files that
 * carry their uploaded models.
 */
export function AssembliesPanel({
  editor,
  style = "realistic",
  store,
  modelRepository,
  onModelsChange,
}: {
  editor: Editor;
  style?: VisualStyle;
  store?: AssemblyStore;
  modelRepository?: ModelRepository;
  /** Notified after an import restores uploaded models, so shared model
   * lists (e.g. the Models tab) can refresh. */
  onModelsChange?: () => void;
}) {
  const [assemblyStore] = useState(() => store ?? browserAssemblyStore());
  const [models] = useState(() => modelRepository ?? browserModelRepository());
  const [recipes, setRecipes] = useState<AssemblyRecipe[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [saveName, setSaveName] = useState("");
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [portChoices, setPortChoices] = useState<PortChoice[]>([]);

  const capture = useMemo(
    () => captureSelection(editor.project, editor.selectedIds),
    [editor.project, editor.selectedIds],
  );

  // Boundary candidates reset with the selection; labels and checkboxes are
  // the user's call and survive until the selection itself changes.
  useEffect(() => {
    setPortChoices(
      capture.ok
        ? capture.candidates.map((candidate) => ({
            selected: true,
            label: candidate.port.label,
          }))
        : [],
    );
  }, [capture]);

  useEffect(() => {
    let cancelled = false;
    assemblyStore
      .list()
      .then((rows) => {
        if (!cancelled) setRecipes(rows);
      })
      .catch((error) => {
        if (!cancelled)
          setLoadError(
            error instanceof Error
              ? error.message
              : "Saved assemblies could not be read from this device.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [assemblyStore]);

  const refresh = useCallback(async () => {
    try {
      setRecipes(await assemblyStore.list());
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Saved assemblies could not be read from this device.",
      );
    }
  }, [assemblyStore]);

  async function saveSelection() {
    // A gesture owns a preview project (e.g. a live simulation); capturing
    // mid-gesture would snapshot transient poses, so saving waits.
    if (!capture.ok || saving || editor.isGesturing) return;
    // Only the confirmed boundary endpoints travel, under their edited labels.
    const ports = capture.candidates
      .filter((_, index) => portChoices[index]?.selected)
      .map((candidate, index) => {
        const edited = portChoices[index]?.label ?? "";
        const label = edited.replace(/\s+/g, " ").trim().slice(0, 100);
        return { ...candidate.port, label: label || candidate.port.label };
      });
    if (ports.length > 64) {
      setStatus({
        kind: "error",
        text: "An assembly can expose at most 64 boundary endpoints. Uncheck some and save again.",
      });
      return;
    }
    const { ports: _allCandidates, ...carried } = capture.draft;
    const draft: AssemblyDraft = {
      ...carried,
      ...(ports.length ? { ports } : {}),
    };
    setSaving(true);
    setStatus(null);
    const now = new Date().toISOString();
    const recipe: AssemblyRecipe = {
      id: createId(),
      name: saveName.trim()
        ? assemblyName(saveName)
        : defaultAssemblyName(capture.draft),
      createdAt: now,
      updatedAt: now,
      ...draft,
    };
    try {
      await assemblyStore.save(recipe);
      await refresh();
      setSaveName("");
      setStatus({
        kind: "success",
        text: `Saved “${recipe.name}” (${selectionSummary(draft)}).`,
      });
    } catch (error) {
      setStatus({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "The assembly could not be saved on this device.",
      });
    } finally {
      setSaving(false);
    }
  }

  function insert(recipe: AssemblyRecipe) {
    const outcome = insertAssemblyInto(editor, recipe);
    setStatus(
      outcome.ok
        ? {
            kind: "success",
            text: `Inserted “${recipe.name}” and selected the copy.`,
          }
        : { kind: "error", text: outcome.error },
    );
  }

  async function commitRename() {
    if (!renaming) return;
    const { id, name } = renaming;
    setRenaming(null);
    if (!name.trim()) return;
    try {
      await assemblyStore.rename(id, name);
      await refresh();
    } catch (error) {
      setStatus({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "The assembly could not be renamed.",
      });
    }
  }

  async function removeRecipe(recipe: AssemblyRecipe) {
    setConfirmingDelete(null);
    try {
      await assemblyStore.remove(recipe.id);
      await refresh();
      setStatus({ kind: "success", text: `Deleted “${recipe.name}”.` });
    } catch (error) {
      setStatus({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "The assembly could not be deleted.",
      });
    }
  }

  async function exportRecipe(recipe: AssemblyRecipe) {
    setStatus(null);
    try {
      const { included, missing } = await downloadAssemblyBundle(
        recipe,
        models,
      );
      setStatus(
        missing
          ? {
              kind: "warning",
              text: `Exported “${recipe.name}”, but ${missing} uploaded model${missing === 1 ? " is" : "s are"} missing on this device and could not be included.`,
            }
          : {
              kind: "success",
              text: `Exported “${recipe.name}” with ${included} uploaded model${included === 1 ? "" : "s"}.`,
            },
      );
    } catch (error) {
      setStatus({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "The assembly could not be exported.",
      });
    }
  }

  async function importFile(file: File | undefined) {
    if (!file || importing) return;
    setImporting(true);
    setStatus(null);
    try {
      const text = await file.text();
      const parsed = parseAssemblyBundle(text);
      // One all-or-nothing device write: the bundled model bytes and the
      // gallery recipe commit together in one transaction, conflicts get
      // fresh ids the recipe is remapped onto, and a full gallery or model
      // cap rolls everything back. Import never mutates the open concept, so
      // a project switch mid-import cannot leak the assembly elsewhere.
      const { recipe, metas } = await assemblyStore.importRecipe(
        parsed.draft,
        parsed.models,
      );
      for (const meta of metas) registerModel(meta);
      await refresh();
      if (metas.length) onModelsChange?.();
      setStatus({
        kind: "success",
        text: `Imported “${recipe.name}”${metas.length ? ` with ${metas.length} uploaded model${metas.length === 1 ? "" : "s"}` : ""}.`,
      });
    } catch (error) {
      setStatus({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "The assembly file could not be imported.",
      });
    } finally {
      setImporting(false);
    }
  }

  const rows = recipes ?? [];

  return (
    <section className="assemblies-panel" aria-label="Reusable assemblies">
      <p className="library-hint">
        Save a selection once, then insert independent copies into any concept
        on this device. Assemblies can also be exported as files that carry
        their uploaded models.
      </p>
      <div className="assembly-save">
        <label>
          <span>Assembly name</span>
          <input
            type="text"
            aria-label="Assembly name"
            placeholder="From selection"
            value={saveName}
            maxLength={80}
            onChange={(e) => setSaveName(e.target.value)}
          />
        </label>
        <button
          className="assembly-save-button"
          disabled={!capture.ok || saving || editor.isGesturing}
          onClick={saveSelection}
        >
          <Save size={15} />
          {saving ? "Saving…" : "Save selection"}
        </button>
      </div>
      <p
        className={
          capture.ok
            ? "assembly-selection"
            : "assembly-selection assembly-selection--empty"
        }
      >
        {capture.ok
          ? `Selection: ${selectionSummary(capture.draft)}.`
          : capture.failure.message}
      </p>
      {capture.ok && capture.candidates.length > 0 && (
        <div className="assembly-ports">
          <div className="assembly-ports-title">Boundary endpoints</div>
          <p className="assembly-ports-hint">
            Actual part ports this selection wires to the rest of the concept.
            The copy will expose the checked ones under these labels.
          </p>
          {capture.candidates.map((candidate, index) => {
            const choice = portChoices[index] ?? {
              selected: false,
              label: candidate.port.label,
            };
            const context = `${candidate.kind} ${candidate.direction} · to ${candidate.externalLabel}`;
            return (
              <div
                className="assembly-port-choice"
                key={`${candidate.port.itemId} ${candidate.port.portId}`}
              >
                <label className="assembly-port-check">
                  <input
                    type="checkbox"
                    aria-label={`Expose boundary endpoint (${context})`}
                    checked={choice.selected}
                    onChange={(e) =>
                      setPortChoices((choices) =>
                        choices.map((current, at) =>
                          at === index
                            ? { ...current, selected: e.target.checked }
                            : current,
                        ),
                      )
                    }
                  />
                  <span>{context}</span>
                </label>
                <input
                  type="text"
                  aria-label={`Boundary label (${context})`}
                  maxLength={100}
                  value={choice.label}
                  disabled={!choice.selected}
                  onChange={(e) =>
                    setPortChoices((choices) =>
                      choices.map((current, at) =>
                        at === index
                          ? { ...current, label: e.target.value }
                          : current,
                      ),
                    )
                  }
                />
              </div>
            );
          })}
        </div>
      )}
      {capture.ok && capture.reviewNotice && (
        <div className="assembly-review-note">
          <p>
            Carries {reviewCountsText(capture.reviewNotice)} allocated to this
            selection.
          </p>
          {capture.reviewNotice.trimmedLinks > 0 && (
            <p>
              {capture.reviewNotice.trimmedLinks === 1
                ? "1 link to hardware outside the selection stays in this concept."
                : `${capture.reviewNotice.trimmedLinks} links to hardware outside the selection stay in this concept.`}
            </p>
          )}
          {capture.reviewNotice.downgraded > 0 && (
            <p>
              {capture.reviewNotice.downgraded === 1
                ? "1 verified assumption is copied as documented or assumed with its source noted — a copy never certifies new hardware."
                : `${capture.reviewNotice.downgraded} verified assumptions are copied as documented or assumed with their sources noted — a copy never certifies new hardware.`}
            </p>
          )}
        </div>
      )}
      {(status || loadError) && (
        <p
          role={status?.kind === "error" || loadError ? "alert" : "status"}
          className={`assembly-status${
            loadError && !status
              ? " assembly-status--error"
              : status
                ? ` assembly-status--${status.kind}`
                : ""
          }`}
        >
          {status ? status.text : loadError}
        </p>
      )}
      <div className="assembly-toolbar">
        <label className={`upload-cta${importing ? " is-busy" : ""}`}>
          <Upload size={15} />
          {importing ? "Importing…" : "Import assembly"}
          <input
            type="file"
            aria-label="Import assembly file"
            accept=".json,.vizio.json,application/json"
            disabled={importing}
            onChange={(e) => {
              importFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <div className="assembly-list">
        {rows.map((recipe) => (
          <div key={recipe.id} className="assembly-row">
            <span className="assembly-preview">
              <AssemblyPreview items={recipe.items} style={style} />
            </span>
            <div className="assembly-details">
              {renaming?.id === recipe.id ? (
                <input
                  type="text"
                  aria-label="Rename assembly"
                  value={renaming.name}
                  maxLength={80}
                  autoFocus
                  onChange={(e) =>
                    setRenaming({ id: recipe.id, name: e.target.value })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                />
              ) : (
                <strong title={recipe.name}>{recipe.name}</strong>
              )}
              <span>{recipeSummary(recipe)}</span>
            </div>
            <div className="assembly-actions">
              {renaming?.id === recipe.id ? (
                <>
                  <button
                    className="icon-button"
                    aria-label="Confirm rename"
                    onClick={commitRename}
                  >
                    <Check size={16} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Cancel rename"
                    onClick={() => setRenaming(null)}
                  >
                    <X size={16} />
                  </button>
                </>
              ) : confirmingDelete === recipe.id ? (
                <span className="assembly-confirm">
                  Delete?
                  <button
                    className="text-button"
                    aria-label={`Confirm delete ${recipe.name}`}
                    onClick={() => removeRecipe(recipe)}
                  >
                    Yes
                  </button>
                  <button
                    className="text-button"
                    aria-label={`Cancel delete ${recipe.name}`}
                    onClick={() => setConfirmingDelete(null)}
                  >
                    No
                  </button>
                </span>
              ) : (
                <>
                  <button
                    className="text-button"
                    aria-label={`Insert ${recipe.name}`}
                    disabled={editor.isGesturing}
                    onClick={() => insert(recipe)}
                  >
                    <Package size={14} />
                    Insert
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Rename ${recipe.name}`}
                    onClick={() =>
                      setRenaming({ id: recipe.id, name: recipe.name })
                    }
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Export ${recipe.name}`}
                    onClick={() => exportRecipe(recipe)}
                  >
                    <Download size={15} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Delete ${recipe.name}`}
                    onClick={() => setConfirmingDelete(recipe.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        {!rows.length && !loadError && (
          <div className="empty-results">
            {recipes === null
              ? "Reading saved assemblies…"
              : "No saved assemblies yet. Select parts on the canvas and save them here."}
          </div>
        )}
      </div>
    </section>
  );
}
