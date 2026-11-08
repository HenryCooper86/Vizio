// The strip at the top of the diagram while a wire started by touch waits for
// its other end: which pin was tapped and what to do next, or a short message
// about the last tap. Screen readers hear the same words through the
// diagram's announcer, so this strip is not a live region of its own.

import { useUi } from "../i18n/LangProvider";

type Props = {
  text: string;
  /** A message about the last tap, shown under the text (the waiting pin stays named). */
  note?: string;
  /** Open the waiting pin's card. Left out when no wire is waiting. */
  onDetails?(): void;
  /** What is waiting for its other end, if anything: Cancel is named for it, or "Dismiss" when nothing waits. */
  waiting?: "wire" | "cable";
  onCancel(): void;
};

export function WireHint({ text, note, onDetails, waiting, onCancel }: Props) {
  const t = useUi().hint;
  return (
    <div className="wire-hint" data-wire-hint="" data-waiting={waiting}>
      <div className="wire-hint-text">
        <p>{text}</p>
        {note && <p className="wire-hint-note">{note}</p>}
      </div>
      <div className="wire-hint-actions">
        {onDetails && (
          <button type="button" className="icon-btn" onClick={onDetails}>
            {t.details}
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label={waiting ? (waiting === "cable" ? t.cancelCable : t.cancelWire) : t.dismiss}
          onClick={onCancel}
        >
          {waiting ? t.cancel : t.dismiss}
        </button>
      </div>
    </div>
  );
}
