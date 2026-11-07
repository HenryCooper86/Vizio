// The warnings badge and its list. Clicking an item points at the problem on
// the diagram (highlight) and selects its first wire or cable, else its first
// part. A warning's `wires` hold wire ids, then cable ids.

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Warning } from "../checks/types";
import type { Cable } from "../design/types";
import type { Selection } from "./useDesign";

export const WARNINGS_FOOTER = "These checks catch common mistakes. They don't guarantee a design is safe.";

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function badgeText(problems: number, todos: number): string {
  if (problems > 0) return `${plural(problems, "problem")}${todos ? ` · ${todos} to finish` : ""}`;
  return todos ? `${todos} to finish` : "No problems";
}

type Props = {
  warnings: Warning[];
  cables: readonly Cable[]; // to tell a warning's cable ids from its wire ids
  onHighlight(h: { parts: string[]; wires: string[] } | null): void;
  onSelect(s: Selection): void;
};

export function WarningsPanel({ warnings, cables, onHighlight, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const badge = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const problems = warnings.filter((w) => w.severity === "problem").length;
  const todos = warnings.length - problems;
  const calm = warnings.length === 0;

  const active = open ? warnings.find((w) => w.id === activeId) : undefined;
  useEffect(() => {
    onHighlight(active ? { parts: active.parts, wires: active.wires } : null);
  }, [active, onHighlight]);
  useEffect(() => () => onHighlight(null), [onHighlight]);

  const close = () => {
    setOpen(false);
    setActiveId(null);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      close();
      badge.current?.focus();
    }
  };
  const pick = (w: Warning) => {
    setActiveId(w.id);
    const first = w.wires[0];
    if (first) onSelect({ kind: cables.some((c) => c.id === first) ? "cable" : "wire", id: first });
    else if (w.parts[0]) onSelect({ kind: "part", id: w.parts[0] });
  };

  return (
    <div className="warnings" data-tour="warnings" onKeyDown={onKeyDown}>
      <button
        ref={badge}
        type="button"
        className={`warn-badge ${calm ? "is-calm" : problems ? "is-problem" : "is-todo"}`}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {problems > 0 && <span aria-hidden>⚠ </span>}
        {badgeText(problems, todos)}
      </button>
      {open && (
        <section id={listId} className="warn-list" aria-label="Warnings">
          {calm ? (
            <p className="warn-none">No problems found.</p>
          ) : (
            <ul>
              {warnings.map((w) => (
                <li key={w.id}>
                  <button
                    type="button"
                    className={`warn-item ${w.severity === "todo" ? "is-todo" : "is-problem"}`}
                    aria-pressed={w.id === activeId}
                    onClick={() => pick(w)}
                  >
                    {w.severity === "todo" && <span className="warn-tag">To finish</span>}
                    <strong>{w.what}</strong>
                    <span>{w.why}</span>
                    <span>Fix: {w.fix}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="warn-footer">{WARNINGS_FOOTER}</p>
        </section>
      )}
    </div>
  );
}
