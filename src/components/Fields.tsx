import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
export function TextField({
  value,
  onCommit,
  label,
  multiline = false,
  maxLength = 160,
  disabled = false,
}: {
  value: string;
  onCommit: (v: string) => void;
  label: string;
  multiline?: boolean;
  maxLength?: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  useEffect(() => setDraft(value), [value]);
  const shared = {
    value: draft,
    "aria-label": label,
    disabled,
    maxLength,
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
  return multiline ? <textarea {...shared} rows={6} /> : <input {...shared} />;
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
  precision?: number;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "min" | "max" | "step">) {
  const formatted = String(Number(value.toFixed(precision)));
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
