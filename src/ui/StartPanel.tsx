// The start panel on an empty, editable design: three ways to begin and a link
// to the guide. It sits over the diagram but only the panel catches the
// pointer, so the canvas around it still pans. Screen only; exports never see it.

import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { useLang, useUi } from "../i18n/LangProvider";

type Props = {
  onBoard(): void;
  onExample(): void;
  onTutorial(): void;
  /** Opens the "Find the fault" list; left out, no button. */
  onChallenge?(): void;
};

export function StartPanel({ onBoard, onExample, onTutorial, onChallenge }: Props) {
  const ui = useUi();
  const { lang } = useLang();
  return (
    <div className="start-wrap">
      <section className="start-panel" aria-labelledby="start-title">
        <h2 id="start-title">{ui.start.title}</h2>
        <p>{ui.start.lead}</p>
        <div className="start-actions">
          <button type="button" className="start-btn is-primary" onClick={onBoard}>
            {ui.start.board}
          </button>
          <button type="button" className="start-btn" onClick={onExample}>
            {ui.start.example}
          </button>
          <button type="button" className="start-btn" onClick={onTutorial}>
            {ui.start.tutorial}
          </button>
          {onChallenge && (
            <button type="button" className="start-btn" data-action="start-challenge" onClick={onChallenge}>
              {CHALLENGE_LEAD[lang].startButton}
            </button>
          )}
        </div>
        <p className="start-guide">
          {ui.start.guideLead}{" "}
          <a href="guide.html" target="_blank" rel="noopener">
            {ui.start.guideLink}
          </a>
        </p>
      </section>
    </div>
  );
}
