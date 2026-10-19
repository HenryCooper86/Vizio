import { FileText, Plus, Trash2 } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { emptyReview, type ConceptReview } from "../model/review";
import { createId } from "../model/id";
import { sharedDraftRepository } from "../storage/drafts";
import { BRIEF_FIELDS } from "../export/review";
import { TextField } from "./Fields";
import { Dialog } from "./Dialog";
import { AssemblyInterfacesPanel } from "./AssemblyInterfacesPanel";
import { InterfaceWorkbench } from "./InterfaceWorkbench";
import { ReviewEvidencePanel } from "./ReviewEvidencePanel";
import {
  LinkPicker,
  requirementLinkOptions,
  reviewLinkOptions,
  ReviewFunctionsSection,
  ReviewDecisionsSection,
  ReviewLinkFields,
} from "./ReviewPlanningSections";
import "./concept-review.css";

export default function ConceptReviewDialog({
  editor,
  onClose,
  onPreviewReport,
}: {
  editor: Editor;
  onClose: () => void;
  onPreviewReport: () => void;
}) {
  const project = editor.committedProject,
    review = project.review ?? emptyReview();
  const expectedReview = JSON.stringify(project.review ?? null);
  const commit = (next: ConceptReview) =>
    editor.dispatch({
      type: "setReview",
      projectId: project.id,
      expectedReview,
      review: next,
    });
  const linkOptions = reviewLinkOptions(project);
  const requirements = requirementLinkOptions(review);
  return (
    <Dialog title="Concept brief" onClose={onClose}>
      {editor.isGesturing && (
        <p role="status">
          Finish the active edit or Reset / Keep the simulation pose before
          editing the brief.
        </p>
      )}
      <fieldset className="concept-review" disabled={editor.isGesturing}>
        <div className="review-intro">
          <div>
            <span className="review-eyebrow">CONCEPT → ENGINEERING REVIEW</span>
            <p>
              Describe the outcome, allocate requirements, and record what still
              needs evidence.
            </p>
          </div>
          <button className="primary-button" onClick={onPreviewReport}>
            <FileText size={16} />
            Preview review report
          </button>
        </div>
        <section className="review-section">
          <div className="review-section-heading">
            <h3>01 · Concept brief</h3>
            <small>{project.name}</small>
          </div>
          <div className="brief-grid">
            {BRIEF_FIELDS.map(([key, label]) => (
              <label className="review-field" key={key}>
                <span>{label}</span>
                <TextField
                  key={`${project.id}:${review.brief[key]}`}
                  label={label}
                  value={review.brief[key]}
                  multiline
                  maxLength={key === "targetUser" ? 1000 : 2000}
                  draftKey={{ projectId: project.id, recordId: "brief", field: key }}
                  onCommit={(value) =>
                    commit({
                      ...review,
                      brief: { ...review.brief, [key]: value },
                    })
                  }
                />
              </label>
            ))}
          </div>
          <div className="report-header-fields">
            {(
              [
                ["author", "Report author"],
                ["recipient", "Report recipient"],
              ] as const
            ).map(([key, label]) => (
              <label className="review-field" key={key}>
                <span>{label}</span>
                <TextField
                  key={`${key}:${review.report?.[key] ?? ""}`}
                  label={label}
                  value={review.report?.[key] ?? ""}
                  maxLength={160}
                  draftKey={{
                    projectId: project.id,
                    recordId: "report",
                    field: key,
                  }}
                  onCommit={(value) =>
                    commit({
                      ...review,
                      report: {
                        author: review.report?.author ?? "",
                        recipient: review.report?.recipient ?? "",
                        [key]: value,
                      },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </section>
        <section className="review-section">
          <div className="review-section-heading">
            <h3>02 · Requirements</h3>
            <button
              disabled={review.requirements.length >= 100}
              onClick={() =>
                commit({
                  ...review,
                  requirements: [
                    ...review.requirements,
                    {
                      id: createId(),
                      text: "",
                      verification: "",
                      itemIds: [],
                      connectionIds: [],
                    },
                  ],
                })
              }
            >
              <Plus size={15} />
              Add requirement
            </button>
          </div>
          <p className="review-help">
            Link the parts and connections that support each requirement.
            Unlinked requirements remain unallocated. Use Cmd/Ctrl to select
            several links.
          </p>
          {!review.requirements.length && (
            <p className="review-empty">
              No requirements yet. Start with a behavior the concept must
              achieve.
            </p>
          )}
          {review.requirements.map((r, n) => {
            const label = `Requirement ${n + 1}`;
            const update = (patch: Partial<typeof r>) =>
              commit({
                ...review,
                requirements: review.requirements.map((x) =>
                  x.id === r.id ? { ...x, ...patch } : x,
                ),
              });
            return (
              <div className="review-card" key={r.id}>
                <div className="review-card-heading">
                  <h4>{label}</h4>
                  <button
                    className="icon-button"
                    aria-label={`Remove requirement ${n + 1}`}
                    onClick={() => {
                      sharedDraftRepository()
                        .removeRecord(project.id, r.id)
                        .catch(() => undefined);
                      commit({
                        ...review,
                        requirements: review.requirements.filter(
                          (x) => x.id !== r.id,
                        ),
                        assumptions: review.assumptions.map((a) => ({
                          ...a,
                          requirementIds: a.requirementIds.filter(
                            (id) => id !== r.id,
                          ),
                        })),
                        ...(review.functions
                          ? {
                              functions: review.functions.map((f) => ({
                                ...f,
                                requirementIds: f.requirementIds.filter(
                                  (id) => id !== r.id,
                                ),
                              })),
                            }
                          : {}),
                        ...(review.decisions
                          ? {
                              decisions: review.decisions.map((d) => ({
                                ...d,
                                requirementIds: d.requirementIds.filter(
                                  (id) => id !== r.id,
                                ),
                              })),
                            }
                          : {}),
                      });
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <label className="review-field">
                  <span>Statement</span>
                  <TextField
                    key={r.text}
                    label={`${label} statement`}
                    value={r.text}
                    multiline
                    maxLength={1000}
                    draftKey={{
                      projectId: project.id,
                      recordId: r.id,
                      field: "text",
                    }}
                    onCommit={(text) => update({ text })}
                  />
                </label>
                <label className="review-field">
                  <span>Verification plan</span>
                  <TextField
                    key={r.verification}
                    label={`${label} verification plan`}
                    value={r.verification}
                    multiline
                    maxLength={2000}
                    draftKey={{
                      projectId: project.id,
                      recordId: r.id,
                      field: "verification",
                    }}
                    onCommit={(verification) => update({ verification })}
                  />
                </label>
                <ReviewLinkFields
                  label={label}
                  value={r}
                  items={linkOptions.items}
                  connections={linkOptions.connections}
                  onChange={update}
                />
                {!r.itemIds.length && !r.connectionIds.length && (
                  <span className="allocation-badge">Unallocated</span>
                )}
              </div>
            );
          })}
        </section>
        <ReviewFunctionsSection
          project={project}
          review={review}
          commit={commit}
        />
        <section className="review-section">
          <div className="review-section-heading">
            <h3>04 · Assumptions & evidence</h3>
            <button
              disabled={review.assumptions.length >= 100}
              onClick={() =>
                commit({
                  ...review,
                  assumptions: [
                    ...review.assumptions,
                    {
                      id: createId(),
                      text: "",
                      status: "unknown",
                      evidence: "",
                      itemIds: [],
                      connectionIds: [],
                      requirementIds: [],
                    },
                  ],
                })
              }
            >
              <Plus size={15} />
              Add assumption
            </button>
          </div>
          <p className="review-help">
            Record the source or result behind a claim. Evidence status is
            declared by you; Vizio does not verify it.
          </p>
          {!review.assumptions.length && (
            <p className="review-empty">
              No assumptions recorded. Capture unanswered questions and proposed
              choices.
            </p>
          )}
          {review.assumptions.map((a, n) => {
            const label = `Assumption ${n + 1}`;
            const update = (patch: Partial<typeof a>) =>
              commit({
                ...review,
                assumptions: review.assumptions.map((x) =>
                  x.id === a.id ? { ...x, ...patch } : x,
                ),
              });
            return (
              <div className="review-card" key={a.id}>
                <div className="review-card-heading">
                  <h4>{label}</h4>
                  <button
                    className="icon-button"
                    aria-label={`Remove assumption ${n + 1}`}
                    onClick={() => {
                      sharedDraftRepository()
                        .removeRecord(project.id, a.id)
                        .catch(() => undefined);
                      commit({
                        ...review,
                        assumptions: review.assumptions.filter(
                          (x) => x.id !== a.id,
                        ),
                      });
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <label className="review-field">
                  <span>Statement</span>
                  <TextField
                    key={a.text}
                    label={`${label} statement`}
                    value={a.text}
                    multiline
                    maxLength={1000}
                    draftKey={{
                      projectId: project.id,
                      recordId: a.id,
                      field: "text",
                    }}
                    onCommit={(text) => update({ text })}
                  />
                </label>
                <label className="review-field">
                  <span>Evidence status</span>
                  <select
                    aria-label={`${label} evidence status`}
                    value={a.status}
                    onChange={(e) =>
                      update({ status: e.target.value as typeof a.status })
                    }
                  >
                    <option value="unknown">
                      Unknown — needs investigation
                    </option>
                    <option value="assumed">Assumed — proposed choice</option>
                    <option value="documented">
                      Documented — source recorded
                    </option>
                    <option value="verified">Verified — result recorded</option>
                  </select>
                </label>
                <label className="review-field">
                  <span>Evidence / source</span>
                  <TextField
                    key={a.evidence}
                    label={`${label} evidence`}
                    value={a.evidence}
                    multiline
                    maxLength={2000}
                    draftKey={{
                      projectId: project.id,
                      recordId: a.id,
                      field: "evidence",
                    }}
                    onCommit={(evidence) => update({ evidence })}
                  />
                </label>
                <ReviewLinkFields
                  label={label}
                  value={a}
                  items={linkOptions.items}
                  connections={linkOptions.connections}
                  onChange={update}
                />
                <LinkPicker
                  label={`${label} linked requirements`}
                  value={a.requirementIds}
                  options={requirements}
                  onChange={(requirementIds) => update({ requirementIds })}
                />
              </div>
            );
          })}
        </section>
        <ReviewDecisionsSection
          project={project}
          review={review}
          commit={commit}
        />
        <InterfaceWorkbench editor={editor} />
        <AssemblyInterfacesPanel editor={editor} />
        <ReviewEvidencePanel editor={editor} />
        <p className="review-help">
          Edits save with this concept and support Undo from the workspace.
        </p>
      </fieldset>
    </Dialog>
  );
}
