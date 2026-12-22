import { afterEach, describe, expect, it, vi } from "vitest";
import { buildRequest, type ProviderSettings } from "./providers";
import { ChatFailure, parseSse, streamChat, type StreamEvent } from "./stream";

const KEY = "sk-test-SECRET-123";
const SYS = { stable: "S", dynamic: "" };
const ant = (o: object) => `event: x\ndata: ${JSON.stringify(o)}\n\n`;
const td = (t: string) => ant({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } });
const oai = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
const oc = (t: string) => oai({ choices: [{ delta: { content: t } }] });

function feed(kind: "anthropic" | "openai", chunks: string[], key?: string): StreamEvent[] {
  const p = parseSse(kind, key);
  return chunks.flatMap(p);
}

describe("parseSse", () => {
  it("joins an event's data when it spans several data: lines", () => {
    const p = parseSse("openai");
    const events = [
      ...p('data: {"choices":[{"delta":\r'),
      ...p('\ndata: {"content":"hi"}}]}\r\n\r\ndata: [DONE]\n\n'),
    ];
    expect(events).toEqual([{ type: "text", text: "hi" }, { type: "done" }]);
  });

  it("parses Anthropic text, stop and done", () => {
    const ev = feed("anthropic", [
      ant({ type: "message_start", message: {} }), td("Hel"), td("lo"),
      ant({ type: "message_delta", delta: { stop_reason: "end_turn" } }), ant({ type: "message_stop" }),
    ]);
    expect(ev).toEqual([{ type: "text", text: "Hel" }, { type: "text", text: "lo" }, { type: "done" }]);
  });
  it("gives cut-off for max_tokens and length", () => {
    expect(feed("anthropic", [ant({ type: "message_delta", delta: { stop_reason: "max_tokens" } })])).toEqual([{ type: "cut-off" }]);
    expect(feed("openai", [oai({ choices: [{ delta: {}, finish_reason: "length" }] })])).toEqual([{ type: "cut-off" }]);
  });
  it("reads an Anthropic error event", () => {
    expect(feed("anthropic", [ant({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } })])).toEqual([
      { type: "error", message: "Overloaded" },
    ]);
  });
  it("parses OpenAI content, keeps reasoning_content apart, ends at [DONE]", () => {
    const ev = feed("openai", [
      oai({ choices: [{ delta: { reasoning_content: "think" } }] }), oc("Hi"), "data: [DONE]\n\n",
    ]);
    expect(ev).toEqual([{ type: "reasoning", text: "think" }, { type: "text", text: "Hi" }, { type: "done" }]);
  });
  it("handles frames split anywhere, including mid-JSON and CRLF", () => {
    const whole = (td("Hello") + td(" wörld") + ant({ type: "message_stop" })).replace(/\n/g, "\r\n");
    for (let n = 1; n <= 7; n++) {
      const chunks: string[] = [];
      for (let i = 0; i < whole.length; i += n) chunks.push(whole.slice(i, i + n));
      expect(feed("anthropic", chunks)).toEqual([
        { type: "text", text: "Hello" }, { type: "text", text: " wörld" }, { type: "done" },
      ]);
    }
  });
  it("parses several events in one chunk", () => {
    expect(feed("anthropic", [td("a") + td("b") + ant({ type: "message_stop" })])).toEqual([
      { type: "text", text: "a" }, { type: "text", text: "b" }, { type: "done" },
    ]);
  });
  it("ignores comments, blank lines and bad JSON", () => {
    expect(feed("openai", [": ping\n\ndata: {bad\n\n", oc("x")])).toEqual([{ type: "text", text: "x" }]);
  });
});

const s: ProviderSettings = { preset: "claude", kind: "anthropic", baseUrl: "", model: "m", effort: "medium" };
const req = buildRequest(s, KEY, SYS, []);

function body(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const x of chunks) c.enqueue(enc.encode(x));
      c.close();
    },
  });
}
async function collect(it: AsyncGenerator<StreamEvent>) {
  const out: StreamEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}
afterEach(() => vi.unstubAllGlobals());

describe("usage events", () => {
  it("reads Claude's message_start and replaces output from message_delta", () => {
    const ev = feed("anthropic", [
      ant({ type: "message_start", message: { usage: { input_tokens: 10, cache_read_input_tokens: 200, cache_creation_input_tokens: 30, output_tokens: 1 } } }),
      ant({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 57 } }),
    ]);
    expect(ev).toEqual([
      { type: "usage", usage: { input: 10, cacheRead: 200, cacheWrite: 30, output: 1 } },
      { type: "usage", usage: { output: 57 } },
    ]);
  });
  it("reads an OpenAI usage chunk split anywhere, with cached tokens taken out of the input", () => {
    const whole = oai({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 7, prompt_tokens_details: { cached_tokens: 40 } } });
    for (let n = 1; n <= 9; n++) {
      const chunks: string[] = [];
      for (let i = 0; i < whole.length; i += n) chunks.push(whole.slice(i, i + n));
      expect(feed("openai", chunks)).toEqual([{ type: "usage", usage: { input: 60, cacheRead: 40, output: 7 } }]);
    }
  });
  it("ignores a missing or non-numeric usage", () => {
    expect(feed("openai", [oai({ choices: [], usage: { prompt_tokens: "x" } })])).toEqual([]);
    expect(feed("anthropic", [ant({ type: "message_start", message: { usage: {} } })])).toEqual([]);
  });
});

describe("streamChat", () => {
  it("streams events from a mocked response and passes the signal", async () => {
    const f = vi.fn().mockResolvedValue(new Response(body([td("A"), td("B"), ant({ type: "message_stop" })])));
    vi.stubGlobal("fetch", f);
    const ac = new AbortController();
    expect(await collect(streamChat(req, "anthropic", ac.signal))).toEqual([
      { type: "text", text: "A" }, { type: "text", text: "B" }, { type: "done" },
    ]);
    expect(f.mock.calls[0][0]).toBe(req.url);
    expect(f.mock.calls[0][1].signal).toBe(ac.signal);
  });
  it("flushes a final line with no newline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body([`data: ${JSON.stringify({ choices: [{ delta: { content: "z" }, finish_reason: "stop" }] })}`]))));
    const r = buildRequest({ ...s, kind: "openai", baseUrl: "https://x.test" }, KEY, SYS, []);
    expect(await collect(streamChat(r, "openai", new AbortController().signal))).toEqual([{ type: "text", text: "z" }, { type: "done" }]);
  });
  it("maps a TypeError to unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const e = await collect(streamChat(req, "anthropic", new AbortController().signal)).catch((x) => x);
    expect(e).toBeInstanceOf(ChatFailure);
    expect(e.chat).toEqual({ kind: "unreachable" });
  });
  it.each([[401, "key"], [403, "key"], [429, "rate"]])("maps %i to %s", async (status, kind) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status })));
    const e = await collect(streamChat(req, "anthropic", new AbortController().signal)).catch((x) => x);
    expect(e.chat.kind).toBe(kind);
    expect(e.chat.status).toBe(status);
  });
  it("maps other statuses with the message cut to 200 chars and no key", async () => {
    const msg = `bad ${KEY} ` + "x".repeat(400);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: msg } }), { status: 500 })));
    const e = await collect(streamChat(req, "anthropic", new AbortController().signal)).catch((x) => x);
    expect(e.chat.kind).toBe("other");
    expect(e.chat.status).toBe(500);
    expect(e.chat.detail.length).toBe(200);
    expect(JSON.stringify(e.chat)).not.toContain(KEY);
    expect(e.message).not.toContain(KEY);
  });
  it("stops quietly on abort", async () => {
    const ac = new AbortController();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => {
      ac.abort();
      throw new DOMException("aborted", "AbortError");
    }));
    expect(await collect(streamChat(req, "anthropic", ac.signal))).toEqual([]);
  });
  it("stops quietly when aborted mid-stream", async () => {
    const ac = new AbortController();
    const rs = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(td("A")));
      },
      pull() {
        ac.abort();
        throw new DOMException("aborted", "AbortError");
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(rs)));
    expect(await collect(streamChat(req, "anthropic", ac.signal))).toEqual([{ type: "text", text: "A" }]);
  });
  it("yields a mid-stream error event and stops", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body([td("A"), ant({ type: "error", error: { type: "e", message: "boom" } }), td("late")]))));
    expect(await collect(streamChat(req, "anthropic", new AbortController().signal))).toEqual([
      { type: "text", text: "A" }, { type: "error", message: "boom" },
    ]);
  });
  it("scrubs the key from a mid-stream error event", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body([ant({ type: "error", error: { type: "e", message: `invalid ${KEY} here` } })]))));
    const ev = await collect(streamChat(req, "anthropic", new AbortController().signal));
    expect(ev).toEqual([{ type: "error", message: "invalid [key] here" }]);
    expect(JSON.stringify(ev)).not.toContain(KEY);
  });
  it("a stream that ends with no reason for stopping is cut off; one that gave its reason is whole", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body([td("A")]))));
    expect(await collect(streamChat(req, "anthropic", new AbortController().signal))).toEqual([
      { type: "text", text: "A" }, { type: "cut-off" }, { type: "done" },
    ]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body([td("A"), ant({ type: "message_delta", delta: { stop_reason: "end_turn" } })]))));
    expect(await collect(streamChat(req, "anthropic", new AbortController().signal))).toEqual([{ type: "text", text: "A" }, { type: "done" }]);
  });
  it("throws unreachable when the connection drops after text", async () => {
    const rs = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(td("A")));
      },
      pull() {
        throw new TypeError("network error");
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(rs)));
    const got: StreamEvent[] = [];
    const e = await (async () => {
      for await (const ev of streamChat(req, "anthropic", new AbortController().signal)) got.push(ev);
    })().catch((x) => x);
    expect(got).toEqual([{ type: "text", text: "A" }]);
    expect(e).toBeInstanceOf(ChatFailure);
    expect(e.chat).toEqual({ kind: "unreachable" });
  });
  it("scrubs a key that straddles the 200-character cut, in both formats", async () => {
    const msg = "x".repeat(190) + KEY + " tail";
    const a = parseSse("anthropic", KEY)(ant({ type: "error", error: { message: msg } }));
    const o = parseSse("openai", KEY)(oai({ error: { message: msg } }));
    for (const out of [a, o]) {
      const m = (out[0] as { message: string }).message;
      expect(m).toBe(("x".repeat(190) + "[key] tail").slice(0, 200));
      expect(m).not.toContain(KEY.slice(0, 5));
    }
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body([ant({ type: "error", error: { message: msg } })]))));
    const streamed = await collect(streamChat(req, "anthropic", new AbortController().signal));
    expect(JSON.stringify(streamed)).not.toContain(KEY.slice(0, 5));
  });
  it("keeps the text of an OpenAI-style error given as a string", () => {
    expect(feed("openai", [oai({ error: "model not found" })])).toEqual([{ type: "error", message: "model not found" }]);
  });
  it("decodes a multi-byte character split across byte chunks", async () => {
    const bytes = new TextEncoder().encode(td("你好😀") + ant({ type: "message_stop" }));
    const rs = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.slice(i, i + 3));
        c.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(rs)));
    expect(await collect(streamChat(req, "anthropic", new AbortController().signal))).toEqual([
      { type: "text", text: "你好😀" }, { type: "done" },
    ]);
  });
});
