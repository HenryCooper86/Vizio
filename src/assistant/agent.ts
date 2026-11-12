// One request from the maker, answered in rounds (rulings R154): the model
// replies, and when it asks for tools they run against the draft and the
// results go back, until it answers in words or the round cap is reached.
// Provider-neutral outside `turn`: Claude and the OpenAI-compatible servers
// differ only in how a tool call and its result are written.
//
// What is replayed to the provider within a request is exactly what it sent:
// Claude's content blocks whole (a thinking block with its signature must
// come back unchanged), an OpenAI server's tool calls by id.

import { buildRequest, type ChatMessage, type ProviderSettings, type RequestTool } from "./providers";
import { ChatFailure, streamChat } from "./stream";
import type { ToolResult } from "./tools";

export const MAX_ROUNDS = 8;
/** A tool call's arguments are small; anything past this is a runaway stream. */
const MAX_ARGS_CHARS = 200_000;

export type ToolCall = { id: string; name: string; input: unknown; inputError?: string };
type Stop = "end" | "tool_use" | "max_tokens" | "refusal";
type Turn = { text: string; calls: ToolCall[]; stop: Stop; error?: string; replay: Record<string, unknown> };

function parseArgs(json: string): { input: unknown; inputError?: string } {
  if (!json.trim()) return { input: {} };
  if (json.length > MAX_ARGS_CHARS) return { input: null, inputError: "the arguments were too long" };
  try {
    const v = JSON.parse(json);
    return v && typeof v === "object" && !Array.isArray(v) ? { input: v } : { input: null, inputError: "the arguments were not a JSON object" };
  } catch {
    return { input: null, inputError: "the arguments were not valid JSON" };
  }
}

/** Streams one model reply and gathers its text and tool calls. */
async function turn(
  settings: ProviderSettings,
  key: string,
  system: string,
  messages: readonly (ChatMessage | Record<string, unknown>)[],
  tools: readonly RequestTool[] | undefined,
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<Turn> {
  const req = buildRequest(settings, key, system, messages, tools);
  let text = "";
  let stop: Stop = "end";
  let error: string | undefined;
  // Claude: the reply's content blocks in the order they arrived, text included.
  const blocks: Record<string, unknown>[] = [];
  const byIndex = new Map<number, { block: Record<string, unknown>; json: string }>();
  let openText: Record<string, unknown> | null = null;
  // OpenAI-compatible: tool calls by index.
  const calls: { id: string; name: string; args: string }[] = [];
  let last = -1;

  for await (const ev of streamChat(req, settings.kind, signal)) {
    if (signal.aborted) break;
    if (ev.type === "text") {
      text += ev.text;
      onText(ev.text);
      if (!openText) blocks.push((openText = { type: "text", text: "" }));
      openText.text = (openText.text as string) + ev.text;
    } else if (ev.type === "block") {
      openText = null;
      const block = { ...ev.block };
      byIndex.set(ev.index, { block, json: "" });
      blocks.push(block);
    } else if (ev.type === "block-delta") {
      const b = byIndex.get(ev.index);
      if (!b) continue;
      if (ev.kind === "json") b.json = b.json.length > MAX_ARGS_CHARS ? b.json : b.json + ev.text;
      else b.block[ev.kind] = `${typeof b.block[ev.kind] === "string" ? (b.block[ev.kind] as string) : ""}${ev.text}`;
    } else if (ev.type === "tool-delta") {
      // A server that sends no index continues the call it last named.
      const at = ev.index ?? (ev.id && last >= 0 && calls[last]!.id !== ev.id ? last + 1 : Math.max(last, 0));
      if (at < 0 || at > 63) continue;
      const c = (calls[at] ??= { id: "", name: "", args: "" });
      last = at;
      if (ev.id) c.id = ev.id;
      if (ev.name) c.name = ev.name;
      if (ev.args && c.args.length <= MAX_ARGS_CHARS) c.args += ev.args;
    } else if (ev.type === "cut-off") stop = "max_tokens";
    else if (ev.type === "stop") stop = ev.reason;
    else if (ev.type === "error") error = ev.message;
  }

  if (settings.kind === "anthropic") {
    const out: ToolCall[] = [];
    for (const { block, json } of byIndex.values()) {
      if (block.type !== "tool_use") continue;
      const parsed = parseArgs(json);
      block.input = parsed.input ?? {}; // what is replayed must be an object
      out.push({ id: String(block.id ?? ""), name: String(block.name ?? ""), ...parsed });
    }
    // Calls made as the reply was cut off or declined are not run.
    const run = stop === "tool_use" || (stop === "end" && out.length > 0);
    return { text, calls: run ? out : [], stop: run ? "tool_use" : stop, error, replay: { role: "assistant", content: blocks } };
  }
  const made = calls.filter((c) => c && c.name).map((c, i) => ({ id: c.id || `call_${i}`, name: c.name, args: c.args }));
  const run = made.length > 0 && stop !== "max_tokens" && stop !== "refusal";
  return {
    text,
    calls: run ? made.map((c) => ({ id: c.id, name: c.name, ...parseArgs(c.args) })) : [],
    stop: run ? "tool_use" : stop,
    error,
    replay: {
      role: "assistant",
      content: text || null,
      ...(run ? { tool_calls: made.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args || "{}" } })) } : {}),
    },
  };
}

/** The messages that hand tool results back, as the provider wants them. */
function resultMessages(kind: ProviderSettings["kind"], results: { call: ToolCall; result: ToolResult }[]): Record<string, unknown>[] {
  if (kind === "anthropic")
    return [
      {
        role: "user",
        // Every result in one message, in the order the calls were made.
        content: results.map(({ call, result }) => ({
          type: "tool_result",
          tool_use_id: call.id,
          content: result.text,
          ...(result.isError ? { is_error: true } : {}),
        })),
      },
    ];
  return results.map(({ call, result }) => ({ role: "tool", tool_call_id: call.id, content: result.text }));
}

/** A server that answered "bad request" to a request with tools most likely has no tool support. */
const looksToolless = (e: unknown) => e instanceof ChatFailure && e.chat.kind === "other" && [400, 404, 422, 501].includes(e.chat.status ?? 0);

export type RunResult = {
  text: string;
  stop: Stop | "rounds";
  /** A stream error the provider reported mid-reply. */
  error?: string;
  /** The server refused the request with tools and answered without them. */
  toolless?: boolean;
  rounds: number;
};

export async function runRequest(o: {
  settings: ProviderSettings;
  key: string;
  system: string;
  history: readonly ChatMessage[];
  tools?: readonly RequestTool[];
  run(name: string, input: unknown): ToolResult;
  signal: AbortSignal;
  /** The whole reply so far, each time it grows. */
  onText(text: string): void;
  /** A tool is about to run. */
  onTool?(call: ToolCall): void;
}): Promise<RunResult> {
  const messages: (ChatMessage | Record<string, unknown>)[] = [...o.history];
  let tools = o.tools?.length ? o.tools : undefined;
  let toolless = false;
  let text = "";
  for (let round = 1; ; round++) {
    const before = text;
    let t: Turn;
    const grow = (piece: string) => {
      text += piece;
      o.onText(text);
    };
    try {
      // Words after a tool round start their own paragraph.
      if (before && !before.endsWith("\n")) text += "\n\n";
      t = await turn(o.settings, o.key, o.system, messages, tools, o.signal, grow);
    } catch (e) {
      if (!(round === 1 && tools && looksToolless(e)) || o.signal.aborted) throw e;
      tools = undefined;
      toolless = true;
      text = before;
      t = await turn(o.settings, o.key, o.system, messages, undefined, o.signal, grow);
    }
    if (!t.text) text = before; // a round of tool calls only adds no paragraph break
    if (o.signal.aborted) return { text, stop: "end", toolless, rounds: round };
    if (t.error) return { text, stop: t.stop, error: t.error, toolless, rounds: round };
    if (t.stop !== "tool_use" || !t.calls.length) return { text, stop: t.stop, toolless, rounds: round };
    if (round >= MAX_ROUNDS) return { text, stop: "rounds", toolless, rounds: round };
    const results = t.calls.map((call) => {
      if (call.inputError) return { call, result: { text: `Not run: ${call.inputError}. Send the call again with valid JSON arguments.`, isError: true } };
      o.onTool?.(call);
      return { call, result: o.run(call.name, call.input) };
    });
    messages.push(t.replay, ...resultMessages(o.settings.kind, results));
  }
}
