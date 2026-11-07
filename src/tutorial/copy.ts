// The generic step-copy builder: a tutorial's text is data (src/i18n/tutorials.ts),
// and this turns it into the card's title and body for a step. The hold/quote
// behaviour matches the first tutorial's voice (TutorialMessages).

import { tutorialMessages } from "../i18n/tutorial";
import { tutorialTexts, type TutorialTextId } from "../i18n/tutorials";
import type { CopyCtx, StepCopy, TourState } from "./steps";

export function genericCopy(id: TutorialTextId): StepCopy {
  return (s: TourState, c: CopyCtx) => {
    const t = tutorialTexts[id]![c.lang];
    const m = tutorialMessages[c.lang];
    const a = { name: c.name, label: c.label };
    if (s.kind === "done") return { title: t.done.title, body: t.done.body(a) };
    const step = t.steps[s.step];
    if (!step) throw new Error(`No copy for step ${s.step} of ${id}`);
    // A step that holds on a warning: read it out live, or say what is open.
    if (step.missing) {
      if (c.open) {
        const w = c.quoted();
        const found = w ? m.quote(w.what, w.fix) : step.missing(a);
        return { title: step.title, body: m.noticed(found) };
      }
      const w = c.warnings[0];
      return { title: step.title, body: w ? m.oneMore(m.quote(w.what, w.fix)) : m.noticedPlain };
    }
    // A setting step that is done but held by a warning: read that warning out.
    if (s.kind === "setting" && s.targets.some((t) => t.kind === "warnings")) {
      const w = c.warnings[0];
      return { title: step.title, body: w ? m.oneMore(m.quote(w.what, w.fix)) : m.noticedPlain };
    }
    const body =
      c.libraryShown && step.library ? step.library(a) : c.touch && step.touch ? step.touch(a) : step.body(a);
    return { title: step.title, body };
  };
}
