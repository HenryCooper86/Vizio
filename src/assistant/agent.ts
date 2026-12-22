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
import { addUsage, emptyUsage, type Usage } from "./usage";

export const MAX_ROUNDS = 12;
/** A tool call's arguments are small; anything past this is a runaway stream. */
const MAX_ARGS_CHARS = 200_000;

export type ToolCall = { id: string; name: string; input: unknown; inputError?: string };
type Stop = "end" | "tool_use" | "max_tokens" | "refusal";
type Turn = { usage: Partial<Usage>; text: string; calls: ToolCall[]; stop: Stop; error?: string; replay: Record<string, unknown> };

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
  system: { stable: string; dynamic: string },
  messages: readonly (ChatMessage | Record<string, unknown>)[],
  tools: readonly RequestTool[] | undefined,
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<Turn> {
  const req = buildRequest(settings, key, system, messages, tools);
  let text = "";
  let stop: Stop = "end";
  let error: string | undefined;
  // What the provider has said about tokens for this reply; later figures replace earlier ones.
  let usage: Partial<Usage> = {};
  // Claude: the reply's content blocks in the order they arrived, text included.
  const blocks: Record<string, unknown>[] = [];
  const byIndex = new Map<number, { block: Record<string, unknown>; json: string }>();
  let openText: Record<string, unknown> | null = null;
  // OpenAI-compatible: tool calls by index.
  const calls: { id: string; name: string; args: string; extra?: Record<string, unknown> }[] = [];
  let reasoning = "";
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
      if (ev.extra) c.extra = { ...c.extra, ...ev.extra };
      if (ev.args && c.args.length <= MAX_ARGS_CHARS) c.args += ev.args;
    } else if (ev.type === "reasoning") reasoning += ev.text;
    else if (ev.type === "cut-off") stop = "max_tokens";
    else if (ev.type === "stop") stop = ev.reason;
    else if (ev.type === "usage") usage = { ...usage, ...ev.usage };
    else if (ev.type === "error") error = ev.message;
  }

  if (settings.kind === "anthropic") {
    // Another model took over partway: the first one's calls and thinking are not run and not sent back
    // (server-side fallback, "Send the turn back").
    const handover = blocks.findLastIndex((b) => b.type === "fallback");
    const kept = blocks.filter((b, i) => i >= handover || !["tool_use", "thinking", "redacted_thinking", "connector_text"].includes(String(b.type)));
    const out: ToolCall[] = [];
    for (const { block, json } of byIndex.values()) {
      if (block.type !== "tool_use" || !kept.includes(block)) continue;
      const parsed = parseArgs(json);
      block.input = parsed.input ?? {}; // what is replayed must be an object
      out.push({ id: String(block.id ?? ""), name: String(block.name ?? ""), ...parsed });
    }
    // Calls made as the reply was cut off or declined are not run.
    const run = stop === "tool_use" || (stop === "end" && out.length > 0);
    return { usage, text, calls: run ? out : [], stop: run ? "tool_use" : stop, error, replay: { role: "assistant", content: kept } };
  }
  const made = calls.filter((c) => c && c.name).map((c, i) => ({ id: c.id || `call_${i}`, name: c.name, args: c.args, extra: c.extra }));
  const run = made.length > 0 && stop !== "max_tokens" && stop !== "refusal";
  return {
    usage,
    text,
    calls: run ? made.map((c) => ({ id: c.id, name: c.name, ...parseArgs(c.args) })) : [],
    stop: run ? "tool_use" : stop,
    error,
    replay: {
      role: "assistant",
      content: text || null,
      ...(reasoning ? { reasoning_content: reasoning } : {}),
      ...(run ? { tool_calls: made.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.args || "{}" }, ...(c.extra ? { extra_content: c.extra } : {}) })) } : {}),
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

/** Waits between tries, in seconds, when a provider is briefly too busy. */
const RETRY_WAITS = [2, 8];
const RETRY_WAIT_MAX = 30;
const busy = (e: unknown) => e instanceof ChatFailure && [429, 503, 529].includes(e.chat.status ?? 0) && (e.chat.retryAfter ?? 0) <= RETRY_WAIT_MAX;
const pause = (seconds: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      done();
    };
    const timer = setTimeout(end, seconds * 1000);
    signal.addEventListener("abort", end);
  });

export type RunResult = {
  text: string;
  stop: Stop | "rounds";
  /** A stream error the provider reported mid-reply. */
  error?: string;
  /** The server refused the request with tools and answered without them. */
  toolless?: boolean;
  rounds: number;
  /** Single-shot only: the tool's own (English, model-facing) reason the edits were refused. The caller words the note. */
  rejected?: string;
};

export type RunOptions = {
  settings: ProviderSettings;
  key: string;
  system: { stable: string; dynamic: string };
  history: readonly ChatMessage[];
  /** The documents' framed text: goes with the last user message of this request only, never into history. */
  attachment?: string;
  tools?: readonly RequestTool[];
  run(name: string, input: unknown): ToolResult | Promise<ToolResult>;
  signal: AbortSignal;
  /** The whole reply so far, each time it grows. */
  onText(text: string): void;
  /** A tool is about to run. */
  onTool?(call: ToolCall): void;
};

/** The history as sent: the attachment rides as an extra block on the last user message. */
function withAttachment(kind: ProviderSettings["kind"], history: readonly ChatMessage[], attachment?: string): (ChatMessage | Record<string, unknown>)[] {
  const messages: (ChatMessage | Record<string, unknown>)[] = [...history];
  const at = history.length - 1;
  if (!attachment || at < 0 || history[at]!.role !== "user") return messages;
  const last = history[at]!;
  messages[at] =
    kind === "anthropic"
      ? { role: "user", content: [{ type: "text", text: last.content }, { type: "text", text: attachment }] }
      : { role: "user", content: `${last.content}\n\n${attachment}` };
  return messages;
}

export async function runRequest(o: RunOptions): Promise<RunResult & { usage: Usage }> {
  const messages = withAttachment(o.settings.kind, o.history, o.attachment);
  let tools = o.tools?.length ? o.tools : undefined;
  let toolless = false;
  let text = "";
  let usage = emptyUsage();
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
      if (round === 1 && tools && looksToolless(e) && !o.signal.aborted) {
        tools = undefined;
        toolless = true;
        text = before;
        t = await turn(o.settings, o.key, o.system, messages, undefined, o.signal, grow);
      } else {
        // Past the first round there is a draft to lose, so a busy provider is asked again. The error came
        // in place of a reply, so nothing was said twice.
        let failed: unknown = e;
        let again: Turn | null = null;
        for (const wait of round > 1 ? RETRY_WAITS : []) {
          if (!busy(failed) || o.signal.aborted) break;
          await pause((failed as ChatFailure).chat.retryAfter ?? wait, o.signal);
          if (o.signal.aborted) break;
          try {
            again = await turn(o.settings, o.key, o.system, messages, tools, o.signal, grow);
            break;
          } catch (e2) {
            failed = e2;
          }
        }
        if (!again) {
          if (failed instanceof ChatFailure) failed.usage = usage;
          throw failed;
        }
        t = again;
      }
    }
    usage = addUsage(usage, t.usage);
    if (!t.text) text = before; // a round of tool calls only adds no paragraph break
    if (o.signal.aborted) return { text, stop: "end", toolless, rounds: round, usage };
    if (t.error) return { text, stop: t.stop, error: t.error, toolless, rounds: round, usage };
    if (t.stop !== "tool_use" || !t.calls.length) return { text, stop: t.stop, toolless, rounds: round, usage };
    if (round >= MAX_ROUNDS) return { text, stop: "rounds", toolless, rounds: round, usage };
    const results: { call: ToolCall; result: ToolResult }[] = [];
    for (const call of t.calls) {
      if (call.inputError) {
        results.push({ call, result: { text: `Not run: ${call.inputError}. Send the call again with valid JSON arguments.`, isError: true } });
        continue;
      }
      o.onTool?.(call);
      results.push({ call, result: await o.run(call.name, call.input) });
      // Stop: the rest of the batch is not run, and the request ends below.
      if (o.signal.aborted) break;
    }
    if (o.signal.aborted) return { text, stop: "end", toolless, rounds: round, usage };
    messages.push(t.replay, ...resultMessages(o.settings.kind, results));
  }
}

/** The first JSON object in a reply, fences and chatter around it ignored. */
export function firstJsonObject(reply: string): unknown {
  const s = reply.replace(/```(?:json)?/gi, "");
  for (let start = s.indexOf("{"); start >= 0; start = s.indexOf("{", start + 1)) {
    let depth = 0;
    let inStr = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i]!;
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        try {
          return JSON.parse(s.slice(start, i + 1));
        } catch {
          break; // not JSON from here: try the next brace
        }
      }
    }
  }
  return null;
}

const REPAIR = 'Your reply was not valid JSON. Reply with only the JSON object: {"summary": "...", "ops": [...]}.';

/**
 * For a model with no tool calling: one reply that is a JSON object
 * `{ summary, ops }` (the rules are in `system.dynamic`, written by the
 * caller), one repair round if it isn't, then the ops go to apply_edits.
 */
export async function runSingleShot(o: Omit<RunOptions, "tools">): Promise<RunResult & { usage: Usage }> {
  const messages = withAttachment(o.settings.kind, o.history, o.attachment);
  let usage = emptyUsage();
  let plan: { summary: string; ops: unknown[] } | null = null;
  let rounds = 0;
  let stop: RunResult["stop"] = "end";
  for (let attempt = 0; attempt < 2 && !plan; attempt++) {
    rounds++;
    // The raw JSON is not shown to the maker; the summary is, at the end.
    const t = await turn(o.settings, o.key, o.system, messages, undefined, o.signal, () => {});
    usage = addUsage(usage, t.usage);
    stop = t.stop;
    if (o.signal.aborted) return { text: "", stop: "end", rounds, usage, toolless: false };
    if (t.error) return { text: "", stop: t.stop, error: t.error, rounds, usage, toolless: false };
    if (t.stop === "max_tokens" || t.stop === "refusal") break;
    const j = firstJsonObject(t.text) as { summary?: unknown; ops?: unknown } | null;
    if (j && Array.isArray(j.ops)) plan = { summary: typeof j.summary === "string" ? j.summary : "", ops: j.ops };
    else messages.push({ role: "assistant", content: t.text || "(no reply)" }, { role: "user", content: REPAIR });
  }
  // A refusal or a reply cut short is not a bad plan: pass the stop on so the panel says so.
  if (!plan && (stop === "refusal" || stop === "max_tokens")) return { text: "", stop, rounds, usage, toolless: false };
  // "not-json": the model answered twice without the object, so there is nothing to apply.
  if (!plan) return { text: "", stop, error: "not-json", rounds, usage, toolless: false };
  const text = plan.summary;
  let rejected: string | undefined;
  if (plan.ops.length) {
    const result = await o.run("apply_edits", { ops: plan.ops });
    if (result.isError) rejected = result.text;
  }
  o.onText(text);
  return { text, stop: "end", rounds, usage, toolless: false, ...(rejected !== undefined ? { rejected } : {}) };
}
