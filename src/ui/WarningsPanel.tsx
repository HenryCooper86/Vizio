// The warnings badge and its list. Clicking an item points at the problem on
// the diagram (highlight) and selects its first wire or cable, else its first
// part. A warning's `wires` hold wire ids, then cable ids.

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Warning } from "../checks/types";
import type { Cable } from "../design/types";
import { useWarningsHidden } from "../challenges/hiding";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { useLang, useUi } from "../i18n/LangProvider";
import { UI } from "../i18n/ui";
import { checkAnchor } from "../guide/ids";
import type { Selection } from "./useDesign";

export const WARNINGS_FOOTER = UI.en.warnings.footer;

type Props = {
  warnings: Warning[];
  cables: readonly Cable[]; // to tell a warning's cable ids from its wire ids
  onHighlight(h: { parts: string[]; wires: string[] } | null): void;
  onSelect(s: Selection): void;
  /** Opens the assistant on one warning; left out, the rows offer no such button. */
  onAsk?(w: Warning): void;
  /** The assistant fixes one warning (R213); left out (a read-only design), no Fix button. */
  onFix?(w: Warning): void;
};

export function WarningsPanel({ warnings, cables, onHighlight, onSelect, onAsk, onFix }: Props) {
  const ui = useUi();
  const { lang } = useLang();
  const hidden = useWarningsHidden();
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

  // A challenge is on: no badge, no count, no list, only a plain note (the open list closes with it).
  if (hidden)
    return (
      <div className="warnings" data-tour="warnings">
        <p className="warn-hidden" role="status">
          {CHALLENGE_LEAD[lang].hiddenNote}
        </p>
      </div>
    );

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
        {ui.warnings.badge(problems, todos)}
      </button>
      {open && (
        <section id={listId} className="warn-list" aria-label={ui.warnings.region}>
          {calm ? (
            <p className="warn-none">{ui.warnings.none}</p>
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
                    {w.severity === "todo" && <span className="warn-tag">{ui.warnings.toFinish}</span>}
                    <strong>{w.what}</strong>
                    <span>{w.why}</span>
                    <span>
                      {ui.warnings.fix}
                      {w.fix}
                    </span>
                  </button>
                  <a
                    className="warn-more"
                    href={`guide.html#${checkAnchor(w.rule)}`}
                    target="_blank"
                    rel="noopener"
                  >
                    {ui.warnings.learnMore}
                  </a>
                  {onFix && (
                    <button type="button" className="warn-more warn-ask" data-fix-assistant="" onClick={() => onFix(w)}>
                      {ui.warnings.fixWith}
                    </button>
                  )}
                  {onAsk && (
                    <button type="button" className="warn-more warn-ask" data-ask-assistant="" onClick={() => onAsk(w)}>
                      {ui.warnings.ask}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="warn-footer">{ui.warnings.footer}</p>
        </section>
      )}
    </div>
  );
}
