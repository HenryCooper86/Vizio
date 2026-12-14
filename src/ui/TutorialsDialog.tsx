import { useEffect, useRef } from "react";
import { DialogHead } from "./DialogHead";
import { useModalDialog } from "./useModalDialog";
import { useLang, useUi } from "../i18n/LangProvider";
import { CHALLENGE_IDS } from "../challenges/ids";
import { FEEDBACK_HREF } from "../feedback/links";
import { FEEDBACK } from "../i18n/feedback";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { tutorialListText } from "../i18n/tutorial";
import { WIRING } from "../i18n/wiring";
import { TUTORIALS, type TutorialId } from "../tutorial/defs";

type Props = {
  open: boolean;
  /** The tutorial running now, if any. */
  current: TutorialId | null;
  /** The tutorials finished before. */
  done: TutorialId[];
  onPick(id: TutorialId): void;
  /** Opens the "Find the fault" list; left out, Help has no entry for it. */
  onChallenges?(): void;
  /** `picked`: it closed because an entry was chosen (the card takes focus then). */
  onClose(picked: boolean): void;
};

/** Help's list of tutorials: pick one to start it, or to go back to the one running. */
export function TutorialsDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang();
  const t = useUi().tutorials;
  const lead = CHALLENGE_LEAD[lang];
  const picked = useRef(false);
  const closed = () => {
    const was = picked.current;
    picked.current = false;
    p.onClose(was);
  };

  const close = useModalDialog(ref, p.open, closed);

  return (
    <dialog ref={ref} className="designs-dialog tutorials-dialog" aria-labelledby="tutorials-title" onClose={closed}>
      <DialogHead id="tutorials-title" title={t.title} closeLabel={t.close} onClose={close} />
      <ul className="design-list tutorial-list">
        {TUTORIALS.map((def) => {
          const text = tutorialListText(lang, def.id);
          const running = p.current === def.id;
          const finished = p.done.includes(def.id);
          return (
            <li key={def.id} data-id={def.id}>
              <button
                type="button"
                className="tutorial-entry"
                aria-labelledby={`tut-${def.id}-title`}
                aria-describedby={`tut-${def.id}-line tut-${def.id}-mark`}
                onClick={() => {
                  picked.current = true;
                  close();
                  p.onPick(def.id);
                }}
              >
                <span className="tutorial-entry-title" id={`tut-${def.id}-title`}>
                  {text.title}
                </span>
                <span className="tutorial-entry-line" id={`tut-${def.id}-line`}>
                  {text.oneLine}
                </span>
                <span className="tutorial-entry-mark" id={`tut-${def.id}-mark`}>
                  {running && <em>{t.inProgress}</em>}
                  {finished && (
                    <em>
                      <span aria-hidden>✓ </span>
                      <span>{t.done}</span>
                    </em>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {p.onChallenges && (
        <section className="help-links" aria-labelledby="challenges-heading">
          <h3 id="challenges-heading">{lead.heading}</h3>
          <ul className="design-list tutorial-list">
            <li>
              <button
                type="button"
                className="tutorial-entry"
                data-action="open-challenges"
                onClick={() => {
                  picked.current = true;
                  close();
                  p.onChallenges?.();
                }}
              >
                <span className="tutorial-entry-title">{lead.helpTitle}</span>
                <span className="tutorial-entry-line">{lead.helpLine(CHALLENGE_IDS.length)}</span>
              </button>
            </li>
          </ul>
        </section>
      )}
      {/* The pages to read: the guide, the parts reference and the wiring guides. They open beside the editor, not over it. */}
      <section className="help-links" aria-labelledby="help-links-title">
        <h3 id="help-links-title">{t.more}</h3>
        <ul className="design-list tutorial-list">
          {[
            { href: "guide.html", title: t.guide, line: t.guideLine },
            { href: "parts.html", title: t.partsRef, line: t.partsRefLine },
            { href: "wiring/", title: WIRING[lang].label, line: WIRING[lang].helpLine },
            { href: FEEDBACK_HREF, title: FEEDBACK[lang].title, line: FEEDBACK[lang].line },
          ].map((x) => (
            <li key={x.href}>
              <a className="tutorial-entry" href={x.href} target="_blank" rel="noopener noreferrer">
                <span className="tutorial-entry-title">{x.title}</span>
                <span className="tutorial-entry-line">{x.line}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </dialog>
  );
}
