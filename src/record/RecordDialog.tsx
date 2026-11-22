// The recorder's dialog (rulings R174): before a recording, what will happen
// and the two choices; after one, the video with Save, Share and Discard. It
// is closed while the recording runs, so it is never in the picture.

import { CircleStop, Download, Share2, Video } from "lucide-react";
import { useId, useRef, useState } from "react";
import { slugOf } from "../export/slug";
import { useLang, useUi } from "../i18n/LangProvider";
import { STAGE } from "../i18n/stage";
import { DialogHead } from "../ui/DialogHead";
import { downloadBlob } from "../ui/ExportMenu";
import { useModalDialog } from "../ui/useModalDialog";
import { MAX_RECORDING_MS, clock, sizeText, type Recording } from "./recorder";
import type { Recorder } from "./useRecorder";

type Props = {
  open: boolean;
  recorder: Recorder;
  designName: string;
  /** Start was pressed: the app starts the recorder and closes this once it runs. */
  onBegin(opts: { mic: boolean; present: boolean }): void;
  onClose(): void;
};

const fileOf = (rec: Recording, designName: string) =>
  new File([rec.blob], `${slugOf(designName)}-recording.${rec.ext}`, { type: rec.blob.type });

function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function RecordDialog({ open, recorder, designName, onBegin, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang();
  const t = STAGE[lang].record;
  const closeLabel = useUi().notice.close;
  const titleId = useId();
  const [mic, setMic] = useState(false);
  const [present, setPresent] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const close = useModalDialog(ref, open, onClose, () => setShareFailed(false));
  const s = recorder.state;

  const share = async (rec: Recording) => {
    setShareFailed(false);
    try {
      await navigator.share({ files: [fileOf(rec, designName)], title: designName });
    } catch (e) {
      // Closing the share sheet is a choice, not a failure.
      if ((e as { name?: string } | null)?.name !== "AbortError") setShareFailed(true);
    }
  };

  return (
    <dialog ref={ref} className="designs-dialog record-dialog" aria-labelledby={titleId} onClose={onClose} data-record-dialog={s.kind}>
      <DialogHead id={titleId} title={s.kind === "done" ? t.doneTitle : t.title} closeLabel={closeLabel} onClose={close} />
      {/* Closed, it holds nothing: no video element waits unseen. */}
      {!open ? null : s.kind === "done" ? (
        <>
          <video className="record-preview" src={s.url} controls playsInline data-record-preview="" />
          <p className="record-details">{t.details(clock(s.recording.ms), sizeText(s.recording.blob.size))}</p>
          {s.mic === "refused" && <p className="record-note">{t.micDenied}</p>}
          {shareFailed && (
            <p className="dialog-error" role="alert">
              {t.shareFailed}
            </p>
          )}
          <div className="dialog-actions record-actions">
            <button type="button" className="icon-btn primary" data-record-save="" onClick={() => downloadBlob(s.recording.blob, fileOf(s.recording, designName).name)}>
              <Download aria-hidden size={16} />
              {t.save}
            </button>
            {canShareFile(fileOf(s.recording, designName)) && (
              <button type="button" className="icon-btn" data-record-share="" onClick={() => void share(s.recording)}>
                <Share2 aria-hidden size={16} />
                {t.share}
              </button>
            )}
            <button type="button" className="icon-btn" onClick={recorder.reset}>
              <Video aria-hidden size={16} />
              {t.again}
            </button>
            <button
              type="button"
              className="icon-btn danger record-discard"
              onClick={() => {
                recorder.reset();
                close();
              }}
            >
              {t.discard}
            </button>
          </div>
        </>
      ) : s.kind === "recording" ? (
        <div className="dialog-actions record-actions">
          <p className="record-running" role="status">
            <span className="record-dot" aria-hidden />
            {t.recording(clock(s.ms))}
          </p>
          <button type="button" className="icon-btn" onClick={recorder.stop}>
            <CircleStop aria-hidden size={16} />
            {t.stopTitle}
          </button>
        </div>
      ) : !recorder.supported ? (
        <p className="record-intro" data-record-unsupported="">
          {t.unsupported}
        </p>
      ) : (
        <>
          <p className="record-intro">{t.intro}</p>
          <p className="record-note">{t.privacy}</p>
          <label className="record-check">
            <input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} />
            {t.mic}
          </label>
          <label className="record-check">
            <input type="checkbox" checked={present} onChange={(e) => setPresent(e.target.checked)} />
            {t.withPresent}
          </label>
          <p className="record-note">{t.limit(MAX_RECORDING_MS / 60_000)}</p>
          {s.kind === "error" && (
            <p className="dialog-error" role="alert">
              {s.reason === "denied" ? t.denied : s.reason === "unsupported" ? t.unsupported : t.failed}
            </p>
          )}
          <div className="dialog-actions record-actions">
            <button
              type="button"
              className="icon-btn primary"
              data-record-begin=""
              disabled={s.kind === "asking"}
              onClick={() => onBegin({ mic, present })}
            >
              <Video aria-hidden size={16} />
              {s.kind === "asking" ? t.asking : t.begin}
            </button>
            <button type="button" className="icon-btn" onClick={close}>
              {t.cancel}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
