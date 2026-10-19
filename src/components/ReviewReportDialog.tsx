import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { ArrowLeft, Download, FileText } from "lucide-react";
import type { Project } from "../model/types";
import { contentBounds } from "../editor/geometry";
import { Scene } from "../canvas/Scene";
import {
  ReviewReportBaseline,
  ReviewReportContent,
  ReviewReportOptions,
  downloadReviewHtml,
  downloadReviewMarkdown,
} from "../export/review";
import { revisionDiff } from "../model/diff";
import { emptyReview, type ReviewReportMetadata } from "../model/review";
import type { NamedRevision, RevisionRepository } from "../storage/revisions";
import { Dialog } from "./Dialog";
import "./concept-review.css";
import "./report-options.css";

function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function ReviewReportDialog({
  project: sourceProject,
  revisionRepository,
  capture3d,
  onMetadataChange,
  onClose,
  onBack,
}: {
  project: Project;
  /** Saved-revision baseline source, frozen at open with the snapshot. */
  revisionRepository?: RevisionRepository;
  /** PNG data URL of the current real 3D scene, frozen at open. */
  capture3d?: () => Promise<string>;
  /** Returns true only when the metadata was actually saved with the concept. */
  onMetadataChange?: (metadata: ReviewReportMetadata) => boolean;
  onClose: () => void;
  onBack?: () => void;
}) {
  // One report is bound to one design: the snapshot and the callbacks provided
  // when it was opened. Later prop or project changes cannot alter this report.
  const [project] = useState(() => structuredClone(sourceProject));
  const [repository] = useState(() => revisionRepository);
  const [capture] = useState(() => capture3d);
  const [commitMetadata] = useState(() => onMetadataChange);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [revisions, setRevisions] = useState<NamedRevision[]>([]);
  const [unreadableCount, setUnreadableCount] = useState(0);
  const [listing, setListing] = useState(() => !!repository);
  const [listError, setListError] = useState("");
  const [baselineId, setBaselineId] = useState("");
  const [baseline, setBaseline] = useState<ReviewReportBaseline | null>(null);
  const [baselineBusy, setBaselineBusy] = useState(false);
  const [baselineError, setBaselineError] = useState("");
  const [includeDrawing, setIncludeDrawing] = useState(true);
  const [want3d, setWant3d] = useState(false);
  const [image3d, setImage3d] = useState("");
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureError, setCaptureError] = useState("");
  const [metadataError, setMetadataError] = useState("");
  const [author, setAuthor] = useState(project.review?.report?.author ?? "");
  const [recipient, setRecipient] = useState(
    project.review?.report?.recipient ?? "",
  );
  const committed = useRef<ReviewReportMetadata>(
    project.review?.report ?? { author: "", recipient: "" },
  );
  const cancelledField = useRef(false);
  const mounted = useRef(true);
  const baselineToken = useRef(0);
  const captureToken = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!repository) return;
    let active = true;
    repository
      .list(project.id)
      .then((result) => {
        if (!active) return;
        setRevisions(result.revisions);
        setUnreadableCount(result.unreadableCount);
      })
      .catch((e) => {
        if (active)
          setListError(message(e, "Saved revisions could not be listed."));
      })
      .finally(() => {
        if (active) setListing(false);
      });
    return () => {
      active = false;
    };
  }, [repository, project.id]);

  async function selectBaseline(id: string) {
    setBaselineId(id);
    setBaselineError("");
    if (!id) {
      ++baselineToken.current; // any load still in flight is now stale
      setBaselineBusy(false);
      setBaseline(null);
      return;
    }
    if (!repository) return;
    const token = ++baselineToken.current;
    setBaselineBusy(true);
    try {
      const revision = await repository.load(project.id, id);
      if (!mounted.current || token !== baselineToken.current) return;
      setBaseline({
        id: revision.id,
        label: revision.label,
        createdAt: revision.createdAt,
        diff: revisionDiff(revision.project, project),
      });
    } catch (e) {
      if (!mounted.current || token !== baselineToken.current) return;
      // Restore the last RESOLVED baseline; a pending selection has no data.
      setBaselineId(baseline?.id ?? "");
      setBaselineError(
        `${message(e, "This revision could not be loaded.")} The report keeps ${baseline ? "the previously selected baseline" : "no baseline comparison"}.`,
      );
    } finally {
      if (mounted.current && token === baselineToken.current)
        setBaselineBusy(false);
    }
  }

  function toggle3d(include: boolean) {
    setWant3d(include);
    setCaptureError("");
    if (!include || !capture || image3d || captureBusy) return;
    const token = ++captureToken.current;
    setCaptureBusy(true);
    capture()
      .then((url) => {
        if (!mounted.current || token !== captureToken.current) return;
        if (typeof url === "string" && url.startsWith("data:image/png")) {
          setImage3d(url);
        } else {
          setWant3d(false);
          setCaptureError(
            "The 3D view capture returned an unusable image; no 3D figure is included.",
          );
        }
      })
      .catch((e) => {
        if (!mounted.current || token !== captureToken.current) return;
        setWant3d(false);
        setCaptureError(
          `The current 3D view could not be captured: ${message(e, "the capture failed")}.`,
        );
      })
      .finally(() => {
        if (mounted.current && token === captureToken.current)
          setCaptureBusy(false);
      });
  }

  function commitMetadataField(field: "author" | "recipient", value: string) {
    const previous = committed.current;
    if (value === previous[field]) return;
    const next = { ...previous, [field]: value };
    if (!commitMetadata) {
      committed.current = next; // nothing to persist; the report stays explicit
      return;
    }
    try {
      if (commitMetadata(next) === true) {
        committed.current = next;
        setMetadataError("");
      } else {
        setMetadataError(
          "The report details were not saved; the concept changed or is being edited. Try again.",
        );
      }
    } catch (e) {
      setMetadataError(message(e, "The report details could not be saved."));
    }
  }

  const metadataField = (
    field: "author" | "recipient",
    value: string,
    setValue: (v: string) => void,
  ) => ({
    value,
    maxLength: 160,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      setMetadataError("");
      setValue(e.target.value);
    },
    onBlur: () => {
      if (cancelledField.current) {
        cancelledField.current = false;
        return;
      }
      commitMetadataField(field, value);
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        cancelledField.current = true;
        setValue(committed.current[field]);
        e.currentTarget.blur();
      }
      if (e.key === "Enter") e.currentTarget.blur();
    },
  });

  const reportProject = useMemo(() => {
    const review = project.review ?? emptyReview();
    return {
      ...project,
      review: { ...review, report: { author, recipient } },
    };
  }, [project, author, recipient]);

  // One payload drives the preview and both downloads.
  const options: ReviewReportOptions = {
    includeDrawing,
    ...(want3d && image3d ? { image3d } : {}),
    ...(baseline ? { baseline } : {}),
  };

  async function download(format: "html" | "md") {
    setError("");
    setBusy(true);
    try {
      if (format === "html") await downloadReviewHtml(reportProject, options);
      else await downloadReviewMarkdown(reportProject, options);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The report could not be downloaded.",
      );
    } finally {
      setBusy(false);
    }
  }

  const b = contentBounds(project),
    padding = 45;
  return (
    <Dialog title="Engineering review report" onClose={onClose}>
      <div className="review-report-dialog">
        <p className="dialog-intro">
          Preview and downloads use this fixed design snapshot and the options
          below. Reopen the report to include later edits.
        </p>
        <div className="report-options">
          <section className="report-option-group">
            <h3>Baseline revision</h3>
            <label className="report-option">
              <span>Compare against a saved revision</span>
              <select
                aria-label="Baseline revision"
                value={baselineId}
                disabled={!repository || listing}
                onChange={(e) => void selectBaseline(e.target.value)}
              >
                <option value="">None — current concept only</option>
                {revisions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} — saved {r.createdAt}
                  </option>
                ))}
              </select>
            </label>
            {!repository && (
              <p className="review-note">
                Saved-revision baselines are unavailable in this browser.
              </p>
            )}
            {repository && listing && (
              <p role="status" className="review-note">
                Loading saved revisions…
              </p>
            )}
            {repository && !listing && !revisions.length && !listError && (
              <p className="review-note">
                No saved revisions for this concept yet. Save one from Named
                revisions to compare changes.
              </p>
            )}
            {unreadableCount > 0 && (
              <p role="status" className="review-note">
                {unreadableCount} saved{" "}
                {unreadableCount === 1 ? "revision" : "revisions"} on this
                device could not be read and are not offered as baselines.
              </p>
            )}
            {listError && (
              <p role="alert" className="review-error">
                {listError} Saved baselines are unavailable; the report still
                exports the current concept.
              </p>
            )}
            {baselineBusy && (
              <p role="status" className="review-note">
                Loading the selected baseline…
              </p>
            )}
            {baselineError && (
              <p role="alert" className="review-error">
                {baselineError}
              </p>
            )}
          </section>
          <section className="report-option-group">
            <h3>Report details</h3>
            <label className="report-option">
              <span>Author</span>
              <input
                aria-label="Report author"
                placeholder="Who prepared this report"
                {...metadataField("author", author, setAuthor)}
              />
            </label>
            <label className="report-option">
              <span>Recipient</span>
              <input
                aria-label="Report recipient"
                placeholder="Who receives this report"
                {...metadataField("recipient", recipient, setRecipient)}
              />
            </label>
            {metadataError && (
              <p role="alert" className="review-error">
                {metadataError}
              </p>
            )}
            <p className="review-note">
              Author and recipient are local declarations, saved with the
              concept when you leave the field.
            </p>
          </section>
          <section className="report-option-group">
            <h3>Selected views</h3>
            <label className="report-check">
              <input
                type="checkbox"
                checked={includeDrawing}
                onChange={(e) => setIncludeDrawing(e.target.checked)}
              />
              <span>2D concept drawing</span>
            </label>
            <label className="report-check">
              <input
                type="checkbox"
                checked={want3d}
                disabled={!capture}
                onChange={(e) => toggle3d(e.target.checked)}
              />
              <span>Current 3D view (PNG)</span>
            </label>
            {!capture && (
              <p className="review-note">
                The current 3D scene is not available to this report, so no 3D
                figure can be included.
              </p>
            )}
            {captureBusy && (
              <p role="status" className="review-note">
                Capturing the current 3D view…
              </p>
            )}
            {captureError && (
              <p role="alert" className="review-error">
                {captureError}
              </p>
            )}
            <p className="review-note">
              Both views are optional; a text-only report stays valid.
            </p>
          </section>
        </div>
        <div className="report-actions">
          {onBack && (
            <button onClick={onBack}>
              <ArrowLeft size={16} />
              Back to brief
            </button>
          )}
          <button
            className="primary-button"
            disabled={busy || baselineBusy || captureBusy}
            onClick={() => void download("html")}
          >
            <Download size={16} />
            {busy ? "Preparing report…" : "Download HTML report"}
          </button>
          <button
            disabled={busy || baselineBusy || captureBusy}
            onClick={() => void download("md")}
          >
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
          project={reportProject}
          drawing={
            includeDrawing ? (
              <svg
                role="img"
                aria-label="2D concept layout"
                viewBox={`${b.x - padding} ${b.y - padding} ${b.width + padding * 2} ${b.height + padding * 2}`}
              >
                <Scene project={project} idPrefix="review-preview" />
              </svg>
            ) : undefined
          }
          image3d={want3d && image3d ? image3d : undefined}
          baseline={baseline ?? undefined}
        />
      </div>
    </Dialog>
  );
}
