import { useEffect, useRef, useState } from "react";
import {
  Download,
  ChevronDown,
  Image,
  FileCode2,
  Braces,
  LoaderCircle,
  ListTree,
} from "lucide-react";
import type { Project } from "../model/types";
import { SummaryDialog } from "./SummaryDialog";
export function ExportMenu({
  project,
  onError,
}: {
  project: Project;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [summary, setSummary] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        root.current
          ?.querySelector<HTMLButtonElement>(".primary-button")
          ?.focus();
      }
    };
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  async function run(format: "svg" | "png" | "json") {
    try {
      const { downloadJson, downloadPng, downloadSvg } =
        await import("../export/export");
      if (format === "png") {
        setBusy(true);
        await downloadPng(project);
      } else if (format === "svg") {
        setBusy(true);
        await downloadSvg(project);
      } else downloadJson(project);
      setOpen(false);
    } catch (e) {
      onError(
        e instanceof Error ? e.message : "Export failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="export-wrapper" ref={root}>
      <button
        className="primary-button"
        aria-label="Export concept"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Download size={15} />
        <span className="export-label">Export</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="popover" aria-label="Export options">
          <button onClick={() => void run("png")} disabled={busy}>
            {busy ? <LoaderCircle size={19} /> : <Image size={19} />}
            <span>
              <strong>{busy ? "Creating image…" : "2D PNG image"}</strong>
              <small>For presentations & proposals</small>
            </span>
          </button>
          <button onClick={() => void run("svg")} disabled={busy}>
            <FileCode2 size={19} />
            <span>
              <strong>2D SVG drawing</strong>
              <small>
                {project.visualStyle === "cad" ||
                project.visualStyle === "stylized"
                  ? "Scalable vector artwork"
                  : "Includes rendered model artwork"}
              </small>
            </span>
          </button>
          <button onClick={() => void run("json")} disabled={busy}>
            <Braces size={19} />
            <span>
              <strong>Editable project</strong>
              <small>JSON backup to open again</small>
            </span>
          </button>
          <button
            onClick={() => {
              setOpen(false);
              setSummary(true);
            }}
            disabled={busy}
          >
            <ListTree size={19} />
            <span>
              <strong>Wiring summary</strong>
              <small>Components, mounts & connections</small>
            </span>
          </button>
        </div>
      )}
      {summary && (
        <SummaryDialog
          project={project}
          onClose={() => setSummary(false)}
          onError={onError}
        />
      )}
    </div>
  );
}
