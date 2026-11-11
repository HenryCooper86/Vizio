// SSE parsing and the streaming call. Errors leave as ChatFailure; the key is
// scrubbed from anything the provider echoes back.

import type { ProviderKind } from "./providers";

export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "cut-off" }
  | { type: "error"; message: string }
  | { type: "done" };

export type ChatError = { kind: "unreachable" | "key" | "rate" | "other"; status?: number; detail?: string };

export class ChatFailure extends Error {
  readonly chat: ChatError;
  constructor(chat: ChatError) {
    super(chat.kind);
    this.name = "ChatFailure";
    this.chat = chat;
  }
}

/** The key comes out first, then the cut: a key straddling the cut can't leak in part. */
function errorText(raw: unknown, key: string): string {
  const text = String(raw ?? "");
  return (key ? text.split(key).join("[key]") : text).slice(0, 200);
}

function lineEvents(kind: ProviderKind, data: string, key: string): StreamEvent[] {
  if (kind === "openai" && data === "[DONE]") return [{ type: "done" }];
  let j: any;
  try {
    j = JSON.parse(data);
  } catch {
    return [];
  }
  const out: StreamEvent[] = [];
  if (kind === "anthropic") {
    if (j?.type === "content_block_delta" && j.delta?.type === "text_delta" && typeof j.delta.text === "string") {
      if (j.delta.text) out.push({ type: "text", text: j.delta.text });
    } else if (j?.type === "message_delta" && j.delta?.stop_reason === "max_tokens") out.push({ type: "cut-off" });
    else if (j?.type === "message_stop") out.push({ type: "done" });
    else if (j?.type === "error") out.push({ type: "error", message: errorText(j.error?.message, key) });
    return out;
  }
  if (j?.error) return [{ type: "error", message: errorText(typeof j.error === "string" ? j.error : j.error?.message, key) }];
  const c = j?.choices?.[0];
  if (typeof c?.delta?.content === "string" && c.delta.content) out.push({ type: "text", text: c.delta.content });
  if (c?.finish_reason === "length") out.push({ type: "cut-off" });
  return out;
}

/** Stateful: feed chunks as they arrive; lines may split anywhere. */
export function parseSse(kind: ProviderKind, key = ""): (chunk: string) => StreamEvent[] {
  let buf = "";
  // An event's data may span several "data:" lines, joined by newlines; a blank line ends it.
  // Providers send one line an event, so a line that is whole on its own goes out at once.
  let data: string[] = [];
  const whole = (text: string) => {
    if (text === "[DONE]") return true;
    try {
      JSON.parse(text);
      return true;
    } catch {
      return false;
    }
  };
  return (chunk) => {
    buf += chunk;
    // A trailing "\r" may be half of a CRLF: keep it for the next chunk.
    const held = buf.endsWith("\r") ? "\r" : "";
    const lines = (held ? buf.slice(0, -1) : buf).split(/\r\n|\r|\n/);
    buf = (lines.pop() ?? "") + held;
    const out: StreamEvent[] = [];
    for (const line of lines) {
      if (line === "") {
        data = []; // the event ended; data that never made sense is dropped
        continue;
      }
      if (!line.startsWith("data:")) continue;
      data.push(line.slice(5).trim());
      const text = data.join("\n");
      if (!whole(text)) continue;
      data = [];
      out.push(...lineEvents(kind, text, key));
    }
    return out;
  };
}

function keyOf(init: RequestInit): string {
  const h = (init.headers ?? {}) as Record<string, string>;
  const v = h["x-api-key"] ?? h["authorization"] ?? "";
  return v.replace(/^Bearer /, "");
}

async function failure(res: Response, key: string): Promise<ChatFailure> {
  const status = res.status;
  if (status === 401 || status === 403) return new ChatFailure({ kind: "key", status });
  if (status === 429) return new ChatFailure({ kind: "rate", status });
  let detail = "";
  try {
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      detail = String(j?.error?.message ?? j?.message ?? (typeof j?.error === "string" ? j.error : text));
    } catch {
      detail = text;
    }
  } catch {
    /* no body */
  }
  return new ChatFailure({ kind: "other", status, detail: errorText(detail, key) });
}

export async function* streamChat(
  req: { url: string; init: RequestInit },
  kind: ProviderKind,
  signal: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const key = keyOf(req.init);
  let res: Response;
  try {
    res = await fetch(req.url, { ...req.init, signal });
  } catch (e) {
    if (signal.aborted || (e as Error)?.name === "AbortError") return;
    throw new ChatFailure({ kind: "unreachable" });
  }
  if (!res.ok) throw await failure(res, key);
  if (!res.body) throw new ChatFailure({ kind: "unreachable" });
  const parse = parseSse(kind, key);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const events = parse(done ? dec.decode() + "\n" : dec.decode(value, { stream: true }));
      for (const ev of events) {
        yield ev;
        if (ev.type === "error" || ev.type === "done") return;
      }
      if (done) {
        // The stream ended without a terminal event: close it cleanly.
        yield { type: "done" };
        return;
      }
    }
  } catch (e) {
    if (signal.aborted || (e as Error)?.name === "AbortError") return;
    // The connection dropped mid-stream: the same failure as never reaching it.
    throw new ChatFailure({ kind: "unreachable" });
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* already closed */
    }
  }
}
