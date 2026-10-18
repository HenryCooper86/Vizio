import { ComponentArt } from "../assets/ComponentArt";
import { TEMPLATES, createTemplate } from "../model/templates";
import { VehicleArt } from "../assets/VehicleArt";
import { Scene } from "../canvas/Scene";
import { contentBounds } from "../editor/geometry";
import { useRef, useState } from "react";
import { Plus, Upload, Trash2, Check, Download } from "lucide-react";
import type { ProjectsController } from "../storage/useProjects";
import { parseImport } from "../storage/repository";
import type { ModelRepository } from "../assets/modelStore";
import { registerModel } from "../assets/modelStore";
import { createProject } from "../model/projects";
import type { Project } from "../model/types";
import { Dialog } from "./Dialog";
import { parseConceptBundle } from "../export/bundle";
/** Point custom-model references at the ids storage actually kept when an
 * atomic restore handed back a fresh id, without mutating the parsed source
 * document. */
function remapCustomModels(
  project: Project,
  ids: Map<string, string>,
): Project {
  const remap = (id: string) => ids.get(id) ?? id;
  return {
    ...project,
    ...(project.vehicle?.customModelId
      ? {
          vehicle: {
            ...project.vehicle,
            customModelId: remap(project.vehicle.customModelId),
          },
        }
      : {}),
    items: project.items.map((item) =>
      item.kind === "component" && item.customModelId
        ? { ...item, customModelId: remap(item.customModelId) }
        : item,
    ),
  };
}
export function ProjectDialog({
  projects,
  active,
  modelStore,
  onClose,
}: {
  projects: ProjectsController;
  active: string;
  modelStore?: { repository: ModelRepository; refresh: () => void };
  onClose: () => void;
}) {
  const [name, setName] = useState(""),
    [deleting, setDeleting] = useState<string | null>(null),
    [discarding, setDiscarding] = useState<string | null>(null),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function importFile(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 48 * 1024 * 1024)
        throw Error("Choose a file smaller than 48 MB.");
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw Error(
          "This file is not valid JSON. Choose a Vizio project export or concept bundle.",
        );
      }
      if (parsed && typeof parsed === "object" && "vizioBundle" in parsed) {
        if (!modelStore)
          throw Error("Model storage is unavailable in this browser.");
        const { project, models } = parseConceptBundle(text);
        // Validate and restore the complete batch before registering metadata.
        // Returned identities are aligned with the input, including conflicts.
        const metas = await modelStore.repository
          .restoreMany(models)
          .catch((error: unknown) => {
            throw Error(
              `Could not restore the uploaded models. The imported concept has not been opened. ${error instanceof Error ? error.message : "Model storage is unavailable."}`,
            );
          });
        const ids = new Map<string, string>();
        metas.forEach((meta, index) => {
          registerModel(meta);
          if (meta.id !== models[index].id) ids.set(models[index].id, meta.id);
        });
        modelStore.refresh();
        const adopted = ids.size ? remapCustomModels(project, ids) : project;
        if (await projects.open(adopted)) onClose();
      } else {
        const p = parseImport(text);
        if (await projects.open(p)) onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open this file.");
    }
    if (input.current) input.current.value = "";
  }
  return (
    <Dialog title="Your concepts" onClose={onClose}>
      <p className="dialog-intro">
        A workspace for every idea. Projects are saved in this browser on this
        device.
      </p>
      <div className="template-grid" aria-label="Starter templates">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            className="template-card"
            onClick={async () => {
              if (await projects.open(createTemplate(t.id))) onClose();
            }}
            aria-label={`Use ${t.name} template`}
          >
            <svg viewBox="0 0 100 100" aria-hidden="true">
              {t.vehicle ? (
                <VehicleArt asset={t.vehicle} view="top" color="#CCD7E1" />
              ) : (
                <ComponentArt asset={t.component} color="#6D96BB" />
              )}
            </svg>
            <strong>{t.name}</strong>
            <small>{t.description}</small>
          </button>
        ))}
      </div>
      <form
        className="project-create"
        onSubmit={(e) => {
          e.preventDefault();
          void projects
            .open(createProject(name.trim() || "Untitled concept"))
            .then((opened) => {
              if (opened) onClose();
            });
        }}
      >
        <input
          aria-label="New project name"
          placeholder="Name your next concept"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="primary-button" type="submit">
          <Plus size={16} /> New concept
        </button>
      </form>
      {projects.projects.map((p) => {
        const bounds = contentBounds(p);
        return (
          <div
            className={`project-row ${p.id === active ? "current" : ""}`}
            key={p.id}
          >
            <button
              className="project-open"
              aria-label={`Open ${p.name}`}
              onClick={async () => {
                if (p.id === active || (await projects.open(p))) onClose();
              }}
            >
              <svg
                className="project-thumb"
                role="img"
                aria-hidden="true"
                viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
              >
                <Scene project={p} idPrefix={`project-${p.id}`} />
              </svg>
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.items.filter((i) => i.kind === "component").length}{" "}
                  components · {new Date(p.updatedAt).toLocaleDateString()}
                </small>
              </span>
              {p.id === active && <Check size={15} />}
            </button>
            {deleting === p.id ? (
              <div className="delete-confirm">
                <span>Delete?</span>
                <button
                  onClick={async () => {
                    if (await projects.remove(p.id)) setDeleting(null);
                  }}
                >
                  Yes
                </button>
                <button onClick={() => setDeleting(null)}>Cancel</button>
              </div>
            ) : (
              <button
                aria-label={`Delete ${p.name}`}
                title="Delete project"
                className="icon-button"
                onClick={() => setDeleting(p.id)}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        );
      })}
      {(projects.unreadable.length > 0 ||
        projects.preservedOriginals.length > 0 ||
        projects.backups.length > 0) && (
        <section className="recovery-section" aria-label="Recovery">
          <h3>Recovery</h3>
          {projects.unreadable.length > 0 && (
            <p className="review-help">
              These saved records could not be read. They stay untouched
              until you export or explicitly delete them; nothing is
              repaired automatically.
            </p>
          )}
          {projects.unreadable.map((record) => (
            <div className="project-row" key={record.id}>
              <span>
                <strong>Unreadable record</strong>
                <small>
                  {record.id} · {Math.max(1, Math.round(record.bytes / 1024))}{" "}
                  KB ·{" "}
                  {record.preserved
                    ? "original preserved"
                    : "original not preserved yet"}
                </small>
              </span>
              <div className="delete-confirm">
                <button
                  aria-label={`Download original for ${record.id}`}
                  title="Download original data"
                  onClick={() => void projects.downloadOriginal(record.id)}
                >
                  <Download size={15} />
                </button>
                {!record.preserved && (
                  <button
                    aria-label={`Retry preservation for ${record.id}`}
                    title="Retry preservation"
                    onClick={() =>
                      void projects.preserveUnreadable(record.id)
                    }
                  >
                    Retry preservation
                  </button>
                )}
                {discarding === record.id ? (
                  <>
                    <span>Delete permanently?</span>
                    <button
                      onClick={async () => {
                        if (await projects.discardUnreadable(record.id))
                          setDiscarding(null);
                      }}
                    >
                      Yes
                    </button>
                    <button onClick={() => setDiscarding(null)}>Cancel</button>
                  </>
                ) : (
                  <button
                    aria-label={`Delete unreadable record ${record.id}`}
                    title="Delete unreadable record"
                    className="icon-button"
                    onClick={() => setDiscarding(record.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
          {projects.preservedOriginals.length > 0 && (
            <div className="project-row">
              <span>
                <strong>Preserved originals</strong>
                <small>
                  Raw bytes kept before unreadable records were repaired or
                  replaced.
                </small>
              </span>
              <div className="delete-confirm">
                {projects.preservedOriginals.map((id) => (
                  <button
                    key={id}
                    aria-label={`Download preserved original for ${id}`}
                    title="Download preserved original"
                    onClick={() => void projects.downloadOriginal(id)}
                  >
                    <Download size={15} />
                    {id.slice(0, 8)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {projects.backups.length > 0 && (
            <div className="project-row">
              <span>
                <strong>Earlier-version originals</strong>
                <small>
                  Preserved raw records from this browser's previous storage
                  era. They are kept as permanent markers; download to
                  export.
                </small>
              </span>
              <div className="delete-confirm">
                {projects.backups.map((key) => (
                  <button
                    key={key}
                    aria-label={`Download earlier-version original ${key}`}
                    title={`Download ${key}`}
                    onClick={() => void projects.downloadBackup(key)}
                  >
                    <Download size={15} />
                    {key.replace(/^vizio\.(project|backup)\./, "")}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
      {(error || projects.error) && (
        <p role="alert" className="dialog-error">
          {error || projects.error}
        </p>
      )}
      <div className="project-actions">
        <button className="text-button" onClick={() => input.current?.click()}>
          <Upload size={15} /> Import project
        </button>
        <span>Vizio JSON files{modelStore ? " and concept bundles" : ""}</span>
      </div>
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept=".json,application/json"
        aria-label="Import project file"
        onChange={(e) => void importFile(e.target.files?.[0])}
      />
    </Dialog>
  );
}
