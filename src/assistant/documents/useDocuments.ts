// The documents attached to the assistant: in this tab's memory only, never in
// the design, storage, history, share links or exports. The panel clears them
// for a new thread and for another design.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { documentContext, importDocuments, type AttachedDocument, type DocumentContext, type ExtractBinary } from "./documents";
import { isAbort, type DocIssue } from "./limits";

export interface ImportProgress {
  name: string;
  /** Zero-based. */
  index: number;
  total: number;
}

/** What the last import ended as, for the status line. */
export type ImportOutcome = "ready" | "cancelled" | "failed" | null;

export interface DocumentsApi {
  documents: AttachedDocument[];
  selected: ReadonlySet<string>;
  issues: DocIssue[];
  /** Set while files are being read. */
  importing: ImportProgress | null;
  cancelling: boolean;
  outcome: ImportOutcome;
  /** True while a request runs (or the caller says so): nothing can change. */
  busy: boolean;
  /** The selected documents framed for a request, with what each contributes. */
  contextInfo: DocumentContext;
  add(files: Iterable<File> | ArrayLike<File>, extraIssues?: DocIssue[]): Promise<void>;
  cancel(): void;
  toggle(id: string): void;
  remove(id: string): void;
  clear(): void;
  /** The framed text of the selected documents (empty text when none). */
  context(): DocumentContext;
  setBusy(on: boolean): void;
}

export function useDocuments(options: { extractBinary?: ExtractBinary } = {}): DocumentsApi {
  const [documents, setDocuments] = useState<AttachedDocument[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [issues, setIssues] = useState<DocIssue[]>([]);
  const [importing, setImporting] = useState<ImportProgress | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [outcome, setOutcome] = useState<ImportOutcome>(null);
  const [busy, setBusyState] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const live = useRef({ documents, busy, extractBinary: options.extractBinary });
  live.current = { documents, busy, extractBinary: options.extractBinary };

  const contextInfo = useMemo(() => documentContext(documents.filter((d) => selected.has(d.id))), [documents, selected]);
  const contextRef = useRef(contextInfo);
  contextRef.current = contextInfo;

  // A closing panel must not leave a reader running.
  useEffect(() => () => controller.current?.abort(), []);

  const add = useCallback(async (files: Iterable<File> | ArrayLike<File>, extraIssues: DocIssue[] = []) => {
    if (live.current.busy || controller.current) return;
    const input = Array.from(files);
    if (!input.length && !extraIssues.length) return;
    const gen = ++generation.current;
    const ctl = new AbortController();
    controller.current = ctl;
    setIssues(extraIssues);
    setOutcome(null);
    setCancelling(false);
    setImporting({ name: "", index: 0, total: input.length });
    try {
      const result = await importDocuments(input, {
        existing: live.current.documents,
        extractBinary: live.current.extractBinary,
        signal: ctl.signal,
        onProgress: (p) => {
          if (gen === generation.current) setImporting(p);
        },
      });
      if (gen !== generation.current) return;
      const previous = new Set(live.current.documents.map((d) => d.id));
      setDocuments(result.documents);
      setSelected((s) => {
        const next = new Set(s);
        for (const d of result.documents) if (!previous.has(d.id)) next.add(d.id);
        return next;
      });
      setIssues([...extraIssues, ...result.issues]);
      setOutcome(ctl.signal.aborted ? "cancelled" : "ready");
    } catch (error) {
      if (gen !== generation.current) return;
      setIssues([...extraIssues, { name: "", code: isAbort(error) ? "cancelled" : "unreadable" }]);
      setOutcome("failed");
    } finally {
      if (gen === generation.current) {
        controller.current = null;
        setImporting(null);
        setCancelling(false);
      }
    }
  }, []);

  const cancel = useCallback(() => {
    if (!controller.current || live.current.busy) return;
    controller.current.abort();
    setCancelling(true);
  }, []);

  const toggle = useCallback((id: string) => {
    if (live.current.busy || controller.current) return;
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const remove = useCallback((id: string) => {
    if (live.current.busy || controller.current) return;
    setDocuments((d) => d.filter((x) => x.id !== id));
    setSelected((s) => {
      const next = new Set(s);
      next.delete(id);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    controller.current = null;
    setDocuments([]);
    setSelected(new Set());
    setIssues([]);
    setImporting(null);
    setCancelling(false);
    setOutcome(null);
  }, []);

  const context = useCallback(() => contextRef.current, []);

  return { documents, selected, issues, importing, cancelling, outcome, busy, contextInfo, add, cancel, toggle, remove, clear, context, setBusy: setBusyState };
}
