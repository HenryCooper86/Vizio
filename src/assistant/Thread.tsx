// The thread (after Schematica's assistant-thread): the maker's messages, the
// assistant's answers (through Answer, never HTML), each run of tool steps as
// one activity block with a tick per step and a spinner on the live one, the
// typing dots while nothing has come yet, error rows, and on a reply that
// changed the design its "Undo this" and "Show changes".

import { Check, CircleAlert, ScanSearch, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import type { Design } from "../design/types";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import type { Lang } from "../i18n/lang";
import Answer from "./Answer";
import type { ThreadItem } from "./useAssistant";

type Props = {
  items: readonly ThreadItem[];
  busy: boolean;
  design: Design;
  lang: Lang;
  onUndo(id: number): void;
  onShow(id: number): void;
};

export function Thread({ items, busy, design, lang, onUndo, onShow }: Props) {
  const t = ASSISTANT_PANEL[lang];
  const out: ReactNode[] = [];
  let steps: ThreadItem[] = [];
  const flush = () => {
    if (!steps.length) return;
    const run = steps;
    steps = [];
    out.push(
      <div key={`a${run[0]!.id}`} className="assistant-activity" data-assistant-steps="">
        {run.map((s) => (
          <div key={s.id} className={`assistant-status${s.id === liveStep ? " is-live" : ""}`}>
            {s.id !== liveStep && <Check aria-hidden size={12} />}
            <span>{s.text}</span>
          </div>
        ))}
      </div>,
    );
  };
  // While a request runs, its last step is the one still working: just before the reply, or last.
  const last = items.length - 1;
  const tail = items[last];
  const beforeTail = items[last - 1];
  const liveStep = !busy ? -1 : tail?.role === "status" ? tail.id : tail?.role === "assistant" && beforeTail?.role === "status" ? beforeTail.id : -1;

  items.forEach((m, i) => {
    if (m.role === "status") {
      steps.push(m);
      return;
    }
    flush();
    if (m.role === "user") {
      out.push(
        <div key={m.id} className="assistant-msg user" data-assistant-msg="user">
          {m.text}
        </div>,
      );
      return;
    }
    if (m.role === "error") {
      out.push(
        <div key={m.id} className="assistant-msg error" data-assistant-msg="error">
          <CircleAlert aria-hidden size={14} />
          <span>{m.text}</span>
        </div>,
      );
      return;
    }
    const waiting = busy && i === last && !m.text;
    if (waiting) {
      if (items[i - 1]?.role !== "status")
        out.push(
          <div key={m.id} className="assistant-typing" role="img" aria-label={t.thinking}>
            <i />
            <i />
            <i />
          </div>,
        );
      return;
    }
    const undoLive = !busy && !!m.applied && m.applied === design;
    out.push(
      <div key={m.id} className="assistant-msg assistant" data-assistant-msg="assistant">
        {m.text && <Answer text={m.text} />}
        {m.note && (
          <p className="assistant-note" data-assistant-note="">
            {m.note}
          </p>
        )}
        {m.applied && m.touched && (
          <div className="assistant-chips">
            <button type="button" data-undo-reply="" disabled={!undoLive} onClick={() => onUndo(m.id)}>
              <Undo2 aria-hidden size={12} />
              {t.undoThis}
            </button>
            <button type="button" data-show-changes="" disabled={m.applied !== design} onClick={() => onShow(m.id)}>
              <ScanSearch aria-hidden size={12} />
              {t.showChanges}
            </button>
          </div>
        )}
      </div>,
    );
  });
  flush();
  return <>{out}</>;
}
