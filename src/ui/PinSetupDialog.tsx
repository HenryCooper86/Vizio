// "Pin setup code": the wired pins of one board as code to paste or download,
// or a starter program: a whole first program that tries every wired part.
// Built like TutorialsDialog and DesignsDialog; works in read-only mode.

import { useEffect, useMemo, useRef, useState } from "react";
import { DialogHead } from "./DialogHead";
import { useModalDialog } from "./useModalDialog";
import { boardLanguage } from "../export/pinSetupModel";
import { isPicoBoard } from "../serial/rawRepl";
import type { pinSetup } from "../export/pinSetup";
import type { starterProgram } from "../program/starterProgram";
import type { Design } from "../design/types";
import { useLang, useUi } from "../i18n/LangProvider";

type Props = {
  open: boolean;
  design: Design;
  make?: typeof pinSetup;
  /** Left out while a challenge hides the warnings: the program names the parts it leaves out and why. */
  starter?: typeof starterProgram;
  onDownload(blob: Blob, filename: string): void;
  onClose(): void;
  /** Opens the Console tab's real-board monitor on this board, which can put a Pico's starter program on it; absent where the browser has no Web Serial. */
  onRealBoard?(boardId: string): void;
};

export function PinSetupDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang();
  const t = useUi().pinSetupDialog;
  const boards = useMemo(() => p.design.parts.filter((x) => boardLanguage(x.type) !== null), [p.design.parts]);
  const [pick, setPick] = useState("");
  const [status, setStatus] = useState<"" | "copied" | "failed">("");
  const [kind, setKind] = useState<"setup" | "starter">("setup");
  const starting = kind === "starter" && p.starter !== undefined;
  const board = boards.find((b) => b.id === pick) ?? boards[0];
  const make = starting ? p.starter : p.make;
  const result = useMemo(() => (p.open && board && make ? make(p.design, board.id, lang) : null), [p.open, p.design, board, make, lang]);

  const close = useModalDialog(ref, p.open, p.onClose, () => {
    setStatus("");
    setPick("");
    setKind("setup");
  });

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.code);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };

  return (
    <dialog
      ref={ref}
      className="designs-dialog pin-setup-dialog"
      aria-labelledby="pin-setup-title"
      onClose={p.onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <DialogHead id="pin-setup-title" title={t.title} closeLabel={t.close} onClose={close} />
      {!board ? (
        <p>{t.noBoard}</p>
      ) : (
        <>
          {boards.length > 1 && (
            <label className="pin-setup-board">
              {t.board}{" "}
              <select value={board.id} onChange={(e) => (setPick(e.target.value), setStatus(""))}>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {p.starter && (
            <fieldset className="pin-setup-kind">
              <legend className="sr-only">{t.what}</legend>
              {(["setup", "starter"] as const).map((k) => (
                <label key={k}>
                  <input type="radio" name="pin-setup-kind" value={k} checked={kind === k} onChange={() => (setKind(k), setStatus(""))} />
                  {k === "setup" ? t.setupChoice : t.starterChoice}
                </label>
              ))}
            </fieldset>
          )}
          {starting && <p className="pin-setup-hint">{t.starterHint}</p>}
          {result ? (
            <>
              <p className="pin-setup-lang">
                {t.language}: {t.languageNames[result.language]}
              </p>
              <pre className="pin-setup-code" tabIndex={0} aria-label={starting ? t.starterLabel : t.codeLabel}>
                {result.code}
              </pre>
              {starting && p.onRealBoard && isPicoBoard(board.type) && (
                <p className="pin-setup-hint">
                  <button type="button" className="icon-btn" onClick={() => p.onRealBoard?.(board.id)}>
                    {t.toBoard}
                  </button>{" "}
                  {t.toBoardHint}
                </p>
              )}
            </>
          ) : (
            make && <p>{starting ? t.noStarter : t.noCode}</p>
          )}
        </>
      )}
      <div className="dialog-actions">
        {result && (
          <>
            <button type="button" className="icon-btn" onClick={() => void copy()}>
              {t.copy}
            </button>
            <button type="button" className="icon-btn" onClick={() => p.onDownload(new Blob([result.code], { type: "text/plain;charset=utf-8" }), result.filename)}>
              {t.download}
            </button>
          </>
        )}
        <span className="pin-setup-status" role="status">
          {status === "copied" ? t.copied : status === "failed" ? t.copyFailed : ""}
        </span>
      </div>
    </dialog>
  );
}
