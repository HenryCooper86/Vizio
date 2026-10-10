import { ComponentArt } from "../assets/ComponentArt";
import { TEMPLATES, createTemplate } from "../model/templates";
import { VehicleArt } from "../assets/VehicleArt";
import { Scene } from "../canvas/Scene";
import { contentBounds } from "../editor/geometry";
import { useRef, useState } from "react";
import { Plus, Upload, Trash2, Check } from "lucide-react";
import type { ProjectsController } from "../storage/useProjects";
import { parseImport } from "../storage/repository";
import type { ModelRepository } from "../assets/modelStore";
import { createProject } from "../model/projects";
import { Dialog } from "./Dialog";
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
        const { parseConceptBundle } = await import("../export/bundle");
        const { project, models } = parseConceptBundle(text);
        let restored = 0;
        for (const model of models) {
          try {
            await modelStore.repository.restore(model);
            restored++;
          } catch {
            // Skip duplicates and unreadable records; the project still opens.
          }
        }
        modelStore.refresh();
        if (projects.open(project)) {
          if (restored < models.length)
            setError(
              `${models.length - restored} of ${models.length} uploaded model(s) could not be restored on this device.`,
            );
          else onClose();
        }
      } else {
        const p = parseImport(text);
        if (projects.open(p)) onClose();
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
            onClick={() => {
              if (projects.open(createTemplate(t.id))) onClose();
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
          if (projects.open(createProject(name.trim() || "Untitled concept")))
            onClose();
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
              onClick={() => {
                if (p.id === active || projects.open(p)) onClose();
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
                  onClick={() => {
                    if (projects.remove(p.id)) setDeleting(null);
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
      {projects.unreadable.length > 0 && (
        <p className="dialog-error">
          {projects.unreadable.length} saved record(s) could not be read. They
          have been left untouched; your other projects are available.
        </p>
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
        <span>
          Vizio JSON files{modelStore ? " and concept bundles" : ""}
        </span>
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
