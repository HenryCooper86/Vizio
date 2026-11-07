import { useEffect, useRef } from "react";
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

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (p.open && !el.open) {
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    } else if (!p.open && el.open) {
      if (typeof el.close === "function") el.close();
      else el.removeAttribute("open");
    }
  }, [p.open]);

  const close = () => {
    const el = ref.current;
    if (el?.open && typeof el.close === "function") el.close();
    else {
      el?.removeAttribute("open"); // no dialog support (jsdom): no close event either
      closed();
    }
  };

  return (
    <dialog ref={ref} className="designs-dialog tutorials-dialog" aria-labelledby="tutorials-title" onClose={closed}>
      <h2 id="tutorials-title">{t.title}</h2>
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
      <div className="dialog-actions">
        <button type="button" className="icon-btn" onClick={close}>
          {t.close}
        </button>
      </div>
    </dialog>
  );
}
