import { ArrowDown, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useUi } from "../i18n/LangProvider";
import type { PinRow } from "../tables/pinTable";

type Props = {
  rows: PinRow[];
  onMark?: (id: string, installed: boolean) => void;
  onFocus?: (id: string | null) => void;
};

export function BuildChecklist({ rows, onMark, onFocus }: Props) {
  const t = useUi().pinTable;
  const [reviewId, setReviewId] = useState<string | null>(() => rows.every((r) => r.installed) ? rows[0]?.wireId ?? null : null);
  const row = rows.find((r) => r.wireId === reviewId) ?? rows.find((r) => !r.installed);
  const id = row?.wireId ?? null;
  const index = row ? rows.indexOf(row) : -1;

  useEffect(() => {
    onFocus?.(id);
    return () => onFocus?.(null);
  }, [id, onFocus]);

  if (!row) return (
    <div className="build-complete">
      <p role="status"><Check aria-hidden size={20} />{t.finished}</p>
      <button type="button" className="icon-btn" onClick={() => setReviewId(rows[0].wireId)}>{t.review}</button>
    </div>
  );

  return (
    <div className="build-step">
      <div className="build-kind">{row.kind === "cable" ? row.name : t.typeWord[row.type]} · {row.installed ? t.wired : t.unwired}</div>
      <div className="build-endpoints" aria-live="polite" aria-atomic="true">
        <div><small>{t.from}</small><strong>{row.from}</strong></div>
        <ArrowDown aria-hidden size={17} />
        <div><small>{t.to}</small><strong>{row.to}</strong></div>
      </div>
      <div className="build-controls">
        {onMark ? (
          <button type="button" className={`icon-btn ${row.installed ? "" : "primary"}`}
            onClick={() => {
              onMark(row.wireId, !row.installed);
              setReviewId(row.installed ? row.wireId : null);
            }}>
            <Check aria-hidden size={16} />{row.installed ? t.unmark : t.mark}
          </button>
        ) : <span className="build-note">{t.copyToMark}</span>}
        <div className="build-navigation">
          <button type="button" className="icon-btn" aria-label={t.previous} title={t.previous}
            disabled={index <= 0} onClick={() => setReviewId(rows[index - 1].wireId)}><ChevronLeft aria-hidden size={16} /></button>
          <span>{index + 1} / {rows.length}</span>
          <button type="button" className="icon-btn" aria-label={t.next} title={t.next}
            disabled={index >= rows.length - 1} onClick={() => setReviewId(rows[index + 1].wireId)}><ChevronRight aria-hidden size={16} /></button>
        </div>
      </div>
    </div>
  );
}
