import { useEffect, useRef } from "react";
import { DialogHead } from "./DialogHead";
import { useModalDialog } from "./useModalDialog";
import { useLang, useUi } from "../i18n/LangProvider";
import { tutorialListText } from "../i18n/tutorial";
import { TUTORIALS, type TutorialId } from "../tutorial/defs";

type Props = {
  open: boolean;
  /** The tutorial running now, if any. */
  current: TutorialId | null;
  /** The tutorials finished before. */
  done: TutorialId[];
  onPick(id: TutorialId): void;
  /** `picked`: it closed because an entry was chosen (the card takes focus then). */
  onClose(picked: boolean): void;
};

/** Help's list of tutorials: pick one to start it, or to go back to the one running. */
export function TutorialsDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang();
  const t = useUi().tutorials;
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
      {/* The two pages to read: the guide and the parts reference. They open beside the editor, not over it. */}
      <section className="help-links" aria-labelledby="help-links-title">
        <h3 id="help-links-title">{t.more}</h3>
        <ul className="design-list tutorial-list">
          {[
            { href: "guide.html", title: t.guide, line: t.guideLine },
            { href: "parts.html", title: t.partsRef, line: t.partsRefLine },
          ].map((x) => (
            <li key={x.href}>
              <a className="tutorial-entry" href={x.href} target="_blank" rel="noopener">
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
