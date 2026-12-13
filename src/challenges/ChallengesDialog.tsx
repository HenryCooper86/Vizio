// The challenges list (Help, and the empty design's start panel): twelve
// robots, easiest first, each with its brief and, once done, how many hints it
// took. Starting one saves a fresh copy and opens it, as the Examples gallery
// does, so the challenge itself is never changed. Loaded only when opened.

import { useMemo, useRef, useState } from "react";
import type { ErrorCode, ErrorParams } from "../design/errors";
import type { Design } from "../design/types";
import { errorText } from "../i18n/errors";
import { useLang } from "../i18n/LangProvider";
import { challengeText } from "../i18n/challenges";
import { storeFor, type Store } from "../storage/store";
import { DialogHead } from "../ui/DialogHead";
import { OPEN_ANYWAY, refusalCode, refusalMessage, type LoadResult } from "../ui/useDesign";
import { useModalDialog } from "../ui/useModalDialog";
import { CHALLENGES, type ChallengeDef } from "./defs";
import type { ChallengeId } from "./ids";
import type { ChallengeMemory } from "./memory";
import "./challenges.css";

type Props = {
  /** Where the copy is saved (this device's storage when left out). */
  store?: Store;
  open: boolean;
  /** The challenge the open design is, if any. */
  current: ChallengeId | null;
  done: ChallengeMemory["done"];
  /** Makes the design a run of the challenge; false when it could not be kept. */
  onStart(design: string, id: ChallengeId): boolean;
  /** Takes that back when the design could not be opened. */
  onAbandon(design: string): void;
  /** Opens a design in the editor (refused while the open design's edits exist nowhere else, unless `dropEdits`). */
  onOpenDesign(d: Design, discardPending?: boolean, dropEdits?: boolean): LoadResult;
  onClose(): void;
};

export default function ChallengesDialog(p: Props) {
  const { lang } = useLang();
  const t = challengeText(lang);
  const store = useMemo(() => p.store ?? storeFor(), [p.store]);
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<{ text: string; code?: ErrorCode; params?: ErrorParams } | null>(null);
  const [refused, setRefused] = useState<{ d: Design; id: ChallengeId; reason: "unsaved" | "conflict" } | null>(null);

  const close = useModalDialog(ref, p.open, p.onClose, () => {
    setError(null);
    setRefused(null);
  });

  const begin = (def: ChallengeDef, drop: boolean, again?: Design) => {
    const d = again ?? def.build(lang);
    const saved = store.saveDesign(d);
    if (!saved.ok) {
      setError({ text: saved.message, code: saved.code });
      return;
    }
    // The design is a challenge before it opens, so its first render already hides the warnings.
    if (!p.onStart(d.id, def.id)) {
      store.deleteDesign(d.id);
      setError({ text: t.dialog.noStorage });
      return;
    }
    setError(null);
    const r = p.onOpenDesign(d, false, drop);
    if (!r.ok) {
      store.deleteDesign(d.id);
      p.onAbandon(d.id);
      setRefused({ d, id: def.id, reason: r.reason });
      return;
    }
    setRefused(null);
    close();
  };

  const doneCount = Object.keys(p.done).length;
  return (
    <dialog ref={ref} className="designs-dialog challenges-dialog" aria-labelledby="challenges-title" onClose={p.onClose}>
      <DialogHead id="challenges-title" title={t.dialog.title} closeLabel={t.dialog.close} onClose={close} />
      <p className="example-hint">{t.dialog.lead}</p>
      <p className="example-count" role="status">
        {t.dialog.progress(doneCount, CHALLENGES.length)}
      </p>
      {error && (
        <p role="alert" className="dialog-error">
          {errorText(lang, error.code, error.params, error.text)}
        </p>
      )}
      {refused && (
        <div role="alert" className="dialog-error">
          <p>{errorText(lang, refusalCode(refused.reason), undefined, refusalMessage(refused.reason))}</p>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const def = CHALLENGES.find((c) => c.id === refused.id)!;
              const again = refused.d;
              setRefused(null);
              begin(def, true, again);
            }}
          >
            {errorText(lang, "open-anyway", undefined, OPEN_ANYWAY)}
          </button>
        </div>
      )}
      <ol className="design-list tutorial-list challenge-list" aria-label={t.dialog.list}>
        {CHALLENGES.map((def) => {
          const text = t.challenges[def.id];
          const hints = p.done[def.id];
          return (
            <li key={def.id} data-challenge={def.id}>
              <button
                type="button"
                className="tutorial-entry"
                aria-label={t.dialog.start(text.title)}
                aria-describedby={`ch-${def.id}-line ch-${def.id}-mark`}
                onClick={() => begin(def, false)}
              >
                <span className="tutorial-entry-title" aria-hidden>
                  {text.title}
                </span>
                <span className="tutorial-entry-line" id={`ch-${def.id}-line`}>
                  {text.brief}
                </span>
                <span className="tutorial-entry-mark" id={`ch-${def.id}-mark`}>
                  {p.current === def.id && <em>{t.dialog.running}</em>}
                  {hints !== undefined && (
                    <em>
                      <span aria-hidden>✓ </span>
                      <span>{t.dialog.done(hints)}</span>
                    </em>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </dialog>
  );
}
