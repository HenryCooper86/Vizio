import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { useDraft } from "../storage/useDraft";
import type { DraftKey } from "../storage/drafts";
export function TextField({
  value,
  onCommit,
  label,
  multiline = false,
  maxLength = 160,
  disabled = false,
  draftKey,
}: {
  value: string;
  onCommit: (v: string) => void;
  label: string;
  multiline?: boolean;
  maxLength?: number;
  disabled?: boolean;
  /** Opt into long-form draft preservation for this field: uncommitted
   * text is kept per project+record+field and offered back on reopen with
   * an explicit Restore/Discard, never applied automatically. */
  draftKey?: DraftKey;
}) {
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  const input = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const { recovered, conflict, storage, restore, discard } = useDraft(
    draftKey ?? null,
    value,
    draft,
  );
  useEffect(() => setDraft(value), [value]);
  const shared = {
    value: draft,
    "aria-label": label,
    disabled,
    maxLength,
    ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      input.current = el;
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(e.target.value),
    onBlur: () => {
      if (!cancelled.current && draft !== value) onCommit(draft);
      cancelled.current = false;
      setDraft(value);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        cancelled.current = true;
        setDraft(value);
        (e.target as HTMLElement).blur();
        (e.target as HTMLElement)
          .closest<HTMLElement>('[role="dialog"]')
          ?.focus();
      }
      if (e.key === "Enter" && !multiline) (e.target as HTMLElement).blur();
    },
  };
  const field = multiline ? (
    <textarea {...shared} rows={6} />
  ) : (
    <input {...shared} />
  );
  const warning =
    storage !== "ok" && draft !== value ? (
      <span className="field-draft-warning" role="alert">
        {storage === "over-cap"
          ? "This text is too long to keep as a recoverable draft. Commit it or copy it somewhere safe."
          : "Draft storage is unavailable on this device. Commit this text or copy it somewhere safe."}
      </span>
    ) : null;
  if (!recovered)
    return warning ? (
      <>
        {field}
        {warning}
      </>
    ) : (
      field
    );
  return (
    <>
      {field}
      {warning}
      <span className="field-draft-notice" role="status">
        An unsaved draft from{" "}
        {new Date(recovered.savedAt).toLocaleTimeString()} is kept for this
        field.
        {conflict && " The saved text changed after this draft was written."}{" "}
        <button
          type="button"
          onClick={() => {
            setDraft(recovered.content);
            restore();
            input.current?.focus();
          }}
        >
          Restore draft
        </button>
        <button type="button" onClick={discard}>
          Discard draft
        </button>
      </span>
    </>
  );
}
export function NumberField({
  value,
  onCommit,
  label,
  disabled = false,
  precision = 2,
  ...props
}: {
  value: number;
  onCommit: (v: number) => void;
  label: string;
  disabled?: boolean;
  /** Exact mode preserves small/non-integer model parameters without display rounding. */
  precision?: number | "exact";
} & Pick<InputHTMLAttributes<HTMLInputElement>, "min" | "max" | "step">) {
  const formatted = precision === "exact" ? String(value) : String(Number(value.toFixed(precision)));
  const [draft, setDraft] = useState(formatted);
  const edited = useRef(false);
  const cancelled = useRef(false);
  useEffect(() => {
    setDraft(formatted);
    edited.current = false;
  }, [value, formatted]);
  return (
    <input
      type="number"
      aria-label={label}
      value={draft}
      disabled={disabled}
      {...props}
      onChange={(e) => {
        edited.current = true;
        setDraft(e.target.value);
      }}
      onBlur={() => {
        const n = Number(draft);
        if (
          edited.current &&
          !cancelled.current &&
          draft.trim() &&
          Number.isFinite(n) &&
          n !== value
        )
          onCommit(n);
        cancelled.current = false;
        edited.current = false;
        setDraft(formatted);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.stopPropagation();
          cancelled.current = true;
          setDraft(String(value));
          e.currentTarget.blur();
          e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus();
        }
      }}
    />
  );
}
