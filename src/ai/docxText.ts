import mammoth from "mammoth/mammoth.browser.js";

/** Runs in the disposable document worker; never converts untrusted HTML. */
export async function readDocxText(
  bytes: ArrayBuffer,
  cap: number,
): Promise<{ text: string; truncated: boolean }> {
  const result = await mammoth.extractRawText({ arrayBuffer: bytes });
  const text = result.value
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text: text.slice(0, cap), truncated: text.length > cap };
}
