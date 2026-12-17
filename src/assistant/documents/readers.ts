// The binary readers: PDF (pdf.js in a module worker) and .docx (mammoth in
// its own module worker). Loaded only when such a file is attached
// (documents.ts imports this lazily), and kept out of the service worker's
// precache (vite.config.ts). Each call owns its workers, so there is never a
// shared parser to invalidate; a timeout, a cancel or a finished read ends
// them. Every failure is a DocumentError code.

import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import docxWorkerUrl from "./docxWorker.ts?worker&url";
import {
  DocumentError,
  LIMITS,
  documentAbortError,
  lazyImport,
  workerError,
  type DocWarning,
} from "./limits";
import type { DocxReply } from "./docxWorker";
import type { ExtractResult } from "./documents";

/** Where pdf.js finds its predefined CMaps (the CJK and other legacy encodings Chinese datasheets use); the build emits them there (vite.config.ts). */
export const pdfCMapUrl = (): string =>
  new URL(`${import.meta.env.BASE_URL}assets/pdfjs-cmaps-${__PDFJS_VERSION__}/`, globalThis.location?.href ?? "http://localhost/").href;

/**
 * pdf.js's loading options: nothing that reaches the network or runs code from
 * the file. Standard font files are not served: text extraction never draws a
 * glyph, so a font that is not embedded costs nothing here.
 */
export const pdfOptions = (data: ArrayBuffer) => ({
  data: new Uint8Array(data),
  cMapUrl: pdfCMapUrl(),
  cMapPacked: true,
  useWorkerFetch: false,
  useWasm: false,
  disableAutoFetch: true,
  disableFontFace: true,
  useSystemFonts: false,
  isOffscreenCanvasSupported: false,
  isImageDecoderSupported: false,
  isEvalSupported: false,
  enableXfa: false,
  verbosity: 0,
  stopAtErrors: true,
});

interface PdfPage {
  getTextContent(): Promise<{ items: ({ str?: unknown; hasEOL?: boolean } | object)[] }>;
  cleanup(): unknown;
}
export interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
}

/** The text of an opened PDF: its first LIMITS.pdfPages pages, at most LIMITS.textChars characters, with codes for what was left out. */
export async function pdfText(pdf: PdfDocumentLike, check: () => void = () => {}): Promise<ExtractResult> {
  const warnings: DocWarning[] = [];
  const parts: string[] = [];
  let length = 0;
  const pages = Math.min(pdf.numPages, LIMITS.pdfPages);
  if (pdf.numPages > pages) warnings.push({ code: "partial-pages" });
  for (let index = 1; index <= pages; index++) {
    check();
    const page = await pdf.getPage(index);
    try {
      const content = await page.getTextContent();
      check();
      const text =
        content.items
          .map((item) => {
            const i = item as { str?: unknown; hasEOL?: boolean };
            return typeof i.str === "string" ? i.str + (i.hasEOL ? "\n" : " ") : "";
          })
          .join("") + "\n";
      parts.push(text.slice(0, Math.max(0, LIMITS.textChars - length)));
      length += text.length;
      if (length >= LIMITS.textChars) {
        warnings.push({ code: "partial-chars-pdf" });
        break;
      }
    } finally {
      page.cleanup();
    }
  }
  let text = parts.join("");
  if (/[\uD800-\uDBFF]$/.test(text)) text = text.slice(0, -1);
  if (!text.trim()) throw new DocumentError("image-only-pdf");
  return { text, warnings };
}

export async function extractBinary(file: File, { signal, data }: { signal?: AbortSignal; data?: ArrayBuffer } = {}): Promise<ExtractResult> {
  if (!Number.isSafeInteger(file.size) || file.size > LIMITS.fileBytes) throw new DocumentError("too-big");
  if (signal?.aborted) throw documentAbortError();
  const kind = file.name.split(".").pop()!.toLowerCase();
  if (kind !== "pdf" && kind !== "docx") throw new DocumentError("unsupported");
  let worker: Worker | undefined;
  let pdfWorker: { destroy(): void } | undefined;
  let loadingTask: { destroy(): unknown; onPassword?: unknown; promise: Promise<PdfDocumentLike> } | undefined;
  let stopped = false;
  const check = () => {
    if (stopped || signal?.aborted) throw documentAbortError();
  };
  const cleanup = () => {
    // destroy() may wait for an unresponsive worker; termination is immediate and
    // cancellation does not wait for the acknowledgement.
    if (loadingTask) {
      try {
        Promise.resolve(loadingTask.destroy()).catch(() => {});
      } catch {
        /* already gone */
      }
    }
    pdfWorker?.destroy();
    worker?.terminate();
  };
  let rejectStop!: (e: unknown) => void;
  const stopPromise = new Promise<never>((_, reject) => {
    rejectStop = reject;
  });
  stopPromise.catch(() => {});
  const stop = (error: unknown) => {
    stopped = true;
    cleanup();
    rejectStop(error);
  };
  const abort = () => stop(documentAbortError());
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => stop(new DocumentError("timeout")), LIMITS.timeoutMs);
  try {
    return await Promise.race([
      stopPromise,
      (async (): Promise<ExtractResult> => {
        data ??= await file.arrayBuffer();
        check();
        if (data.byteLength !== file.size) throw new DocumentError("size-changed");
        if (kind === "docx") {
          const bytes = data;
          worker = new Worker(docxWorkerUrl, { type: "module" });
          const w = worker;
          return await new Promise<ExtractResult>((resolve, reject) => {
            w.onmessage = ({ data: result }: MessageEvent<DocxReply>) => {
              if ("error" in result) reject(new DocumentError(result.error === "empty" ? "empty" : "docx-unreadable"));
              else {
                const warnings: DocWarning[] = result.warnings.map((text) => ({ code: "docx-message", params: { text } }));
                if (result.truncated) warnings.push({ code: "partial-chars" });
                resolve({ text: result.text, warnings });
              }
            };
            w.onerror = (event) => {
              void workerError(event, docxWorkerUrl, () => new DocumentError("docx-reader-failed")).then(reject);
            };
            w.onmessageerror = () => reject(new DocumentError("docx-reader-failed"));
            w.postMessage({ data: bytes, maxChars: LIMITS.textChars }, [bytes]);
          });
        }
        const pdfjs = await lazyImport(() => import("pdfjs-dist"));
        check();
        worker = new Worker(pdfWorkerUrl, { type: "module" });
        worker.onerror = (event) => {
          void workerError(event, pdfWorkerUrl, () => new DocumentError("pdf-reader-failed")).then(stop);
        };
        pdfWorker = new pdfjs.PDFWorker({ port: worker as never });
        const task = pdfjs.getDocument({ ...pdfOptions(data), worker: pdfWorker as never }) as unknown as NonNullable<typeof loadingTask>;
        loadingTask = task;
        task.onPassword = () => stop(new DocumentError("password-pdf"));
        const pdf = await task.promise;
        check();
        return await pdfText(pdf, check);
      })(),
    ]);
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === "InvalidPDFException" || name === "FormatError") throw new DocumentError("corrupt-pdf");
    if (name === "PasswordException") throw new DocumentError("password-pdf");
    throw error;
  } finally {
    stopped = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    cleanup();
  }
}
