import { Plus, Trash2 } from "lucide-react";
import { allItems } from "../editor/commands";
import type { Project } from "../model/types";
import {
  type ConceptReview,
  type ReviewDecision,
  type ReviewLinks,
} from "../model/review";
import { createId } from "../model/id";
import { sharedDraftRepository } from "../storage/drafts";
import { TextField } from "./Fields";

/** Shared option lists for every link picker in the concept brief. */
export type LinkOption = { id: string; label: string };

export function reviewLinkOptions(project: Project) {
  const all = allItems(project);
  const items = all.map((i) => ({ id: i.id, label: i.label || i.kind }));
  const hardware = all
    .filter((i) => i.kind !== "note")
    .map((i) => ({ id: i.id, label: i.label || i.kind }));
  const itemName = (id: string) => items.find((i) => i.id === id)?.label ?? id;
  return {
    items,
    hardware,
    connections: project.connections.map((c) => ({
      id: c.id,
      label: `${itemName(c.source)} → ${itemName(c.target)}${c.label ? ` · ${c.label}` : ""}`,
    })),
  };
}

export function requirementLinkOptions(review: ConceptReview): LinkOption[] {
  return review.requirements.map((r, n) => ({
    id: r.id,
    label: `${n + 1}. ${r.text || "Untitled requirement"}`,
  }));
}

export function LinkPicker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string[];
  options: LinkOption[];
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

/** Item and connection links for one review record, using the brief's pickers. */
export function ReviewLinkFields({
  label,
  value,
  items,
  connections,
  onChange,
}: {
  label: string;
  value: ReviewLinks;
  items: LinkOption[];
  connections: LinkOption[];
  onChange: (next: ReviewLinks) => void;
}) {
  return (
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
}

/** What the two planning sections share: the committed document and the
 * dialog's atomic setReview commit, so Undo and stale-write rejection work
 * exactly as they do for requirements and assumptions. */
export type ReviewPlanningProps = {
  project: Project;
  review: ConceptReview;
  commit: (next: ConceptReview) => void;
};

const MAX_FUNCTIONS = 100;

export function ReviewFunctionsSection({
  project,
  review,
  commit,
}: ReviewPlanningProps) {
  const options = reviewLinkOptions(project);
  const requirements = requirementLinkOptions(review);
  const functions = review.functions ?? [];
  return (
    <section className="review-section" aria-label="Function allocation">
      <div className="review-section-heading">
        <h3>03 · Function allocation</h3>
        <button
          disabled={functions.length >= MAX_FUNCTIONS}
          onClick={() =>
            commit({
              ...review,
              functions: [
                ...functions,
                {
                  id: createId(),
                  name: "",
                  input: "",
                  action: "",
                  output: "",
                  requirementIds: [],
                  itemIds: [],
                  connectionIds: [],
                },
              ],
            })
          }
        >
          <Plus size={15} />
          Add function
        </button>
      </div>
      <p className="review-help">
        Describe each function as input → action → output, then allocate the
        hardware and connections that implement it. Function links accept
        vehicles and components, never notes; unlinked functions stay
        unallocated.
      </p>
      {!functions.length && (
        <p className="review-empty">
          No functions yet. Start with one behavior the concept must perform.
        </p>
      )}
      {functions.map((fn, n) => {
        const label = `Function ${n + 1}`;
        const update = (patch: Partial<typeof fn>) =>
          commit({
            ...review,
            functions: functions.map((x) =>
              x.id === fn.id ? { ...x, ...patch } : x,
            ),
          });
        return (
          <div className="review-card" key={fn.id}>
            <div className="review-card-heading">
              <h4>{label}</h4>
              <button
                className="icon-button"
                aria-label={`Remove function ${n + 1}`}
                onClick={() => {
                  sharedDraftRepository()
                    .removeRecord(project.id, fn.id)
                    .catch(() => undefined);
                  commit({
                    ...review,
                    functions: functions.filter((x) => x.id !== fn.id),
                  });
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
            <label className="review-field">
              <span>Name</span>
              <TextField
                key={fn.name}
                label={`${label} name`}
                value={fn.name}
                maxLength={160}
                draftKey={{ projectId: project.id, recordId: fn.id, field: "name" }}
                onCommit={(name) => update({ name })}
              />
            </label>
            <div className="function-io-grid">
              <label className="review-field">
                <span>Input</span>
                <TextField
                  key={fn.input}
                  label={`${label} input`}
                  value={fn.input}
                  maxLength={2000}
                  draftKey={{ projectId: project.id, recordId: fn.id, field: "input" }}
                  onCommit={(input) => update({ input })}
                />
              </label>
              <label className="review-field">
                <span>Action</span>
                <TextField
                  key={fn.action}
                  label={`${label} action`}
                  value={fn.action}
                  multiline
                  maxLength={2000}
                  draftKey={{ projectId: project.id, recordId: fn.id, field: "action" }}
                  onCommit={(action) => update({ action })}
                />
              </label>
              <label className="review-field">
                <span>Output</span>
                <TextField
                  key={fn.output}
                  label={`${label} output`}
                  value={fn.output}
                  maxLength={2000}
                  draftKey={{ projectId: project.id, recordId: fn.id, field: "output" }}
                  onCommit={(output) => update({ output })}
                />
              </label>
            </div>
            <ReviewLinkFields
              label={label}
              value={fn}
              items={options.hardware}
              connections={options.connections}
              onChange={update}
            />
            <LinkPicker
              label={`${label} implemented requirements`}
              value={fn.requirementIds}
              options={requirements}
              onChange={(requirementIds) => update({ requirementIds })}
            />
            {!fn.itemIds.length && (
              <span className="allocation-badge">Unallocated</span>
            )}
          </div>
        );
      })}
    </section>
  );
}

const MAX_DECISIONS = 50;
const MAX_CRITERIA = 12;
const MAX_ALTERNATIVES = 8;

export function ReviewDecisionsSection({
  project,
  review,
  commit,
}: ReviewPlanningProps) {
  const options = reviewLinkOptions(project);
  const requirements = requirementLinkOptions(review);
  const decisions = review.decisions ?? [];
  const drafts = sharedDraftRepository();
  const dropDraft = (recordId: string, field: string) =>
    drafts.remove(project.id, recordId, field).catch(() => undefined);
  return (
    <section className="review-section" aria-label="Decisions">
      <div className="review-section-heading">
        <h3>05 · Decisions</h3>
        <button
          disabled={decisions.length >= MAX_DECISIONS}
          onClick={() =>
            commit({
              ...review,
              decisions: [
                ...decisions,
                {
                  id: createId(),
                  question: "",
                  owner: "",
                  rationale: "",
                  nextAction: "",
                  requirementIds: [],
                  itemIds: [],
                  connectionIds: [],
                  criteria: [],
                  alternatives: [],
                },
              ],
            })
          }
        >
          <Plus size={15} />
          Add decision
        </button>
      </div>
      <p className="review-help">
        Compare the alternatives criterion by criterion, then record the chosen
        option, its owner, rationale, and next action. A blank comparison cell
        stays Unknown; Vizio never turns it into a score.
      </p>
      {!decisions.length && (
        <p className="review-empty">
          No decisions yet. Capture the open choices before they harden into
          assumptions.
        </p>
      )}
      {decisions.map((decision, n) => {
        const label = `Decision ${n + 1}`;
        const update = (patch: Partial<ReviewDecision>) =>
          commit({
            ...review,
            decisions: decisions.map((x) =>
              x.id === decision.id ? { ...x, ...patch } : x,
            ),
          });
        const replace = (next: ReviewDecision) =>
          commit({
            ...review,
            decisions: decisions.map((x) => (x.id === decision.id ? next : x)),
          });
        const alternativeDraftFields = (alternativeId: string) => [
          `alternative:${alternativeId}:label`,
          `alternative:${alternativeId}:description`,
          `alternative:${alternativeId}:evidence`,
          ...decision.criteria.map(
            (c) => `alternative:${alternativeId}:value:${c.id}`,
          ),
        ];
        return (
          <div className="review-card decision-card" key={decision.id}>
            <div className="review-card-heading">
              <h4>{label}</h4>
              <button
                className="icon-button"
                aria-label={`Remove decision ${n + 1}`}
                onClick={() => {
                  for (const criterion of decision.criteria)
                    dropDraft(decision.id, `criterion:${criterion.id}`);
                  for (const alternative of decision.alternatives)
                    for (const field of alternativeDraftFields(alternative.id))
                      dropDraft(decision.id, field);
                  drafts
                    .removeRecord(project.id, decision.id)
                    .catch(() => undefined);
                  commit({
                    ...review,
                    decisions: decisions.filter((x) => x.id !== decision.id),
                  });
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
            <label className="review-field">
              <span>Question</span>
              <TextField
                key={decision.question}
                label={`${label} question`}
                value={decision.question}
                multiline
                maxLength={2000}
                draftKey={{
                  projectId: project.id,
                  recordId: decision.id,
                  field: "question",
                }}
                onCommit={(question) => update({ question })}
              />
            </label>
            <div className="decision-ownership">
              <label className="review-field">
                <span>Owner</span>
                <TextField
                  key={decision.owner}
                  label={`${label} owner`}
                  value={decision.owner}
                  maxLength={160}
                  draftKey={{
                    projectId: project.id,
                    recordId: decision.id,
                    field: "owner",
                  }}
                  onCommit={(owner) => update({ owner })}
                />
              </label>
              <label className="review-field">
                <span>Chosen option</span>
                <select
                  aria-label={`${label} chosen option`}
                  value={decision.selectedAlternativeId ?? ""}
                  onChange={(e) =>
                    update({
                      selectedAlternativeId: e.target.value || undefined,
                    })
                  }
                >
                  <option value="">Not chosen yet</option>
                  {decision.alternatives.map((a, k) => (
                    <option key={a.id} value={a.id}>
                      {k + 1}. {a.label || "Untitled alternative"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="review-field">
              <span>Rationale</span>
              <TextField
                key={decision.rationale}
                label={`${label} rationale`}
                value={decision.rationale}
                multiline
                maxLength={2000}
                draftKey={{
                  projectId: project.id,
                  recordId: decision.id,
                  field: "rationale",
                }}
                onCommit={(rationale) => update({ rationale })}
              />
            </label>
            <label className="review-field">
              <span>Next action</span>
              <TextField
                key={decision.nextAction}
                label={`${label} next action`}
                value={decision.nextAction}
                multiline
                maxLength={2000}
                draftKey={{
                  projectId: project.id,
                  recordId: decision.id,
                  field: "nextAction",
                }}
                onCommit={(nextAction) => update({ nextAction })}
              />
            </label>
            <ReviewLinkFields
              label={label}
              value={decision}
              items={options.items}
              connections={options.connections}
              onChange={update}
            />
            <LinkPicker
              label={`${label} linked requirements`}
              value={decision.requirementIds}
              options={requirements}
              onChange={(requirementIds) => update({ requirementIds })}
            />
            <div className="decision-criteria">
              <div className="decision-subheading">
                <strong>Comparison criteria</strong>
                <button
                  disabled={decision.criteria.length >= MAX_CRITERIA}
                  onClick={() =>
                    replace({
                      ...decision,
                      criteria: [
                        ...decision.criteria,
                        { id: createId(), label: "" },
                      ],
                    })
                  }
                >
                  <Plus size={15} />
                  Add criterion
                </button>
              </div>
              {!decision.criteria.length && (
                <p className="review-help">
                  Add what the alternatives must be compared on.
                </p>
              )}
              {decision.criteria.map((criterion, m) => (
                <div className="criterion-row" key={criterion.id}>
                  <label className="review-field">
                    <span>{`Criterion ${m + 1}`}</span>
                    <TextField
                      key={criterion.label}
                      label={`${label} criterion ${m + 1}`}
                      value={criterion.label}
                      maxLength={160}
                      draftKey={{
                        projectId: project.id,
                        recordId: decision.id,
                        field: `criterion:${criterion.id}`,
                      }}
                      onCommit={(value) =>
                        replace({
                          ...decision,
                          criteria: decision.criteria.map((c) =>
                            c.id === criterion.id ? { ...c, label: value } : c,
                          ),
                        })
                      }
                    />
                  </label>
                  <button
                    className="icon-button"
                    aria-label={`${label} remove criterion ${m + 1}`}
                    onClick={() => {
                      dropDraft(decision.id, `criterion:${criterion.id}`);
                      replace({
                        ...decision,
                        criteria: decision.criteria.filter(
                          (c) => c.id !== criterion.id,
                        ),
                        alternatives: decision.alternatives.map((a) => {
                          if (!(criterion.id in a.values)) return a;
                          const values = { ...a.values };
                          delete values[criterion.id];
                          return { ...a, values };
                        }),
                      });
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
            <div className="decision-alternatives">
              <div className="decision-subheading">
                <strong>Alternatives</strong>
                <button
                  disabled={decision.alternatives.length >= MAX_ALTERNATIVES}
                  onClick={() =>
                    replace({
                      ...decision,
                      alternatives: [
                        ...decision.alternatives,
                        {
                          id: createId(),
                          label: "",
                          description: "",
                          evidence: "",
                          values: {},
                        },
                      ],
                    })
                  }
                >
                  <Plus size={15} />
                  Add alternative
                </button>
              </div>
              {!decision.alternatives.length && (
                <p className="review-help">
                  Add at least two options to compare against the criteria.
                </p>
              )}
              {decision.alternatives.map((alternative, k) => {
                const updateAlternative = (patch: Partial<typeof alternative>) =>
                  replace({
                    ...decision,
                    alternatives: decision.alternatives.map((x) =>
                      x.id === alternative.id ? { ...x, ...patch } : x,
                    ),
                  });
                return (
                  <div className="decision-alternative" key={alternative.id}>
                    <div className="review-card-heading">
                      <h4>{`Alternative ${k + 1}`}</h4>
                      {decision.selectedAlternativeId === alternative.id && (
                        <span className="decision-selected">Selected</span>
                      )}
                      <button
                        className="icon-button"
                        aria-label={`${label} remove alternative ${k + 1}`}
                        onClick={() => {
                          for (const field of alternativeDraftFields(
                            alternative.id,
                          ))
                            dropDraft(decision.id, field);
                          const next: ReviewDecision = {
                            ...decision,
                            alternatives: decision.alternatives.filter(
                              (x) => x.id !== alternative.id,
                            ),
                          };
                          if (next.selectedAlternativeId === alternative.id)
                            next.selectedAlternativeId = undefined;
                          replace(next);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <label className="review-field">
                      <span>Label</span>
                      <TextField
                        key={alternative.label}
                        label={`${label} alternative ${k + 1} label`}
                        value={alternative.label}
                        maxLength={160}
                        draftKey={{
                          projectId: project.id,
                          recordId: decision.id,
                          field: `alternative:${alternative.id}:label`,
                        }}
                        onCommit={(value) => updateAlternative({ label: value })}
                      />
                    </label>
                    <div className="alternative-detail-grid">
                      <label className="review-field">
                        <span>Description</span>
                        <TextField
                          key={alternative.description}
                          label={`${label} alternative ${k + 1} description`}
                          value={alternative.description}
                          multiline
                          maxLength={2000}
                          draftKey={{
                            projectId: project.id,
                            recordId: decision.id,
                            field: `alternative:${alternative.id}:description`,
                          }}
                          onCommit={(value) =>
                            updateAlternative({ description: value })
                          }
                        />
                      </label>
                      <label className="review-field">
                        <span>Evidence</span>
                        <TextField
                          key={alternative.evidence}
                          label={`${label} alternative ${k + 1} evidence`}
                          value={alternative.evidence}
                          multiline
                          maxLength={2000}
                          draftKey={{
                            projectId: project.id,
                            recordId: decision.id,
                            field: `alternative:${alternative.id}:evidence`,
                          }}
                          onCommit={(value) =>
                            updateAlternative({ evidence: value })
                          }
                        />
                      </label>
                    </div>
                    {decision.criteria.map((criterion, m) => {
                      const cell = alternative.values[criterion.id] ?? "";
                      return (
                        <label
                          className="review-field decision-cell"
                          key={criterion.id}
                        >
                          <span>
                            {criterion.label || `Criterion ${m + 1}`}
                            {!cell.trim() && (
                              <em className="unknown-cell">Unknown</em>
                            )}
                          </span>
                          <TextField
                            key={`${criterion.id}:${cell}`}
                            label={`${label} alternative ${k + 1} criterion ${m + 1}`}
                            value={cell}
                            maxLength={2000}
                            draftKey={{
                              projectId: project.id,
                              recordId: decision.id,
                              field: `alternative:${alternative.id}:value:${criterion.id}`,
                            }}
                            onCommit={(value) => {
                              const values = { ...alternative.values };
                              if (value) values[criterion.id] = value;
                              else delete values[criterion.id];
                              updateAlternative({ values });
                            }}
                          />
                        </label>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}
