import { CodedError } from "../design/errors";
import { parseDesign } from "../design/schema";
import type { Design } from "../design/types";
import { base64UrlToBytes, bytesToBase64Url } from "./base64url";

/**
 * Share links carry a whole design in the URL fragment (never sent to a
 * server): JSON, deflate-raw compressed when the browser can ("z."), else
 * plain ("p."), as URL-safe base64. Payloads come from other people, so
 * decoding is size-capped and every failure is a friendly Error.
 */

export const SHARE_PREFIX = "#d=";
const LEGACY_PREFIX = "#c=";
export const LEGACY_LINK_MESSAGE =
  "This link was made with an older version of Vizio that's no longer available.";

export const MAX_PAYLOAD_CHARS = 200_000;
export const MAX_INFLATED_CHARS = 2_000_000;

export type ShareFragment =
  | { kind: "design"; payload: string }
  | { kind: "legacy" }
  | { kind: "none" };

export function classifyFragment(hash: string): ShareFragment {
  if (hash.startsWith(SHARE_PREFIX) && hash.length > SHARE_PREFIX.length)
    return { kind: "design", payload: hash.slice(SHARE_PREFIX.length) };
  if (hash.startsWith(LEGACY_PREFIX)) return { kind: "legacy" };
  return { kind: "none" };
}

const DAMAGED = "This link is damaged.";
const TOO_LONG = "This link is too long to open.";
const NO_BROWSER_SUPPORT = "This link can't be opened in this browser.";

async function readAll(r: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = r.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

async function deflate(text: string): Promise<Uint8Array | null> {
  const Compression = globalThis.CompressionStream;
  if (!Compression) return null;
  try {
    const cs = new Compression("deflate-raw");
    const writer = cs.writable.getWriter();
    void writer.write(new TextEncoder().encode(text)).catch(() => undefined);
    void writer.close().catch(() => undefined);
    return await readAll(cs.readable);
  } catch {
    return null;
  }
}

/**
 * Inflates, checking the text against the cap after each chunk: it may pass
 * the cap by at most one chunk before decoding stops.
 */
async function inflate(bytes: Uint8Array): Promise<string> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  void writer.write(bytes as BufferSource).catch(() => undefined);
  void writer.close().catch(() => undefined);
  const reader = ds.readable.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.length > MAX_INFLATED_CHARS) throw new CodedError("link-too-long", TOO_LONG);
    }
    finished = true;
  } finally {
    // Any throw (too long, or not UTF-8) stops the stream instead of leaving it running.
    if (!finished) await reader.cancel().catch(() => undefined);
  }
  return text + decoder.decode();
}

export async function encodeShare(d: Design, base: string): Promise<string> {
  const json = JSON.stringify(d);
  const packed = await deflate(json);
  const payload = packed
    ? `z.${bytesToBase64Url(packed)}`
    : `p.${bytesToBase64Url(new TextEncoder().encode(json))}`;
  return `${base}${SHARE_PREFIX}${payload}`;
}

export async function decodeShare(payload: string): Promise<Design> {
  if (payload.length > MAX_PAYLOAD_CHARS) throw new CodedError("link-too-long", TOO_LONG);
  const kind = payload.slice(0, 2);
  if (kind !== "z." && kind !== "p.") throw new CodedError("link-unreadable", DAMAGED);

  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(payload.slice(2));
  } catch {
    throw new CodedError("link-unreadable", DAMAGED);
  }

  let json: string;
  if (kind === "z.") {
    if (!globalThis.DecompressionStream) throw new CodedError("link-no-support", NO_BROWSER_SUPPORT);
    try {
      json = await inflate(bytes);
    } catch (e) {
      if (e instanceof Error && e.message === TOO_LONG) throw e;
      throw new CodedError("link-unreadable", DAMAGED);
    }
  } else {
    if (bytes.length > MAX_INFLATED_CHARS) throw new CodedError("link-too-long", TOO_LONG);
    try {
      json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new CodedError("link-unreadable", DAMAGED);
    }
  }

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new CodedError("link-unreadable", DAMAGED);
  }
  try {
    return parseDesign(raw);
  } catch (e) {
    const why = e instanceof Error ? e.message : "unknown problem";
    const message = `This link has a design Vizio can't read: ${why}`;
    if (e instanceof CodedError && e.code === "unknown-part") throw new CodedError("link-unknown-part", message, e.params);
    if (e instanceof CodedError && e.code === "design-damaged") throw new CodedError("link-design-damaged", message);
    throw Error(message);
  }
}
