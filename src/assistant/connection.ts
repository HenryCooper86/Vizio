// Two small calls the settings sheet makes: does this model call tools, and
// which models does the endpoint list. Failures are ChatFailure with the key
// scrubbed, like every other request.

import { buildRequest, checkBaseUrl, type ProviderSettings } from "./providers";
import { ChatFailure, errorText, failure, streamChat } from "./stream";

const MAX_MODELS = 500;

/** One `ping` tool and an instruction to call it: true when the reply called it. */
export async function probeTools(settings: ProviderSettings, key: string, signal: AbortSignal): Promise<boolean> {
  const ping = { name: "ping", description: "Replies pong.", input_schema: { type: "object", properties: {}, additionalProperties: false } };
  const req = buildRequest(
    settings, key,
    { stable: "You are a test harness. Call the ping tool now and say nothing else.", dynamic: "" },
    [{ role: "user", content: "Call the ping tool now." }],
    [ping],
  );
  // The test needs one short reply, not the full output budget.
  const body = JSON.parse(req.init.body as string);
  // OpenAI's reasoning models refuse max_tokens; the other servers know no other name.
  body[settings.preset === "openai" ? "max_completion_tokens" : "max_tokens"] = 4096;
  if (settings.preset === "openai") delete body.max_tokens;
  delete body.thinking;
  delete body.output_config;
  req.init = { ...req.init, body: JSON.stringify(body) };
  let called = false;
  let cut = false;
  try {
  for await (const ev of streamChat(req, settings.kind, signal)) {
    if (ev.type === "block" && ev.block.type === "tool_use" && ev.block.name === "ping") called = true;
    else if (ev.type === "tool-delta" && ev.name === "ping") called = true;
    else if (ev.type === "cut-off") cut = true;
    else if (ev.type === "error") throw new ChatFailure({ kind: "other", detail: ev.message });
  }
  } catch (e) {
    // "… does not support tools": an answer to the question, not a failed test.
    if (e instanceof ChatFailure && [400, 404, 422, 501].includes(e.chat.status ?? 0) && /\b(tools?|function)\b/i.test(e.chat.detail ?? "")) return false;
    throw e;
  }
  // A reply cut short before any call says nothing about tools.
  if (!called && cut) throw new ChatFailure({ kind: "other", detail: "the test reply was cut short" });
  return called;
}

/** The ids the endpoint lists, sorted, unique, at most 500. */
export async function listModels(settings: ProviderSettings, key: string, signal: AbortSignal): Promise<string[]> {
  key = key.trim();
  let url: string;
  let headers: Record<string, string>;
  if (settings.kind === "anthropic") {
    url = "https://api.anthropic.com/v1/models?limit=1000";
    headers = { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" };
  } else {
    if (checkBaseUrl(settings.baseUrl) !== "ok") throw new ChatFailure({ kind: "other", detail: "the address must be https" });
    url = `${settings.baseUrl.trim().replace(/\/+$/, "")}/models`;
    headers = key ? { authorization: `Bearer ${key}` } : {};
  }
  let res: Response;
  try {
    res = await fetch(url, { method: "GET", headers, signal });
  } catch (e) {
    if (signal.aborted || (e as Error)?.name === "AbortError") throw e;
    throw new ChatFailure({ kind: "unreachable" });
  }
  if (!res.ok) throw await failure(res, key);
  let j: any;
  try {
    j = await res.json();
  } catch {
    throw new ChatFailure({ kind: "other", detail: errorText("the model list was not JSON", key) });
  }
  const rows: unknown[] = Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : Array.isArray(j) ? j : [];
  const ids = rows
    .map((r) => (typeof r === "string" ? r : typeof (r as any)?.id === "string" ? (r as any).id : typeof (r as any)?.name === "string" ? (r as any).name : ""))
    // Gemini's own list names models "models/<id>".
    .map((id) => id.replace(/^models\//, ""))
    .filter((id) => id && id.length <= 200);
  return [...new Set(ids)].sort().slice(0, MAX_MODELS);
}
