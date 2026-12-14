// The view modes beside the zoom controls (rulings R174): Present, Record and
// Full screen. Record and Full screen are left out where the browser has
// neither; while a recording runs, Record is its clock and the way to stop it.

import { CircleStop, Expand, Image, Presentation, Shrink, Video } from "lucide-react";
import { useLang } from "../i18n/LangProvider";
import { PICTURE } from "../i18n/picture";
import { STAGE } from "../i18n/stage";
import { clock } from "../record/recorder";
import type { Fullscreen } from "./useFullscreen";

type Props = {
  onPresent(): void;
  fullscreen: Fullscreen;
  /** Absent where the browser can't record; `ms` is set while a recording runs. */
  record?: { ms: number | null; start(): void; stop(): void };
  /** The Picture view (R182, R186): the design as real parts, in the diagram's place. */
  picture?: { on: boolean; set(on: boolean): void };
};

export function StageTools({ onPresent, fullscreen, record, picture }: Props) {
  const { lang } = useLang();
  const t = STAGE[lang];
  return (
    <div className="view-controls stage-tools" role="group" aria-label={t.tools}>
      {picture && (
        <button
          type="button"
          className="icon-btn picture-btn"
          aria-label={PICTURE[lang].toggle}
          title={PICTURE[lang].toggleTitle}
          aria-pressed={picture.on}
          data-picture-btn=""
          onClick={() => picture.set(!picture.on)}
        >
          <Image aria-hidden size={16} />
          <span>{PICTURE[lang].toggle}</span>
        </button>
      )}
      <button type="button" className="icon-btn present-btn" aria-label={t.present.start} title={t.present.startTitle} data-present-btn="" onClick={onPresent}>
        <Presentation aria-hidden size={16} />
        <span>{t.present.start}</span>
      </button>
      {record && <RecordButton record={record} />}
      {fullscreen.supported && (
        <button
          type="button"
          className="icon-btn"
          aria-label={fullscreen.active ? t.fullscreen.exit : t.fullscreen.enter}
          title={fullscreen.active ? t.fullscreen.exit : t.fullscreen.enter}
          aria-pressed={fullscreen.active}
          data-fullscreen-btn=""
          onClick={fullscreen.toggle}
        >
          {fullscreen.active ? <Shrink aria-hidden size={16} /> : <Expand aria-hidden size={16} />}
        </button>
      )}
    </div>
  );
}

/** Record, or the running recording's clock, which stops it. `pill`: the corner copy of a narrow window. */
export function RecordButton({ record, pill }: { record: NonNullable<Props["record"]>; pill?: boolean }) {
  const { lang } = useLang();
  const t = STAGE[lang].record;
  if (record.ms === null)
    return (
      <button type="button" className="icon-btn record-btn" aria-label={t.start} title={t.startTitle} data-record-btn="" onClick={record.start}>
        <Video aria-hidden size={16} />
      </button>
    );
  return (
    <button
      type="button"
      className={`icon-btn record-btn record-live${pill ? " recording-pill" : ""}`}
      aria-label={t.stopTitle}
      title={t.stopTitle}
      data-record-stop=""
      onClick={record.stop}
    >
      <CircleStop aria-hidden size={16} />
      <span className="record-clock">{clock(record.ms)}</span>
    </button>
  );
}
