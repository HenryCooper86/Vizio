// The strip at the top of the diagram while a wire started by touch waits for
// its other end: which pin was tapped and what to do next, or a short message
// about the last tap. Screen readers hear the same words through the
// diagram's announcer, so this strip is not a live region of its own.

type Props = {
  text: string;
  /** Open the waiting pin's card. Left out when no wire is waiting. */
  onDetails?(): void;
  onCancel(): void;
};

export function WireHint({ text, onDetails, onCancel }: Props) {
  return (
    <div className="wire-hint" data-wire-hint="">
      <p className="wire-hint-text">{text}</p>
      <div className="wire-hint-actions">
        {onDetails && (
          <button type="button" className="icon-btn" onClick={onDetails}>
            Details
          </button>
        )}
        <button type="button" className="icon-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
