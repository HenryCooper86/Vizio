// "Share as a challenge": turns the open design into a "Find the fault" link.
// A title (required) and a hint (optional); the link is copied like a share
// link, or shown to copy by hand when the browser will not. Loaded only when
// opened.

import { useRef, useState } from "react";
import { CodedError } from "../design/errors";
import type { Design } from "../design/types";
import { useLang } from "../i18n/LangProvider";
import { challengeText } from "../i18n/challenges";
import { DialogHead } from "../ui/DialogHead";
import { useModalDialog } from "../ui/useModalDialog";
import { encodeChallenge } from "./link";
import { SHARED_HINT_MAX, SHARED_TITLE_MAX } from "./memory";
import "./challenges.css";

type Props = {
  open: boolean;
  design: Design;
  onClose(): void;
};

export default function ShareChallengeDialog(p: Props) {
  const { lang } = useLang();
  const t = challengeText(lang).share;
  const ref = useRef<HTMLDialogElement>(null);
  // Filled from the design at once, so the field is never empty before the dialog's reset runs.
  const [title, setTitle] = useState(() => p.design.name.slice(0, SHARED_TITLE_MAX));
  const [hint, setHint] = useState("");
  const [state, setState] = useState<{ kind: "idle" } | { kind: "copied" } | { kind: "manual"; link: string } | { kind: "error"; text: string }>({ kind: "idle" });
  const reset = () => {
    setTitle(p.design.name.slice(0, SHARED_TITLE_MAX));
    setHint("");
    setState({ kind: "idle" });
  };
  const close = useModalDialog(ref, p.open, p.onClose, reset);

  const make = async () => {
    let link: string;
    try {
      link = await encodeChallenge({ design: p.design, title, hint }, window.location.origin + window.location.pathname);
    } catch (e) {
      setState({ kind: "error", text: e instanceof CodedError && e.code === "link-too-long" ? t.tooLong : t.failed });
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(link);
      setState({ kind: "copied" });
    } catch {
      setState({ kind: "manual", link });
    }
  };

  return (
    <dialog ref={ref} className="designs-dialog share-challenge-dialog" aria-labelledby="share-challenge-title" onClose={p.onClose}>
      <DialogHead id="share-challenge-title" title={t.title} closeLabel={t.close} onClose={close} />
      <p className="example-hint">{t.lead}</p>
      <form
        className="share-challenge-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() !== "") void make();
        }}
      >
        <label>
          {t.titleLabel}
          <input type="text" value={title} maxLength={SHARED_TITLE_MAX} required onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          {t.hintLabel}
          <textarea value={hint} rows={3} maxLength={SHARED_HINT_MAX} aria-describedby="share-challenge-hint-note" onChange={(e) => setHint(e.target.value)} />
        </label>
        <p id="share-challenge-hint-note" className="challenge-hints">
          {t.hintNote}
        </p>
        <p className="challenge-hints">{t.holds}</p>
        <div className="challenge-actions">
          <button type="submit" className="icon-btn primary" disabled={title.trim() === ""}>
            {t.make}
          </button>
        </div>
      </form>
      {state.kind === "copied" && (
        <p role="status" data-challenge-link-copied="">
          {t.copied}
        </p>
      )}
      {state.kind === "manual" && (
        <label>
          {t.copyThis}
          <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
      {state.kind === "error" && (
        <p role="alert" className="dialog-error">
          {state.text}
        </p>
      )}
    </dialog>
  );
}
