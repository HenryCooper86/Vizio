import { useRef, useState } from "react";
import type { Editor } from "../editor/useEditor";
import { emptyReview } from "../model/review";
import { createId } from "../model/id";
import { useDraft } from "../storage/useDraft";
import { z } from "zod";
import "./engineering.css";

const commentDraftSchema = z.strictObject({
  author: z.string().max(160),
  text: z.string().max(4000),
});
export function RevisionComments({
  editor,
  revisionId,
  revisionLabel,
}: {
  editor: Editor;
  revisionId: string;
  revisionLabel: string;
}) {
  const [author, setAuthor] = useState("");
  const [text, setText] = useState("");
  const project = editor.committedProject;
  const review = project.review ?? emptyReview();
  const comments = review.comments ?? [];
  const input = useRef<HTMLTextAreaElement>(null);
  const recovery = useDraft(
    {
      projectId: project.id,
      recordId: `revision:${revisionId}`,
      field: "comment",
    },
    JSON.stringify({ author: "", text: "" }),
    JSON.stringify({ author, text }),
  );
  const [draftError, setDraftError] = useState("");
  return (
    <section className="revision-comments" aria-label="Revision comments">
      <h3>Review comments · {revisionLabel}</h3>
      <p>
        Comments refer to this immutable revision ({revisionId}), not the latest
        design. Author names and resolutions are local declarations, not
        authenticated sign-off. Comments travel with the concept export.
      </p>
      {(author || text) && recovery.storage !== "ok" && (
        <p role="status">
          This comment draft is kept in memory only ({recovery.storage}). Add
          the comment or copy its text before closing.
        </p>
      )}
      {recovery.recovered && (
        <div role="status">
          An unsaved revision comment is available.
          <button
            type="button"
            onClick={() => {
              try {
                const saved = commentDraftSchema.parse(
                  JSON.parse(recovery.recovered!.content),
                );
                setAuthor(saved.author);
                setText(saved.text);
                recovery.restore();
                input.current?.focus();
              } catch {
                setDraftError(
                  "The stored comment draft is invalid. Discard it to continue.",
                );
              }
            }}
          >
            Restore comment draft
          </button>
          <button type="button" onClick={recovery.discard}>
            Discard comment draft
          </button>
        </div>
      )}
      {draftError && <p role="alert">{draftError}</p>}
      {comments
        .filter((c) => c.revisionId === revisionId)
        .map((comment) => (
          <article key={comment.id}>
            <strong>{comment.author}</strong> ·{" "}
            <time dateTime={comment.createdAt}>
              {new Date(comment.createdAt).toLocaleString()}
            </time>
            <p style={{ whiteSpace: "pre-wrap" }}>{comment.text}</p>
            <label>
              <input
                type="checkbox"
                aria-label={`Resolve comment by ${comment.author}`}
                checked={comment.resolved}
                disabled={editor.isGesturing}
                onChange={(e) =>
                  editor.dispatch({
                    type: "setReview",
                    projectId: project.id,
                    expectedReview: JSON.stringify(project.review ?? null),
                    review: {
                      ...review,
                      comments: comments.map((c) =>
                        c.id === comment.id
                          ? { ...c, resolved: e.target.checked }
                          : c,
                      ),
                    },
                  })
                }
              />
              Resolved
            </label>
            <button
              type="button"
              disabled={editor.isGesturing}
              onClick={() =>
                editor.dispatch({
                  type: "setReview",
                  projectId: project.id,
                  expectedReview: JSON.stringify(project.review ?? null),
                  review: {
                    ...review,
                    comments: comments.filter((c) => c.id !== comment.id),
                  },
                })
              }
            >
              Delete comment by {comment.author}
            </button>
          </article>
        ))}
      <fieldset disabled={editor.isGesturing || comments.length >= 200}>
        <label>
          Author
          <input
            aria-label="Comment author"
            maxLength={160}
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
        </label>
        <label>
          Comment
          <textarea
            ref={input}
            aria-label="Revision comment"
            maxLength={4000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!author.trim()}
          onClick={() => {
            if (!text.trim()) return;
            const next = {
              ...review,
              comments: [
                ...comments,
                {
                  id: createId(),
                  text: text.trim(),
                  author: author.trim(),
                  createdAt: new Date().toISOString(),
                  revisionId,
                  resolved: false,
                },
              ],
            };
            const result = editor.dispatch({
              type: "setReview",
              projectId: project.id,
              expectedReview: JSON.stringify(project.review ?? null),
              review: next,
            });
            if (result && result !== project) {
              setText("");
              setAuthor("");
            }
          }}
        >
          Add revision comment
        </button>
      </fieldset>
      {comments.length >= 200 && (
        <p role="status">This concept has reached its 200-comment limit.</p>
      )}
    </section>
  );
}
