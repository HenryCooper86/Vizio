import type { Editor } from "../editor/useEditor";
import { evidenceFingerprint, evidenceFreshness } from "../model/evidence";
import "./engineering.css";

export function ReviewEvidencePanel({ editor }: { editor: Editor }) {
  const project = editor.committedProject;
  const review = project.review;
  return (
    <section
      className="review-section review-evidence"
      aria-label="Evidence freshness"
    >
      <h3>Evidence freshness</h3>
      <p>
        Confirm evidence against the current allocated design after reviewing
        it. Relevant design, interface, requirement or evidence edits make the
        confirmation stale. Unallocated evidence covers the whole design. This
        is an author declaration, not an independent verification.
      </p>
      {!review?.assumptions.length ? (
        <p>
          Add an assumption and evidence source above to record a review
          baseline.
        </p>
      ) : (
        review.assumptions.map((assumption, index) => {
          const freshness = evidenceFreshness(project, assumption);
          return (
            <article key={assumption.id}>
              <strong>
                Assumption {index + 1}: {assumption.text || "Untitled"}
              </strong>
              <p role="status">
                Freshness:{" "}
                {freshness === "unrecorded"
                  ? "Not recorded"
                  : freshness === "current"
                    ? "Current"
                    : "Stale — review required"}{" "}
                · Author status: {assumption.status}
              </p>
              <button
                type="button"
                disabled={
                  editor.isGesturing ||
                  !assumption.evidence.trim() ||
                  !["documented", "verified"].includes(assumption.status)
                }
                onClick={() => {
                  const snapshot = evidenceFingerprint(project, assumption);
                  editor.dispatch({
                    type: "setReview",
                    projectId: project.id,
                    expectedReview: JSON.stringify(review),
                    review: {
                      ...review,
                      assumptions: review.assumptions.map((a) =>
                        a.id === assumption.id
                          ? { ...a, evidenceSnapshot: snapshot }
                          : a,
                      ),
                    },
                  });
                }}
              >
                Confirm evidence for assumption {index + 1}
              </button>
              {assumption.evidenceSnapshot && (
                <button
                  type="button"
                  disabled={editor.isGesturing}
                  onClick={() => {
                    const { evidenceSnapshot: _, ...without } = assumption;
                    editor.dispatch({
                      type: "setReview",
                      projectId: project.id,
                      expectedReview: JSON.stringify(review),
                      review: {
                        ...review,
                        assumptions: review.assumptions.map((a) =>
                          a.id === assumption.id ? without : a,
                        ),
                      },
                    });
                  }}
                >
                  Clear confirmation for assumption {index + 1}
                </button>
              )}
              {!assumption.evidence.trim() ||
              !["documented", "verified"].includes(assumption.status) ? (
                <p>
                  Record a source and an author status of documented or verified
                  before confirming.
                </p>
              ) : null}
            </article>
          );
        })
      )}
    </section>
  );
}
