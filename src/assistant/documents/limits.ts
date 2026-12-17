// The attachment limits, the issue codes and the cancellation error, shared by
// the collection policy (documents.ts) and the binary readers (readers.ts)
// without either importing the other. Every problem is a code (plus optional
// parameters); the words are in src/i18n/assistantDocs.ts.

export const LIMITS: Readonly<Record<"documents" | "fileBytes" | "totalBytes" | "textChars" | "contextChars" | "pdfPages" | "nameChars" | "timeoutMs", number>> = Object.freeze({
  documents: 20,
  fileBytes: 10 * 1024 * 1024,
  totalBytes: 40 * 1024 * 1024,
  textChars: 100_000,
  contextChars: 60_000,
  pdfPages: 100,
  nameChars: 512,
  timeoutMs: 30_000,
});

/** Why a file was left out or stopped. */
export type DocIssueCode =
  | "bad-name"
  | "hidden-path"
  | "credential"
  | "unsupported"
  | "size-unavailable"
  | "too-big"
  | "collection-full"
  | "collection-too-big"
  | "size-changed"
  | "duplicate"
  | "not-utf8"
  | "binary"
  | "empty"
  | "image-only-pdf"
  | "password-pdf"
  | "corrupt-pdf"
  | "pdf-reader-failed"
  | "docx-unreadable"
  | "docx-reader-failed"
  | "timeout"
  | "cancelled"
  | "reload"
  | "context-too-big"
  | "folder"
  | "unreadable";

/** A note on a document that was read only in part. */
export type DocWarningCode = "partial-chars" | "partial-pages" | "partial-chars-pdf" | "docx-message";

export type DocParams = Record<string, string | number>;

export interface DocWarning {
  code: DocWarningCode;
  /** `docx-message`: `{ text }`, the library's own message as it wrote it. */
  params?: DocParams;
}

export interface DocIssue {
  name: string;
  code: DocIssueCode;
  params?: DocParams;
}

/** An error that carries a code; the page words it. */
export class DocumentError extends Error {
  readonly code: DocIssueCode;
  readonly params?: DocParams;
  constructor(code: DocIssueCode, params?: DocParams) {
    super(code);
    this.name = "DocumentError";
    this.code = code;
    this.params = params;
  }
}

export const documentAbortError = (): DOMException => new DOMException("Document import cancelled.", "AbortError");

export const isAbort = (error: unknown): boolean => (error as { name?: string } | null)?.name === "AbortError";

/** A deployed site keeps only the running release's scripts: a tab opened before a deploy that loads a reader gets a 404, and the fix is a reload. */
export async function lazyImport<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch {
    throw new DocumentError("reload");
  }
}

/** A worker script that never loaded fires a plain Event; an error raised while it runs is an ErrorEvent with a message. */
export const workerLoadFailed = (event: unknown): boolean => {
  const message = (event as { message?: unknown } | null)?.message;
  return !(typeof message === "string" && message);
};

/** A load failure means a removed release only when the script itself is gone (404); anything else keeps the reader's own error. */
export async function workerError(
  event: unknown,
  url: string,
  fallback: () => DocumentError,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<DocumentError> {
  if (!workerLoadFailed(event)) return fallback();
  try {
    return (await fetchImpl(url, { method: "HEAD", cache: "no-store" })).status === 404 ? new DocumentError("reload") : fallback();
  } catch {
    return fallback();
  }
}
