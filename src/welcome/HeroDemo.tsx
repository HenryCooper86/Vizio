// The overview's live demonstration: the obstacle-avoiding car drawn by the
// editor's own code, with three mistakes to make on it. The badge and the
// warning are what runChecks says about the changed design, in the app's own
// words. Loaded after the page's text, so the page reads before it arrives.

import { useMemo, useState } from "react";
import { runChecks } from "../checks";
import { checkAnchor } from "../guide/ids";
import { useLang, useUi } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import { DiagramStill } from "../ui/DiagramStill";
import { MISTAKES, applyMistake, demoCar, type MistakeId } from "./demo";

export default function HeroDemo({ guideHref }: { guideHref: string }) {
  const { lang } = useLang();
  const t = WELCOME[lang].demo;
  const ui = useUi();
  const [mistake, setMistake] = useState<MistakeId | null>(null);
  const car = useMemo(() => demoCar(lang), [lang]);
  const design = useMemo(() => (mistake ? applyMistake(car, mistake) : car), [car, mistake]);
  const warnings = useMemo(() => runChecks(design, lang), [design, lang]);
  const marked = useMemo(() => new Set(warnings.flatMap((w) => [...w.parts, ...w.wires])), [warnings]);
  const problems = warnings.filter((w) => w.severity === "problem").length;
  const todos = warnings.length - problems;
  const state = warnings.length === 0 ? "is-calm" : problems ? "is-problem" : "is-todo";
  return (
    <div className="welcome-stage" data-demo={mistake ?? "none"}>
      <div className="welcome-stage-rail">
        <h2 id="welcome-demo">{t.title}</h2>
        <p className="welcome-stage-intro">{t.intro}</p>
        <ul className="welcome-mistakes" aria-labelledby="welcome-demo">
          {MISTAKES.map((id) => (
            <li key={id}>
              <button type="button" aria-pressed={mistake === id} data-mistake={id} onClick={() => setMistake(mistake === id ? null : id)}>
                {t.mistakes[id]}
              </button>
            </li>
          ))}
        </ul>
        {mistake && (
          <button type="button" className="welcome-btn welcome-reset" data-reset="" onClick={() => setMistake(null)}>
            {t.reset}
          </button>
        )}
      </div>
      <div className="welcome-stage-canvas">
        <span className={`warn-badge welcome-stage-badge ${state}`} data-badge="">
          {problems > 0 && <span aria-hidden>⚠ </span>}
          {ui.warnings.badge(problems, todos)}
        </span>
        <DiagramStill design={design} lang={lang} marked={marked} label={t.diagramLabel} />
      </div>
      <div className="welcome-readout" aria-live="polite" data-readout="">
        {warnings.length === 0 ? (
          <p className="welcome-readout-calm">{t.calm}</p>
        ) : (
          warnings.map((w) => (
            <div key={w.id} className={`welcome-warning ${w.severity === "todo" ? "is-todo" : "is-problem"}`} data-rule={w.rule}>
              {w.severity === "todo" && <span className="warn-tag">{ui.warnings.toFinish}</span>}
              <strong>{w.what}</strong>
              <span>{w.why}</span>
              <span>
                {ui.warnings.fix}
                {w.fix}
              </span>
              <a href={`${guideHref}#${checkAnchor(w.rule)}`}>{ui.warnings.learnMore}</a>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
