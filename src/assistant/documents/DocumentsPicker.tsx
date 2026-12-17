// The documents picker in the assistant's foot: Add files, Add folder, a drop
// area, the list (select, preview as plain text, remove), progress with
// Cancel and the issues. Everything shown is text nodes; nothing here reaches
// storage or a provider.

import { useId, useRef, useState } from "react";
import { useLang } from "../../i18n/LangProvider";
import { ASSISTANT_DOCS, issueText, warningText } from "../../i18n/assistantDocs";
import { DialogHead } from "../../ui/DialogHead";
import { useModalDialog } from "../../ui/useModalDialog";
import { LIMITS, SUPPORTED_ACCEPT, type AttachedDocument } from "./documents";
import type { DocIssue } from "./limits";
import type { DocumentsApi } from "./useDocuments";

export function DocumentsPicker({ docs }: { docs: DocumentsApi }) {
  const { lang } = useLang();
  const t = ASSISTANT_DOCS[lang];
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [previewing, setPreviewing] = useState<AttachedDocument | null>(null);
  const [over, setOver] = useState(false);
  const locked = docs.busy || !!docs.importing;
  const entries = new Map(docs.contextInfo.entries.map((e) => [e.id, e]));
  const closePreview = useModalDialog(dialog, previewing !== null, () => setPreviewing(null));

  const pick = (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    void docs.add(files);
  };

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (locked) return;
    const items = Array.from(e.dataTransfer?.items ?? []).filter((i) => i.kind === "file");
    const extra: DocIssue[] = [];
    const files = items.length
      ? items.flatMap((item) => {
          if (item.webkitGetAsEntry?.()?.isDirectory) {
            extra.push({ name: "", code: "folder" });
            return [];
          }
          const f = item.getAsFile();
          return f ? [f] : [];
        })
      : Array.from(e.dataTransfer?.files ?? []);
    void docs.add(files, extra);
  };

  const status = docs.importing
    ? docs.cancelling
      ? t.cancelling
      : docs.importing.name
        ? t.reading(docs.importing.name, docs.importing.index + 1, docs.importing.total)
        : ""
    : docs.outcome === "ready"
      ? t.ready(docs.documents.length)
      : docs.outcome === "cancelled"
        ? t.cancelledKept
        : docs.outcome === "failed"
          ? t.failed
          : "";

  return (
    <div
      className={`assistant-docs${over ? " is-over" : ""}`}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer?.types ?? []).includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = locked ? "none" : "copy";
        if (!locked) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <div className="assistant-docs-head">
        <strong>{t.title}</strong>
        <div className="assistant-docs-buttons">
          <button type="button" disabled={locked} onClick={() => filesInput.current?.click()}>
            {t.addFiles}
          </button>
          <button type="button" disabled={locked} onClick={() => folderInput.current?.click()}>
            {t.addFolder}
          </button>
          {docs.documents.length > 0 && !docs.importing && (
            <button type="button" disabled={docs.busy} onClick={docs.clear}>
              {t.clear}
            </button>
          )}
          {docs.importing && (
            <button type="button" disabled={docs.busy || docs.cancelling} onClick={docs.cancel}>
              {t.cancel}
            </button>
          )}
        </div>
      </div>
      <input ref={filesInput} type="file" multiple hidden accept={SUPPORTED_ACCEPT} aria-label={t.fileInputLabel} disabled={locked} onChange={(e) => pick(e.currentTarget)} />
      <input
        ref={(el) => {
          folderInput.current = el;
          el?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        multiple
        hidden
        aria-label={t.folderInputLabel}
        disabled={locked}
        onChange={(e) => pick(e.currentTarget)}
      />
      <p className="assistant-docs-note">{docs.documents.length ? t.privacy : `${t.dropHint}. ${t.privacy}`}</p>
      <div className="assistant-docs-status" role="status" aria-live="polite">
        {status}
      </div>
      {docs.documents.length > 0 && (
        <>
          <p className="assistant-docs-summary">
            {t.summary(docs.selected.size, docs.documents.length, docs.contextInfo.totalChars, LIMITS.contextChars)}
          </p>
          <ul className="assistant-docs-list">
            {docs.documents.map((d) => {
              const e = entries.get(d.id);
              const note = d.warnings.map((w) => warningText(lang, w));
              return (
                <li key={d.id} className="assistant-doc">
                  <label className="assistant-doc-name">
                    <input type="checkbox" checked={docs.selected.has(d.id)} disabled={locked} aria-label={t.selectLabel(d.name)} onChange={() => docs.toggle(d.id)} />
                    <span>{d.name}</span>
                  </label>
                  <small className="assistant-doc-count">
                    {e ? t.characters(e.used, e.total) : t.notSelected(d.text.length)}
                    {e?.partial ? ` · ${t.partial}` : ""}
                  </small>
                  {note.length > 0 && <small className="assistant-doc-warning">{note.join(" ")}</small>}
                  <span className="assistant-doc-actions">
                    <button type="button" onClick={() => setPreviewing(d)}>
                      {t.preview}
                    </button>
                    <button type="button" disabled={locked} onClick={() => docs.remove(d.id)}>
                      {t.remove}
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {docs.issues.length > 0 && !docs.importing && (
        <div className="assistant-docs-issues" role="status">
          <p>{t.skipped(docs.issues.length)}</p>
          <ul>
            {docs.issues.map((i, n) => (
              <li key={n}>{i.name ? `${i.name}: ${issueText(lang, i.code, i.params)}` : issueText(lang, i.code, i.params)}</li>
            ))}
          </ul>
        </div>
      )}
      <dialog ref={dialog} className="designs-dialog assistant-docs-preview" aria-labelledby={titleId}
        onClose={() => setPreviewing(null)}
        // Escape here only closes the preview: it must not reach the panel, which would close and stop a running request.
        onKeyDown={(e) => {
          if (e.key === "Escape") e.stopPropagation();
        }}
      >
        {previewing && (
          <>
            <DialogHead id={titleId} title={t.previewTitle(previewing.name)} closeLabel={t.closePreview} onClose={closePreview} />
            <p className="assistant-docs-note">
              {t.characters(previewing.text.length, previewing.text.length)}
              {previewing.warnings.length > 0 ? ` · ${previewing.warnings.map((w) => warningText(lang, w)).join(" ")}` : ""}
            </p>
            <pre className="assistant-docs-text" tabIndex={0}>
              {previewing.text}
            </pre>
          </>
        )}
      </dialog>
    </div>
  );
}
