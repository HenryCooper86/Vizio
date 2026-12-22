import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_ROUNDS, firstJsonObject, runRequest, runSingleShot } from "./agent";
import type { ProviderSettings } from "./providers";

const ant = (o: object) => `event: x\ndata: ${JSON.stringify(o)}\n\n`;
const oai = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
const sse = (...parts: string[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(parts.join("")));
        c.close();
      },
    }),
    { status: 200 },
  );

const claude: ProviderSettings = { preset: "claude", kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5", effort: "medium" };
const groq: ProviderSettings = { preset: "groq", kind: "openai", baseUrl: "https://api.groq.com/openai/v1", model: "m", effort: "medium" };
const system = { stable: "STABLE", dynamic: "DYN" };
const history = [{ role: "user" as const, content: "build it" }];

/** A Claude reply that is text only. */
const claudeText = (t: string, u = { in: 10, out: 5 }) =>
  sse(
    ant({ type: "message_start", message: { usage: { input_tokens: u.in, output_tokens: 1 } } }),
    ant({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
    ant({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } }),
    ant({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: u.out } }),
    ant({ type: "message_stop" }),
  );
/** A Claude reply with a thinking block and a tool call. */
const claudeCall = (id: string, name: string, json: string) =>
  sse(
    ant({ type: "message_start", message: { usage: { input_tokens: 100, cache_read_input_tokens: 50, output_tokens: 1 } } }),
    ant({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } }),
    ant({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "hm" } }),
    ant({ type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "SIG" } }),
    ant({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id, name, input: {} } }),
    ant({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: json } }),
    ant({ type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 20 } }),
    ant({ type: "message_stop" }),
  );
const oaiText = (t: string) =>
  sse(oai({ choices: [{ delta: { content: t } }] }), oai({ choices: [], usage: { prompt_tokens: 30, completion_tokens: 4, prompt_tokens_details: { cached_tokens: 10 } } }), "data: [DONE]\n\n");

function setup(...replies: (() => Response)[]) {
  const f = vi.fn();
  replies.forEach((r) => f.mockImplementationOnce(async () => r()));
  vi.stubGlobal("fetch", f);
  return { f, body: (n: number) => JSON.parse(f.mock.calls[n]![1].body as string) };
}
const base = (over: object = {}) => ({
  settings: claude, key: "k", system, history, run: () => ({ text: "ok", isError: false }), signal: new AbortController().signal, onText: () => {}, ...over,
});
afterEach(() => vi.unstubAllGlobals());

describe("runRequest", () => {
  it("answers in words and sums usage", async () => {
    setup(() => claudeText("Hello", { in: 10, out: 5 }));
    const texts: string[] = [];
    const r = await runRequest(base({ onText: (t: string) => texts.push(t) }));
    expect(r).toMatchObject({ text: "Hello", stop: "end", rounds: 1, usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 } });
    expect(texts.at(-1)).toBe("Hello");
  });
  it("replays thinking and tool_use blocks unchanged, runs tools (async ok), and sums usage over rounds", async () => {
    const m = setup(() => claudeCall("t1", "get_design", '{"a":1}'), () => claudeText("Done", { in: 7, out: 3 }));
    const run = vi.fn(async () => ({ text: "result", isError: false }));
    const tools: string[] = [];
    const r = await runRequest(base({ run, onTool: (c: { name: string }) => tools.push(c.name), tools: [{ name: "get_design", description: "d", input_schema: {} }] }));
    expect(run).toHaveBeenCalledWith("get_design", { a: 1 });
    expect(tools).toEqual(["get_design"]);
    const second = m.body(1).messages;
    expect(second[1]).toEqual({
      role: "assistant",
      content: [
        { type: "thinking", thinking: "hm", signature: "SIG" },
        { type: "tool_use", id: "t1", name: "get_design", input: { a: 1 } },
      ],
    });
    expect(second[2]).toEqual({ role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "result" }] });
    expect(r.usage).toEqual({ input: 107, output: 23, cacheRead: 50, cacheWrite: 0 });
    expect(r).toMatchObject({ text: "Done", rounds: 2 });
  });
  it("answers an unparseable argument as an error without running the tool", async () => {
    const m = setup(() => claudeCall("t1", "x", "{bad"), () => claudeText("ok"));
    const run = vi.fn();
    await runRequest(base({ run, tools: [{ name: "x", description: "d", input_schema: {} }] }));
    expect(run).not.toHaveBeenCalled();
    expect(m.body(1).messages[2].content[0]).toMatchObject({ is_error: true });
  });
  it("stops at the round cap", async () => {
    const f = vi.fn().mockImplementation(async () => claudeCall("t", "x", "{}"));
    vi.stubGlobal("fetch", f);
    const r = await runRequest(base({ tools: [{ name: "x", description: "d", input_schema: {} }] }));
    expect(MAX_ROUNDS).toBe(12);
    expect(f).toHaveBeenCalledTimes(12);
    expect(r).toMatchObject({ stop: "rounds", rounds: 12 });
  });
  it("adds the attachment to the last user message of the request only (Claude)", async () => {
    const m = setup(() => claudeText("a"));
    await runRequest(base({ attachment: "DOC TEXT" }));
    expect(m.body(0).messages).toEqual([{ role: "user", content: [{ type: "text", text: "build it" }, { type: "text", text: "DOC TEXT" }] }]);
    expect(history[0]!.content).toBe("build it");
  });
  it("adds the attachment as text after the message (OpenAI) and reports cached tokens", async () => {
    const m = setup(() => oaiText("hi"));
    const r = await runRequest(base({ settings: groq, attachment: "DOC" }));
    expect(m.body(0).messages[1]).toEqual({ role: "user", content: "build it\n\nDOC" });
    expect(m.body(0).messages[0]).toEqual({ role: "system", content: "STABLE\n\nDYN" });
    expect(r.usage).toEqual({ input: 20, output: 4, cacheRead: 10, cacheWrite: 0 });
  });
  it("falls back to no tools when the server refuses them", async () => {
    const m = setup(() => new Response("{}", { status: 400 }), () => oaiText("plain"));
    const r = await runRequest(base({ settings: groq, tools: [{ name: "x", description: "d", input_schema: {} }] }));
    expect(r).toMatchObject({ text: "plain", toolless: true });
    expect(m.body(1)).not.toHaveProperty("tools");
  });
  it("does not run calls made as the reply was cut off", async () => {
    setup(() =>
      sse(
        ant({ type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t", name: "x", input: {} } }),
        ant({ type: "message_delta", delta: { stop_reason: "max_tokens" } }),
        ant({ type: "message_stop" }),
      ),
    );
    const run = vi.fn();
    const r = await runRequest(base({ run, tools: [{ name: "x", description: "d", input_schema: {} }] }));
    expect(run).not.toHaveBeenCalled();
    expect(r.stop).toBe("max_tokens");
  });
});

describe("firstJsonObject", () => {
  it("finds an object among prose and fences, with braces in strings", () => {
    expect(firstJsonObject('Sure:\n```json\n{"summary":"a } b","ops":[{"op":"x"}]}\n```')).toEqual({ summary: "a } b", ops: [{ op: "x" }] });
    expect(firstJsonObject("no json")).toBeNull();
    expect(firstJsonObject("{broken {\"ops\":[]}")).toEqual({ ops: [] });
  });
});

describe("runSingleShot", () => {
  it("parses the reply and applies the ops", async () => {
    setup(() => claudeText('```json\n{"summary":"Added an LED","ops":[{"op":"add_part"}]}\n```'));
    const run = vi.fn(() => ({ text: "applied", isError: false }));
    const texts: string[] = [];
    const r = await runSingleShot(base({ run, onText: (t: string) => texts.push(t) }));
    expect(run).toHaveBeenCalledWith("apply_edits", { ops: [{ op: "add_part" }] });
    expect(r).toMatchObject({ text: "Added an LED", stop: "end", rounds: 1, toolless: false });
    expect(texts).toEqual(["Added an LED"]);
  });
  it("makes one repair request when the reply is not JSON", async () => {
    const m = setup(() => claudeText("I cannot say"), () => claudeText('{"summary":"fixed","ops":[]}'));
    const run = vi.fn();
    const r = await runSingleShot(base({ run }));
    expect(m.body(1).messages.at(-1)).toEqual({
      role: "user", content: 'Your reply was not valid JSON. Reply with only the JSON object: {"summary": "...", "ops": [...]}.',
    });
    expect(m.body(1)).not.toHaveProperty("tools");
    expect(run).not.toHaveBeenCalled(); // empty ops
    expect(r).toMatchObject({ text: "fixed", rounds: 2 });
    expect(r.usage.input).toBe(20);
  });
  it("gives up with an error after the repair fails", async () => {
    setup(() => claudeText("nope"), () => claudeText("still nope"));
    const r = await runSingleShot(base());
    expect(r).toMatchObject({ text: "", error: "not-json", rounds: 2 });
  });
  it("returns the rejection as data and keeps English out of the text", async () => {
    setup(() => claudeText('{"summary":"Tried","ops":[{"op":"x"}]}'));
    const r = await runSingleShot(base({ run: () => ({ text: "unknown part", isError: true }) }));
    expect(r.text).toBe("Tried");
    expect(r.rejected).toBe("unknown part");
  });
  const stopped = (reason: string) =>
    sse(
      ant({ type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } }),
      ant({ type: "message_delta", delta: { stop_reason: reason }, usage: { output_tokens: 1 } }),
      ant({ type: "message_stop" }),
    );
  it.each([["refusal", "refusal"], ["max_tokens", "max_tokens"]])("passes a %s stop on, with no not-json error", async (reason, stop) => {
    const m = setup(() => stopped(reason));
    const r = await runSingleShot(base());
    expect(r.stop).toBe(stop);
    expect(r.error).toBeUndefined();
    expect(m.f).toHaveBeenCalledTimes(1);
  });
});

describe("what a provider needs back, and what is lost when it stops", () => {
  const tools = [{ name: "get_design", description: "d", input_schema: {} }];
  const oaiCall = () =>
    sse(
      oai({ choices: [{ delta: { reasoning_content: "let me " } }] }),
      oai({ choices: [{ delta: { reasoning_content: "look" } }] }),
      oai({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "get_design", arguments: "{}" }, extra_content: { google: { thought_signature: "S" } } }] }, finish_reason: "tool_calls" }] }),
      "data: [DONE]\n\n",
    );
  it("returns an OpenAI-compatible model's reasoning and a call's signature with the results", async () => {
    const m = setup(oaiCall, () => oaiText("Done"));
    await runRequest(base({ settings: groq, tools }));
    expect(m.body(1).messages.find((x: { role: string }) => x.role === "assistant")).toMatchObject({
      reasoning_content: "let me look",
      tool_calls: [{ id: "c1", extra_content: { google: { thought_signature: "S" } } }],
    });
  });
  it("does not run or send back what a declined Claude model left before the handover", async () => {
    const m = setup(
      () =>
        sse(
          ant({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "x" } }),
          ant({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "old", name: "get_design", input: {} } }),
          ant({ type: "content_block_start", index: 2, content_block: { type: "fallback" } }),
          ant({ type: "content_block_start", index: 3, content_block: { type: "tool_use", id: "new", name: "get_design", input: {} } }),
          ant({ type: "message_delta", delta: { stop_reason: "tool_use" } }),
          ant({ type: "message_stop" }),
        ),
      () => claudeText("Done"),
    );
    const run = vi.fn(() => ({ text: "ok", isError: false }));
    await runRequest(base({ run, tools }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(m.body(1).messages[1].content.map((b: { type: string; id?: string }) => b.id ?? b.type)).toEqual(["fallback", "new"]);
  });
  it("does not run the calls of a stream that broke off", async () => {
    setup(() => sse(oai({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "get_design", arguments: "{}" } }] } }] })));
    const run = vi.fn();
    expect(await runRequest(base({ settings: groq, tools, run }))).toMatchObject({ stop: "max_tokens" });
    expect(run).not.toHaveBeenCalled();
  });
  it("asks a busy provider again once there is work to lose", async () => {
    const wait = () => new Response("{}", { status: 429, headers: { "retry-after": "0" } });
    const m = setup(() => claudeCall("t1", "get_design", "{}"), wait, () => claudeText("Done"));
    expect(await runRequest(base({ tools }))).toMatchObject({ text: "Done", stop: "end" });
    expect(m.f).toHaveBeenCalledTimes(3);
  });
  it("a failure past the first round says what was already used", async () => {
    setup(() => claudeCall("t1", "get_design", "{}"), () => new Response('{"error":{"message":"monthly limit"}}', { status: 429, headers: { "retry-after": "3600" } }));
    await expect(runRequest(base({ tools }))).rejects.toMatchObject({ chat: { kind: "rate", detail: "monthly limit" }, usage: { input: 100, output: 20 } });
  });
});
