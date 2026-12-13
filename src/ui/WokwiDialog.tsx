// "Open a Wokwi project" (R184): a diagram.json from a file or pasted text
// becomes a new design, and a report says what came in and what did not.
// Loaded on demand with the importer. Everything is read in the browser.

import { useRef, useState } from "react";
import { DialogHead } from "./DialogHead";
import { useModalDialog } from "./useModalDialog";
import type { ErrorCode, ErrorParams } from "../design/errors";
import type { Design } from "../design/types";
import { errorText } from "../i18n/errors";
import { useLang } from "../i18n/LangProvider";
import { WOKWI } from "../i18n/wokwi";
import { importWokwi, MAX_TEXT, type WokwiReport } from "../import/wokwi";
import "./wokwi.css";

/** What opening an imported design came to. A refusal can be overridden with `dropEdits`. */
export type ImportOpen =
  | { ok: true }
  | { ok: false; text: string; code?: ErrorCode; refused?: boolean };

type Props = {
  open: boolean;
  /** Saves and opens the design as a new one; never changes the open design unless it is replaced by this one. */
  onOpenDesign(d: Design, dropEdits: boolean): ImportOpen;
  onClose(): void;
};

type Failure = { text: string; code?: ErrorCode; params?: ErrorParams };

export default function WokwiDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang();
  const t = WOKWI[lang];
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<Failure | null>(null);
  const [refused, setRefused] = useState<Design | null>(null);
  const [report, setReport] = useState<WokwiReport | null>(null);
  const [opened, setOpened] = useState(false);

  const close = useModalDialog(ref, p.open, p.onClose, () => {
    setPasted("");
    setError(null);
    setRefused(null);
    setReport(null);
    setOpened(false);
  });

  const openIt = (design: Design, drop: boolean, r: WokwiReport) => {
    const res = p.onOpenDesign(design, drop);
    if (res.ok) {
      setError(null);
      setRefused(null);
      setReport(r);
      setOpened(true);
    } else {
      setError({ text: res.text, code: res.code });
      setRefused(res.refused ? design : null);
      setReport(res.refused ? r : null);
    }
  };

  const run = (text: string) => {
    setRefused(null);
    setOpened(false);
    if (!text.trim()) {
      setError({ text: t.empty });
      setReport(null);
      return;
    }
    const r = importWokwi(text, { name: t.designName });
    if (!r.ok) {
      setError({ text: r.text, code: r.code, params: r.params });
      setReport(r.report ?? null);
      return;
    }
    setReport(r.report);
    openIt(r.design, false, r.report);
  };

  const fromFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_TEXT) {
      setError({ text: "That file is too big to open.", code: "wokwi-too-large", params: { kb: String(MAX_TEXT / 1000) } });
      setReport(null);
      return;
    }
    try {
      run(await file.text());
    } catch {
      setError({ text: t.readFailed });
      setReport(null);
    }
  };

  return (
    <dialog ref={ref} className="designs-dialog wokwi-dialog" aria-labelledby="wokwi-title" onClose={p.onClose}>
      <DialogHead id="wokwi-title" title={t.title} closeLabel={t.close} onClose={close} />
      {!opened && (
        <>
          <p className="wokwi-intro">{t.intro}</p>
          <label className="icon-btn file-btn">
            {t.fileButton}
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void fromFile(f);
              }}
            />
          </label>
          <label className="wokwi-paste">
            {t.pasteLabel}
            <textarea value={pasted} spellCheck={false} onChange={(e) => setPasted(e.target.value)} />
          </label>
        </>
      )}
      {error && (
        <div role="alert" className="dialog-error">
          <p>{errorText(lang, error.code, error.params, error.text)}</p>
          {refused && report && (
            <button type="button" className="icon-btn" onClick={() => openIt(refused, true, report)}>
              {t.openAnyway}
            </button>
          )}
        </div>
      )}
      {report && <Report report={report} opened={opened} />}
      <div className="dialog-actions">
        {opened ? (
          <button type="button" className="icon-btn" onClick={close}>
            {t.done}
          </button>
        ) : (
          <button type="button" className="icon-btn" onClick={() => run(pasted)}>
            {t.open}
          </button>
        )}
      </div>
    </dialog>
  );
}

function Report({ report, opened }: { report: WokwiReport; opened: boolean }) {
  const t = WOKWI[useLang().lang];
  return (
    <div className="wokwi-report">
      {opened && <p className="wokwi-opened">{t.opened(report.parts.length, report.wires)}</p>}
      {report.parts.length > 0 && (
        <section>
          <h3>{t.broughtIn}</h3>
          <ul>
            {report.parts.map((x) => (
              <li key={x.id}>{t.brought(x.id, x.wokwiType, x.name)}</li>
            ))}
          </ul>
        </section>
      )}
      {report.folded.length > 0 && (
        <section>
          <h3>{t.folded}</h3>
          <ul>
            {report.folded.map((x) => (
              <li key={x.resistor}>{t.foldedLine(x.resistor, x.led, x.ohms)}</li>
            ))}
          </ul>
        </section>
      )}
      {report.leftOut.length > 0 && (
        <section>
          <h3>{t.leftOut}</h3>
          <ul>
            {report.leftOut.map((x) => (
              <li key={x.id}>{t.leftOutLine(x.id, x.wokwiType, t.leftOutReason(x.reason, x.size))}</li>
            ))}
          </ul>
        </section>
      )}
      {report.wiresLeftOut.length > 0 && (
        <section>
          <h3>{t.wires}</h3>
          <ul>
            {report.wiresLeftOut.map((x, i) => (
              <li key={i}>{t.wireLine(x.a, x.b, t.wireReason(x.reason, x.part))}</li>
            ))}
          </ul>
        </section>
      )}
      {report.notes.length > 0 && (
        <section>
          <h3>{t.notes}</h3>
          <ul>
            {report.notes.map((x, i) => (
              <li key={i}>{t.noteLine(x.id, t.note(x.code))}</li>
            ))}
          </ul>
        </section>
      )}
      {opened && <p className="wokwi-closing">{t.closing}</p>}
    </div>
  );
}
