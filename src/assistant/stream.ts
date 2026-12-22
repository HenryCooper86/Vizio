// SSE parsing and the streaming call. Errors leave as ChatFailure; the key is
// scrubbed from anything the provider echoes back.

import type { ProviderKind } from "./providers";
import type { Usage } from "./usage";

export type StreamEvent =
  | { type: "text"; text: string }
  // The reply is not whole: a token limit, or a stream that closed before the provider said it was finished.
  | { type: "cut-off" }
  // Claude: a content block that isn't plain text began (a tool call, thinking). `block` is the block as sent.
  | { type: "block"; index: number; block: Record<string, unknown> }
  // Claude: more of that block: a tool call's input JSON, thinking text, or a thinking signature.
  | { type: "block-delta"; index: number; kind: "json" | "thinking" | "signature"; text: string }
  // OpenAI-compatible: a piece of tool call number `index` (its id and name come once, its arguments in pieces).
  | { type: "tool-delta"; index: number | null; id?: string; name?: string; args?: string; extra?: Record<string, unknown> }
  // OpenAI-compatible: the model's reasoning. Never shown; some servers want it back with the tool results.
  | { type: "reasoning"; text: string }
  // The model stopped to have its tool calls run, or declined to answer.
  | { type: "stop"; reason: "tool_use" | "refusal" }
  // Token counts, as much as the provider has said so far. Output is the running total for the message (replace, don't add).
  | { type: "usage"; usage: Partial<Usage> }
  | { type: "error"; message: string }
  | { type: "done" };

export type ChatError = {
  kind: "unreachable" | "key" | "rate" | "other"; status?: number; detail?: string;
  /** Seconds the provider asked to wait, where the browser may read it. */
  retryAfter?: number;
};

export class ChatFailure extends Error {
  readonly chat: ChatError;
  /** What the rounds before the failure used: they were billed. */
  usage?: Usage;
  constructor(chat: ChatError) {
    super(chat.kind);
    this.name = "ChatFailure";
    this.chat = chat;
  }
}

/** The key comes out first, then the cut: a key straddling the cut can't leak in part. */
export function errorText(raw: unknown, key: string): string {
  const text = String(raw ?? "");
  return (key ? text.split(key).join("[key]") : text).slice(0, 200);
}

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

function lineEvents(kind: ProviderKind, data: string, key: string, onFinish: () => void): StreamEvent[] {
  if (kind === "openai" && data === "[DONE]") return [{ type: "done" }];
  let j: any;
  try {
    j = JSON.parse(data);
  } catch {
    return [];
  }
  const out: StreamEvent[] = [];
  if (kind === "anthropic" ? j?.type === "message_delta" && j.delta?.stop_reason : j?.choices?.[0]?.finish_reason) onFinish();
  if (kind === "anthropic") {
    if (j?.type === "message_start" && j.message?.usage && typeof j.message.usage === "object") {
      const u = j.message.usage;
      const usage: Partial<Usage> = {};
      if (count(u.input_tokens) !== undefined) usage.input = u.input_tokens;
      if (count(u.cache_read_input_tokens) !== undefined) usage.cacheRead = u.cache_read_input_tokens;
      if (count(u.cache_creation_input_tokens) !== undefined) usage.cacheWrite = u.cache_creation_input_tokens;
      if (count(u.output_tokens) !== undefined) usage.output = u.output_tokens;
      if (Object.keys(usage).length) out.push({ type: "usage", usage });
    } else if (j?.type === "content_block_delta" && j.delta?.type === "text_delta" && typeof j.delta.text === "string") {
      if (j.delta.text) out.push({ type: "text", text: j.delta.text });
    } else if (j?.type === "content_block_start" && j.content_block && typeof j.content_block === "object" && j.content_block.type !== "text") {
      out.push({ type: "block", index: Number(j.index) || 0, block: j.content_block });
    } else if (j?.type === "content_block_delta" && typeof j.delta?.partial_json === "string" && j.delta.type === "input_json_delta") {
      out.push({ type: "block-delta", index: Number(j.index) || 0, kind: "json", text: j.delta.partial_json });
    } else if (j?.type === "content_block_delta" && j.delta?.type === "thinking_delta" && typeof j.delta.thinking === "string") {
      out.push({ type: "block-delta", index: Number(j.index) || 0, kind: "thinking", text: j.delta.thinking });
    } else if (j?.type === "content_block_delta" && j.delta?.type === "signature_delta" && typeof j.delta.signature === "string") {
      out.push({ type: "block-delta", index: Number(j.index) || 0, kind: "signature", text: j.delta.signature });
    } else if (j?.type === "message_delta" && ["max_tokens", "model_context_window_exceeded"].includes(j.delta?.stop_reason)) out.push({ type: "cut-off" });
    else if (j?.type === "message_delta" && (j.delta?.stop_reason === "tool_use" || j.delta?.stop_reason === "refusal"))
      out.push({ type: "stop", reason: j.delta.stop_reason });
    else if (j?.type === "message_stop") out.push({ type: "done" });
    else if (j?.type === "error") out.push({ type: "error", message: errorText(j.error?.message, key) });
    if (j?.type === "message_delta" && count(j.usage?.output_tokens) !== undefined) out.unshift({ type: "usage", usage: { output: j.usage.output_tokens } });
    return out;
  }
  if (j?.error) return [{ type: "error", message: errorText(typeof j.error === "string" ? j.error : j.error?.message, key) }];
  const c = j?.choices?.[0];
  if (typeof c?.delta?.content === "string" && c.delta.content) out.push({ type: "text", text: c.delta.content });
  if (typeof c?.delta?.reasoning_content === "string" && c.delta.reasoning_content) out.push({ type: "reasoning", text: c.delta.reasoning_content });
  if (Array.isArray(c?.delta?.tool_calls)) {
    for (const t of c.delta.tool_calls) {
      if (!t || typeof t !== "object") continue;
      const raw = t.function?.arguments;
      // Some servers send the arguments whole, as an object.
      const args = typeof raw === "string" ? raw : raw && typeof raw === "object" ? JSON.stringify(raw) : undefined;
      out.push({
        type: "tool-delta",
        index: typeof t.index === "number" ? t.index : null,
        ...(typeof t.id === "string" && t.id ? { id: t.id } : {}),
        ...(typeof t.function?.name === "string" && t.function.name ? { name: t.function.name } : {}),
        ...(args !== undefined ? { args } : {}),
        // Gemini signs its calls here, and wants the signature back.
        ...(t.extra_content && typeof t.extra_content === "object" ? { extra: t.extra_content } : {}),
      });
    }
  }
  if (c?.finish_reason === "length") out.push({ type: "cut-off" });
  else if (c?.finish_reason === "tool_calls") out.push({ type: "stop", reason: "tool_use" });
  else if (c?.finish_reason === "content_filter") out.push({ type: "stop", reason: "refusal" });
  // The usage chunk comes last, often with no choices. prompt_tokens includes the cached part.
  const u = j?.usage;
  if (u && typeof u === "object" && (count(u.prompt_tokens) !== undefined || count(u.completion_tokens) !== undefined)) {
    const prompt = count(u.prompt_tokens) ?? 0;
    const cached = Math.min(count(u.prompt_tokens_details?.cached_tokens) ?? 0, prompt);
    out.push({ type: "usage", usage: { input: prompt - cached, cacheRead: cached, output: count(u.completion_tokens) ?? 0 } });
  }
  return out;
}

/** Stateful: feed chunks as they arrive; lines may split anywhere. `onFinish` is called when the provider says why it stopped. */
export function parseSse(kind: ProviderKind, key = "", onFinish: () => void = () => {}): (chunk: string) => StreamEvent[] {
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
      out.push(...lineEvents(kind, text, key, onFinish));
    }
    return out;
  };
}

function keyOf(init: RequestInit): string {
  const h = (init.headers ?? {}) as Record<string, string>;
  const v = h["x-api-key"] ?? h["authorization"] ?? "";
  return v.replace(/^Bearer /, "");
}

export async function failure(res: Response, key: string): Promise<ChatFailure> {
  const status = res.status;
  const kind = status === 401 || status === 403 ? "key" : status === 429 ? "rate" : "other";
  let detail = "";
  try {
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      detail = String(j?.error?.message ?? j?.message ?? (typeof j?.error === "string" ? j.error : text));
      // After "didn't accept the key" only the provider's own sentence helps, not a raw body.
      if (kind !== "other" && detail === text) detail = "";
    } catch {
      detail = kind === "other" ? text : "";
    }
  } catch {
    /* no body */
  }
  // The provider's own words go with every kind: a 401 may be an account that blocks browser calls, a 429 a spent budget.
  const wait = Number(res.headers.get("retry-after") ?? NaN);
  return new ChatFailure({
    kind,
    status,
    detail: errorText(detail, key),
    ...(wait >= 0 ? { retryAfter: wait } : {}),
  });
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
  let finished = false;
  const parse = parseSse(kind, key, () => (finished = true));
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
        // The stream closed with no terminal event. Some servers leave it out after a whole reply; without
        // even a reason for stopping, the reply was cut.
        if (!finished) yield { type: "cut-off" };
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
