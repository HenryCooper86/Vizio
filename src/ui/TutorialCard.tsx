import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { TOUR_STEPS } from "../tutorial/steps";
import type { TutorialView } from "../tutorial/useTutorial";

type Props = {
  view: TutorialView;
  onStart(): void;
  onNoThanks(): void;
  onSkip(): void;
  onNext(): void;
  onFinish(): void;
};

/** A small non-modal card: the offer, or the step the maker is on. It never handles Escape. */
export function TutorialCard(p: Props) {
  const ref = useRef<HTMLElement>(null);
  const token = p.view.kind === "running" ? p.view.focusToken : 0;
  // Only Start and Help move focus here; a resume on reload (token 0) does not.
  useEffect(() => {
    if (token > 0) ref.current?.focus();
  }, [token]);

  if (p.view.kind === "off") return null;
  if (p.view.kind === "offer") {
    return (
      <section ref={ref} className="tutorial-card" role="region" aria-label="Tutorial" tabIndex={-1}>
        <button type="button" className="icon-btn tutorial-close" aria-label="Close" onClick={p.onNoThanks}>
          <X aria-hidden size={16} />
        </button>
        <p className="tutorial-body">New to Vizio? Build your first wiring in about 2 minutes.</p>
        {p.view.error && (
          <p className="tutorial-error" role="alert">
            {p.view.error}
          </p>
        )}
        <div className="tutorial-actions">
          <button type="button" className="icon-btn" onClick={p.onStart}>
            Start
          </button>
          <button type="button" className="icon-btn" onClick={p.onNoThanks}>
            No thanks
          </button>
        </div>
      </section>
    );
  }
  const { state, copy, error } = p.view;
  return (
    <section ref={ref} className="tutorial-card" role="region" aria-label="Tutorial" tabIndex={-1}>
      {state.number !== null && (
        <p className="tutorial-step">
          Step {state.number} of {TOUR_STEPS}
        </p>
      )}
      <h2 className="tutorial-title">{copy.title}</h2>
      <p className="tutorial-body">{copy.body}</p>
      {copy.hint && <p className="tutorial-hint">{copy.hint}</p>}
      {error && (
        <p className="tutorial-error" role="alert">
          {error}
        </p>
      )}
      <div className="tutorial-actions">
        {state.step === "pins" && (
          <button type="button" className="icon-btn" onClick={p.onNext}>
            Next
          </button>
        )}
        {state.step === "done" && (
          <button type="button" className="icon-btn" onClick={p.onFinish}>
            Finish
          </button>
        )}
        <button type="button" className="tutorial-skip" onClick={p.onSkip}>
          Skip tutorial
        </button>
      </div>
    </section>
  );
}
