import { useState } from "react";
import { ArrowLeft, Download, FileText } from "lucide-react";
import type { Project } from "../model/types";
import { contentBounds } from "../editor/geometry";
import { Scene } from "../canvas/Scene";
import {
  ReviewReportContent,
  downloadReviewHtml,
  downloadReviewMarkdown,
} from "../export/review";
import { Dialog } from "./Dialog";
import "./concept-review.css";

export default function ReviewReportDialog({
  project: sourceProject,
  onClose,
  onBack,
}: {
  project: Project;
  onClose: () => void;
  onBack?: () => void;
}) {
  const [project] = useState(() => structuredClone(sourceProject));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const b = contentBounds(project),
    padding = 45;
  async function download(format: "html" | "md") {
    setError("");
    setBusy(true);
    try {
      if (format === "html") await downloadReviewHtml(project);
      else downloadReviewMarkdown(project);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The report could not be downloaded.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Engineering review report" onClose={onClose}>
      <div className="review-report-dialog">
        <p className="dialog-intro">Preview and downloads use this fixed design snapshot. Reopen the report to include later edits.</p>
        <div className="report-actions">
          {onBack && (
            <button onClick={onBack}>
              <ArrowLeft size={16} />
              Back to brief
            </button>
          )}
          <button
            className="primary-button"
            disabled={busy}
            onClick={() => void download("html")}
          >
            <Download size={16} />
            {busy ? "Preparing report…" : "Download HTML report"}
          </button>
          <button disabled={busy} onClick={() => void download("md")}>
            <FileText size={16} />
            Download Markdown
          </button>
        </div>
        {error && (
          <p role="alert" className="review-error">
            {error}
          </p>
        )}
        <ReviewReportContent
          project={project}
          drawing={
            <svg
              role="img"
              aria-label="2D concept layout"
              viewBox={`${b.x - padding} ${b.y - padding} ${b.width + padding * 2} ${b.height + padding * 2}`}
            >
              <Scene project={project} idPrefix="review-preview" />
            </svg>
          }
        />
      </div>
    </Dialog>
  );
}
