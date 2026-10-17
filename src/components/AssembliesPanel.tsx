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

  const capture = useMemo(
    () => captureSelection(editor.project, editor.selectedIds),
    [editor.project, editor.selectedIds],
  );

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
      ...capture.draft,
    };
    try {
      await assemblyStore.save(recipe);
      await refresh();
      setSaveName("");
      setStatus({
        kind: "success",
        text: `Saved “${recipe.name}” (${selectionSummary(capture.draft)}).`,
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
