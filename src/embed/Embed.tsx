// The embed view (embed.html): a shared design as a read-only picture for
// another site's page. It reads the design from the address's fragment, like
// a share link, draws it with the editor's own code, and says what the checks
// say. It has no editor, opens no storage and changes nothing; "Open in
// Vizio" leads to the editor in a new tab.

import { Cable } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { EMBED } from "../i18n/embed";
import { useLang, useUi } from "../i18n/LangProvider";
import { setDesignCustomParts } from "../parts/customRegistry";
import { classifyFragment, decodeShare } from "../share/share";
import { DiagramStill } from "../ui/DiagramStill";

/** The editor, beside this page. */
export const EDITOR_HREF = "app";

type State = { kind: "loading" } | { kind: "none" } | { kind: "bad" } | { kind: "ok"; design: Design; hash: string };

const NO_MARKS: ReadonlySet<string> = new Set();

export function Embed() {
  const { lang } = useLang();
  const t = EMBED[lang];
  const ui = useUi();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let latest = 0;
    const read = () => {
      const token = ++latest;
      const hash = window.location.hash;
      const fragment = classifyFragment(hash);
      if (fragment.kind !== "design") {
        setState({ kind: fragment.kind === "none" ? "none" : "bad" });
        return;
      }
      setState({ kind: "loading" });
      decodeShare(fragment.payload).then(
        (design) => {
          if (token !== latest) return;
          // The design's own parts must be known before anything draws or checks it.
          setDesignCustomParts(design.customParts);
          setState({ kind: "ok", design, hash });
        },
        () => {
          if (token === latest) setState({ kind: "bad" });
        },
      );
    };
    read();
    window.addEventListener("hashchange", read);
    return () => {
      latest++;
      window.removeEventListener("hashchange", read);
    };
  }, []);

  const design = state.kind === "ok" ? state.design : null;
  const warnings = useMemo(() => (design ? runChecks(design, lang) : []), [design, lang]);
  const problems = warnings.filter((w) => w.severity === "problem").length;
  const todos = warnings.length - problems;
  const tone = warnings.length === 0 ? "is-calm" : problems ? "is-problem" : "is-todo";

  return (
    <div className="embed" data-embed={state.kind}>
      <header className="embed-head">
        <span className="brand-mark" aria-hidden>
          <Cable size={14} />
        </span>
        <h1>{design ? design.name : t.docTitle}</h1>
        {design && (
          <span className={`warn-badge embed-badge ${tone}`} data-badge="">
            {problems > 0 && <span aria-hidden>⚠ </span>}
            {ui.warnings.badge(problems, todos)}
          </span>
        )}
        <a className="embed-open" href={state.kind === "ok" ? EDITOR_HREF + state.hash : EDITOR_HREF} target="_blank" rel="noopener">
          {t.open}
        </a>
      </header>
      <main className="embed-canvas">
        {state.kind === "ok" ? (
          <DiagramStill design={state.design} lang={lang} marked={NO_MARKS} label={t.diagramLabel(state.design.name)} />
        ) : (
          <p className="embed-note" role={state.kind === "loading" ? "status" : "alert"}>
            {state.kind === "loading" ? t.loading : state.kind === "none" ? t.none : t.bad}
          </p>
        )}
      </main>
      {warnings.length > 0 && (
        <details className="embed-warnings">
          <summary>{t.warnings}</summary>
          <ul>
            {warnings.map((w) => (
              <li key={w.id} className={w.severity === "todo" ? "is-todo" : "is-problem"} data-rule={w.rule}>
                {w.severity === "todo" && <span className="warn-tag">{ui.warnings.toFinish}</span>}
                <strong>{w.what}</strong>
                <span>{w.why}</span>
                <span>
                  {ui.warnings.fix}
                  {w.fix}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
