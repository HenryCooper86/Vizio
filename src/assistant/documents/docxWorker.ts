// The .docx reader's own module worker: mammoth's extractRawText over an
// ArrayBuffer, off the page's thread so a hostile file can only stall (and be
// terminated by) this worker. It reports codes, never sentences: the page words
// them in the reader's language (readers.ts). Mammoth's own messages pass
// through as it wrote them.
import mammoth from "mammoth/mammoth.browser.min.js";

export interface DocxRequest {
  data: ArrayBuffer;
  maxChars: number;
}
export type DocxReply =
  | { text: string; warnings: string[]; truncated: boolean }
  | { error: "empty" | "unreadable" };

self.onmessage = async ({ data: { data, maxChars } }: MessageEvent<DocxRequest>) => {
  let empty = false;
  try {
    // extractRawText uses the browser's Files adapter, which rejects every
    // external file read, and produces no document HTML.
    const result = await mammoth.extractRawText({ arrayBuffer: data });
    let text = result.value;
    const warnings = result.messages.map((message) => String(message.message));
    let truncated = false;
    if (text.length > maxChars) {
      let end = maxChars;
      if (/[\uD800-\uDBFF]/.test(text[end - 1]) && /[\uDC00-\uDFFF]/.test(text[end])) end--;
      text = text.slice(0, end);
      truncated = true;
    }
    if (!text.trim()) {
      empty = true;
      throw new Error("empty");
    }
    (self as unknown as Worker).postMessage({ text, warnings, truncated } satisfies DocxReply);
  } catch {
    (self as unknown as Worker).postMessage({ error: empty ? "empty" : "unreadable" } satisfies DocxReply);
  }
};
