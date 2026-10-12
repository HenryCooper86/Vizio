import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Download,
  ChevronDown,
  Image,
  FileCode2,
  Braces,
  LoaderCircle,
  ListTree,
  Link2,
  Package,
  ClipboardList,
} from "lucide-react";
import type { Project } from "../model/types";
import type { ModelRepository } from "../assets/modelStore";
import { SummaryDialog } from "./SummaryDialog";
import { Dialog } from "./Dialog";
const ReviewReportDialog = lazy(() => import("./ReviewReportDialog"));
export function ExportMenu({
  project,
  onError,
  bundleStore,
}: {
  project: Project;
  onError: (message: string) => void;
  bundleStore?: Pick<ModelRepository, "load">;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [summary, setSummary] = useState(false),
    [report, setReport] = useState(false),
    [share, setShare] = useState(false);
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
  async function runBundle() {
    if (!bundleStore) return;
    try {
      setBusy(true);
      const { downloadConceptBundle } = await import("../export/bundle");
      const result = await downloadConceptBundle(project, bundleStore);
      if (result.missing)
        onError(
          `Bundle saved, but ${result.missing} referenced model${result.missing === 1 ? "" : "s"} no longer exist${result.missing === 1 ? "s" : ""} on this device and ${result.missing === 1 ? "was" : "were"} skipped.`,
        );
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
        title="Export concept"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Download size={16} />
        <span className="export-label">Export</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="popover" aria-label="Export options">
          <button
            onClick={() => {
              setOpen(false);
              setReport(true);
            }}
            disabled={busy}
          >
            <ClipboardList size={16} />
            <span>
              <strong>Engineering review report</strong>
              <small>Brief, evidence, hardware & findings</small>
            </span>
          </button>
          <button onClick={() => void run("png")} disabled={busy}>
            {busy ? <LoaderCircle size={16} /> : <Image size={16} />}
            <span>
              <strong>{busy ? "Creating image…" : "2D PNG image"}</strong>
              <small>For presentations & proposals</small>
            </span>
          </button>
          <button onClick={() => void run("svg")} disabled={busy}>
            <FileCode2 size={16} />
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
            <Braces size={16} />
            <span>
              <strong>Editable project</strong>
              <small>JSON backup to open again</small>
            </span>
          </button>
          <button
            onClick={() => {
              setOpen(false);
              setShare(true);
            }}
            disabled={busy}
          >
            <Link2 size={16} />
            <span>
              <strong>Share link</strong>
              <small>The whole concept in a URL</small>
            </span>
          </button>
          {bundleStore && (
            <button onClick={() => void runBundle()} disabled={busy}>
              {busy ? <LoaderCircle size={16} /> : <Package size={16} />}
              <span>
                <strong>{busy ? "Creating bundle…" : "Concept bundle"}</strong>
                <small>Project + uploaded models in one file</small>
              </span>
            </button>
          )}
          <button
            onClick={() => {
              setOpen(false);
              setSummary(true);
            }}
            disabled={busy}
          >
            <ListTree size={16} />
            <span>
              <strong>Wiring summary</strong>
              <small>Components, mounts & connections</small>
            </span>
          </button>
        </div>
      )}
      {share && (
        <ShareLinkDialog
          project={project}
          onClose={() => setShare(false)}
          onError={onError}
        />
      )}
      {summary && (
        <SummaryDialog
          project={project}
          onClose={() => setSummary(false)}
          onError={onError}
        />
      )}
      {report && (
        <Suspense
          fallback={
            <span className="sr-only" role="status">
              Opening review report…
            </span>
          }
        >
          <ReviewReportDialog
            key={project.id}
            project={project}
            onClose={() => setReport(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

function ShareLinkDialog({
  project,
  onClose,
  onError,
}: {
  project: Project;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const [url, setUrl] = useState(""),
    [copied, setCopied] = useState(false),
    [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { encodeShareLink } = await import("../export/share");
        const link = await encodeShareLink(project);
        if (!cancelled) setUrl(link);
      } catch (e) {
        if (!cancelled) {
          onError(
            e instanceof Error ? e.message : "The link could not be created.",
          );
          onClose();
          return;
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [project, onError, onClose]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onError(
        "Copying is unavailable in this browser. Select the link text and copy it manually.",
      );
    }
  }
  return (
    <Dialog title="Share link" onClose={onClose}>
      <div className="summary-body">
        <p className="summary-intro">
          The whole concept travels inside this link — no files, no server.
          Uploaded models don't travel in links; share a concept bundle for
          those.
        </p>
        <textarea
          className="share-link-field"
          readOnly
          aria-label="Share link"
          value={ready ? url : "Compressing the concept…"}
          rows={3}
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="summary-actions">
          <button onClick={() => void copy()} disabled={!ready}>
            <Link2 size={16} /> {copied ? "Copied" : "Copy link"}
          </button>
          <button
            className="primary-button"
            onClick={onClose}
            disabled={!ready}
          >
            Done
          </button>
        </div>
      </div>
    </Dialog>
  );
}
