import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";

const compactQuery = "(max-width: 1099px)";

/** Supporting tools stay inline on desktop and share a compact popover. */
export function StudioTools({
  children,
  panelAction,
}: {
  children: ReactNode;
  panelAction?: ReactNode;
}) {
  const [compact, setCompact] = useState(
    () => window.matchMedia?.(compactQuery).matches ?? false,
  );
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const query = window.matchMedia?.(compactQuery);
    if (!query) return;
    const update = () => {
      setCompact(query.matches);
      setOpen(false);
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <>
      {!compact && panelAction}
      <div className={`studio-tools${compact ? " compact" : ""}`} ref={root}>
        {compact && (
          <button
            ref={trigger}
            className="icon-button studio-tools-trigger"
            aria-label="Studio tools"
            aria-expanded={open}
            title="Studio tools"
            onClick={() => setOpen((value) => !value)}
          >
            <Ellipsis size={20} />
          </button>
        )}
        {(!compact || open) && (
          <div
            className="studio-tools-content"
            role={compact ? "group" : undefined}
            aria-label={compact ? "Studio tools" : undefined}
            onClick={(event) => {
              if (
                compact &&
                (event.target as Element).closest("button") &&
                !(event.target as Element).closest("[data-keep-tools-open]")
              ) {
                // Keep a stable focus origin when the selected tool opens a dialog.
                trigger.current?.focus();
                setOpen(false);
              }
            }}
          >
            {compact && panelAction}
            {children}
          </div>
        )}
      </div>
    </>
  );
}
