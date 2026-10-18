import { useState } from "react";
import { FileText, Plus, Trash2 } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { allItems } from "../editor/commands";
import {
  emptyReview,
  type ConceptReview,
  type ReviewLinks,
} from "../model/review";
import { createId } from "../model/id";
import { sharedDraftRepository } from "../storage/drafts";
import { BRIEF_FIELDS } from "../export/review";
import { TextField } from "./Fields";
import { Dialog } from "./Dialog";
import ReviewReportDialog from "./ReviewReportDialog";
import { InterfaceWorkbench } from "./InterfaceWorkbench";
import { ReviewEvidencePanel } from "./ReviewEvidencePanel";
import "./concept-review.css";

type Option = { id: string; label: string };
function LinkPicker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string[];
  options: Option[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <label className="review-field">
      <span>{label}</span>
      <select
        multiple
        aria-label={label}
        value={value}
        size={Math.min(4, Math.max(2, options.length))}
        onChange={(e) =>
          onChange(Array.from(e.currentTarget.selectedOptions, (o) => o.value))
        }
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        className="review-clear"
        disabled={!value.length}
        onClick={(e) => {
          e.preventDefault();
          onChange([]);
        }}
      >
        Clear links
      </button>
    </label>
  );
}

export default function ConceptReviewDialog({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState(false);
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
  const items = allItems(project).map((i) => ({
    id: i.id,
    label: i.label || i.kind,
  }));
  const itemName = (id: string) => items.find((i) => i.id === id)?.label ?? id;
  const connections = project.connections.map((c) => ({
    id: c.id,
    label: `${itemName(c.source)} → ${itemName(c.target)}${c.label ? ` · ${c.label}` : ""}`,
  }));
  const links = (
    label: string,
    value: ReviewLinks,
    onChange: (next: ReviewLinks) => void,
  ) => (
    <div className="review-links">
      <LinkPicker
        label={`${label} linked items`}
        value={value.itemIds}
        options={items}
        onChange={(itemIds) => onChange({ ...value, itemIds })}
      />
      <LinkPicker
        label={`${label} linked connections`}
        value={value.connectionIds}
        options={connections}
        onChange={(connectionIds) => onChange({ ...value, connectionIds })}
      />
    </div>
  );
  if (preview)
    return (
      <ReviewReportDialog
        project={project}
        onClose={() => setPreview(false)}
        onBack={() => setPreview(false)}
      />
    );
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
          <button className="primary-button" onClick={() => setPreview(true)}>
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
                {links(label, r, update)}
                {!r.itemIds.length && !r.connectionIds.length && (
                  <span className="allocation-badge">Unallocated</span>
                )}
              </div>
            );
          })}
        </section>
        <section className="review-section">
          <div className="review-section-heading">
            <h3>03 · Assumptions & evidence</h3>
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
                {links(label, a, update)}
                <LinkPicker
                  label={`${label} linked requirements`}
                  value={a.requirementIds}
                  options={review.requirements.map((r, n) => ({
                    id: r.id,
                    label: `${n + 1}. ${r.text || "Untitled requirement"}`,
                  }))}
                  onChange={(requirementIds) => update({ requirementIds })}
                />
              </div>
            );
          })}
        </section>
        <InterfaceWorkbench editor={editor} />
        <ReviewEvidencePanel editor={editor} />
        <p className="review-help">
          Edits save with this concept and support Undo from the workspace.
        </p>
      </fieldset>
    </Dialog>
  );
}
