// The preview of a reply's draft (ruling R213, after Schematica's
// ai-preview): for a Fix, what became of each warning it was asked about;
// what the draft deletes; the design before and after, drawn side by side by
// the editor's own still drawing in the export colours; the changes in words;
// the checks before and after; Discard draft and Apply changes. Closing it
// any other way discards. Apply is refused once the design has moved on from
// the one the draft was made from.

import { useRef } from "react";
import type { Warning } from "../checks";
import type { Design } from "../design/types";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import type { Lang } from "../i18n/lang";
import { DiagramStill } from "../ui/DiagramStill";
import { DialogHead } from "../ui/DialogHead";
import { LIGHT } from "../ui/palette";
import { useModalDialog } from "../ui/useModalDialog";
import type { Proposal } from "./changes";

const NONE: ReadonlySet<string> = new Set();

type Props = {
  proposal: Proposal;
  /** The open design: Apply is live only while it is still the draft's base. */
  design: Design;
  readOnly: boolean;
  lang: Lang;
  onSettle(how: "apply" | "discard"): void;
};

export function PreviewDialog({ proposal: p, design, readOnly, lang, onSettle }: Props) {
  const t = ASSISTANT_PANEL[lang];
  const ref = useRef<HTMLDialogElement>(null);
  const how = useRef<"apply" | "discard">("discard");
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onSettle(how.current);
  };
  const close = useModalDialog(ref, true, finish);
  const stale = p.base !== design || readOnly;
  const counts = (ws: readonly Warning[]) => {
    const problems = ws.filter((w) => w.severity === "problem").length;
    return t.checkCount(problems, ws.length - problems);
  };
  const checkList = (ws: readonly Warning[]) =>
    ws.length ? (
      <ul>
        {ws.map((w) => (
          <li key={w.id} className={w.severity === "problem" ? "is-problem" : "is-todo"}>
            {w.severity === "problem" ? t.problem : t.todo} · {w.what}
          </li>
        ))}
      </ul>
    ) : (
      <p className="assistant-note">{t.none}</p>
    );
  const drawing = (d: Design, caption: string, alt: string) => (
    <figure className="assistant-preview-figure">
      <figcaption>{caption}</figcaption>
      <div className="assistant-preview-paper">
        {d.parts.length ? <DiagramStill design={d} lang={lang} marked={NONE} label={alt} palette={LIGHT} /> : <p className="assistant-note">{t.nothingPlaced}</p>}
      </div>
    </figure>
  );
  const o = p.outcome;

  return (
    <dialog
      ref={ref}
      className="designs-dialog assistant-preview-dialog"
      aria-labelledby="assistant-preview-title"
      data-assistant-preview=""
      onClose={finish}
      onKeyDown={(e) => {
        // The diagram listens on the window: Escape here is the dialog's alone.
        if (e.key === "Escape") e.stopPropagation();
      }}
    >
      <DialogHead id="assistant-preview-title" title={t.previewTitle} closeLabel={t.discard} onClose={close} />
      {o && (o.targets.length > 0 || o.introduced.length > 0) && (
        <section className="assistant-preview-outcome" data-preview-outcome="">
          <h3>{t.outcome}</h3>
          <ul>
            {o.targets.map((x) =>
              x.result === "fixed" ? (
                <li key={x.warning.id} className="is-ok">
                  ✓ {t.fixed(x.warning.what)}
                </li>
              ) : x.result === "deleted" ? (
                <li key={x.warning.id} className="is-open">
                  ✗ {t.deletedOnly(t.partsJoin(x.parts), x.warning.what)}
                </li>
              ) : (
                <li key={x.warning.id} className="is-open">
                  ✗ {t.still(x.now.what)}
                </li>
              ),
            )}
            {o.introduced.map((w) => (
              <li key={w.id} className="is-new">
                ⚠ {w.severity === "problem" ? t.newProblem(w.what) : t.newTodo(w.what)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {p.removed.length > 0 && (
        <section className="assistant-preview-removals" role="alert" data-preview-removals="">
          <h3>{t.deletes(p.removed.length)}</h3>
          <ul>
            {p.removed.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="assistant-note">{t.previewLead}</p>
      <div className="assistant-preview-pair">
        {drawing(p.base, t.before, t.beforeAlt)}
        {drawing(p.draft, t.after, t.afterAlt)}
      </div>
      <h3>{t.changes}</h3>
      <ul className="assistant-preview-changes" data-preview-changes="">
        {p.changes.map((c, i) => (
          <li key={i}>{c}</li>
        ))}
      </ul>
      <h3>{t.checks}</h3>
      <div className="assistant-preview-pair assistant-preview-checks">
        <section>
          <h4>
            {t.before} ({counts(p.before)})
          </h4>
          {checkList(p.before)}
        </section>
        <section>
          <h4>
            {t.after} ({counts(p.after)})
          </h4>
          {checkList(p.after)}
        </section>
      </div>
      <div className="dialog-actions assistant-preview-actions">
        {stale && (
          <p className="assistant-note" role="status">
            {t.staleNote}
          </p>
        )}
        <button type="button" className="icon-btn" data-preview-discard="" onClick={close}>
          {t.discard}
        </button>
        <button
          type="button"
          className="icon-btn primary"
          data-preview-apply=""
          disabled={stale}
          onClick={() => {
            how.current = "apply";
            close();
          }}
        >
          {t.apply}
        </button>
      </div>
    </dialog>
  );
}
