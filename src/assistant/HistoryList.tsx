// The saved conversations over the panel's body (after Schematica's
// assistant-history): a search, then a row a conversation with its first
// message, the design's name, the date and the last answer. A row opens its
// conversation; deleting one asks in the row itself.

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import type { Lang } from "../i18n/lang";
import type { Conversation } from "./conversations";

type Props = {
  lang: Lang;
  list: readonly Conversation[];
  current: string | null;
  failed: boolean;
  onOpen(id: string): void;
  onDelete(id: string): void;
  onBack(): void;
};

const dateText = (ms: number, lang: Lang) => {
  try {
    return new Date(ms).toLocaleString(lang === "zh" ? "zh-CN" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
  }
};

export function HistoryList({ lang, list, current, failed, onOpen, onDelete, onBack }: Props) {
  const t = ASSISTANT_PANEL[lang];
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus(), []);
  const needle = query.trim().toLocaleLowerCase();
  const rows = needle
    ? list.filter((c) => [c.title, c.designName, c.draft, ...c.visible.map((m) => m.text)].join(" ").toLocaleLowerCase().includes(needle))
    : list;

  return (
    <section className="assistant-history" aria-label={t.history}>
      <div className="assistant-history-head">
        <h3>{t.conversations}</h3>
        <button type="button" onClick={onBack}>
          {t.back}
        </button>
      </div>
      <p className="assistant-note">{t.historyNote}</p>
      {failed && (
        <p className="assistant-note is-warn" role="status">
          {t.historyFailed}
        </p>
      )}
      <input ref={search} type="search" placeholder={t.search} aria-label={t.search} autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="assistant-history-list">
        {rows.length === 0 && <li className="assistant-history-empty">{needle ? t.noMatch : t.empty}</li>}
        {rows.map((c) => {
          const title = c.title || t.untitled;
          const lastAnswer = [...c.visible].reverse().find((m) => m.role === "assistant" && m.text)?.text ?? "";
          const preview = (c.draft || lastAnswer).replace(/\s+/g, " ").slice(0, 140);
          if (confirming === c.id)
            return (
              <li key={c.id} className="assistant-history-row is-confirming" data-conversation-row={c.id}>
                <p role="alert">{t.confirmDelete}</p>
                <span className="assistant-history-confirm">
                  <button
                    type="button"
                    className="is-danger"
                    onClick={() => {
                      setConfirming(null);
                      onDelete(c.id);
                    }}
                  >
                    {t.deleteYes}
                  </button>
                  <button type="button" autoFocus onClick={() => setConfirming(null)}>
                    {t.deleteNo}
                  </button>
                </span>
              </li>
            );
          return (
            <li key={c.id} className="assistant-history-row" data-conversation-row={c.id}>
              <button type="button" className="assistant-history-open" aria-current={c.id === current ? "true" : undefined} onClick={() => onOpen(c.id)}>
                <strong>{title}</strong>
                <span>{c.designName || t.untitledDesign}</span>
                <time dateTime={new Date(c.updatedAt).toISOString()}>{dateText(c.updatedAt, lang)}</time>
                {preview && <small>{c.draft ? t.draft(preview) : preview}</small>}
              </button>
              <button type="button" className="assistant-icon-btn" aria-label={t.deleteLabel(title)} title={t.deleteLabel(title)} onClick={() => setConfirming(c.id)}>
                <X aria-hidden size={14} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
