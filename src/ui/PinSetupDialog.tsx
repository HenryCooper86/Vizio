// "Pin setup code": the wired pins of one board as code to paste or download.
// Built like TutorialsDialog and DesignsDialog; works in read-only mode.

import { useEffect, useMemo, useRef, useState } from "react";
import { boardLanguage } from "../export/pinSetupModel";
import type { pinSetup } from "../export/pinSetup";
import type { Design } from "../design/types";
import { useLang, useUi } from "../i18n/LangProvider";

type Props = {
  open: boolean;
  design: Design;
  make?: typeof pinSetup;
  onDownload(blob: Blob, filename: string): void;
  onClose(): void;
};

export function PinSetupDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang();
  const t = useUi().pinSetupDialog;
  const boards = useMemo(() => p.design.parts.filter((x) => boardLanguage(x.type) !== null), [p.design.parts]);
  const [pick, setPick] = useState("");
  const [status, setStatus] = useState<"" | "copied" | "failed">("");
  const board = boards.find((b) => b.id === pick) ?? boards[0];
  const result = p.open && board && p.make ? p.make(p.design, board.id, lang) : null;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (p.open && !el.open) {
      setStatus("");
      setPick("");
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    } else if (!p.open && el.open) {
      if (typeof el.close === "function") el.close();
      else el.removeAttribute("open");
    }
  }, [p.open]);

  const close = () => {
    const el = ref.current;
    if (el?.open && typeof el.close === "function") el.close(); // fires the close event
    else {
      el?.removeAttribute("open"); // no dialog support (jsdom): no close event either
      p.onClose();
    }
  };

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
      <h2 id="pin-setup-title">{t.title}</h2>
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
          {result ? (
            <>
              <p className="pin-setup-lang">
                {t.language}: {t.languageNames[result.language]}
              </p>
              <pre className="pin-setup-code" tabIndex={0} aria-label={t.codeLabel}>
                {result.code}
              </pre>
            </>
          ) : (
            p.make && <p>{t.noCode}</p>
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
        <button type="button" className="icon-btn" onClick={close}>
          {t.close}
        </button>
        <span className="pin-setup-status" role="status">
          {status === "copied" ? t.copied : status === "failed" ? t.copyFailed : ""}
        </span>
      </div>
    </dialog>
  );
}
