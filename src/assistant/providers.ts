// Provider presets and request builders. The key goes only into headers.

import { ChatFailure } from "./stream";

export type ProviderKind = "anthropic" | "openai";
export type PresetId =
  | "claude" | "deepseek" | "qwen-cn" | "qwen-intl" | "kimi-cn" | "kimi-intl"
  | "zhipu-intl" | "openai" | "openrouter" | "gemini" | "groq" | "mistral" | "minimax" | "ollama" | "custom";
export type Effort = "low" | "medium" | "high" | "xhigh";
export const EFFORTS: readonly Effort[] = ["low", "medium", "high", "xhigh"];
export type ProviderSettings = { preset: PresetId; kind: ProviderKind; baseUrl: string; model: string; effort: Effort };
export type ChatMessage = { role: "user" | "assistant"; content: string };

// A cap, not a target: a reply with tool calls and the model's own reasoning
// needs room, and a reply cut mid-call is a wasted request.
export const MAX_TOKENS = 64_000;
/** A tool as both kinds of provider take it (the Claude shape; OpenAI's is built from it). */
export type RequestTool = { name: string; description: string; input_schema: Record<string, unknown> };
export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

type Preset = {
  kind: ProviderKind; baseUrl: string; model: string; label: string;
  /** Suggested models (the first is the default where `model` is empty). */
  models: string[];
  /** The endpoint answers GET /models. */
  modelList: boolean;
  docsUrl?: string;
};
const oa = (label: string, baseUrl: string, model = "", models: string[] = model ? [model] : [], docsUrl?: string): Preset => ({
  kind: "openai", baseUrl, model, label, models, modelList: true, ...(docsUrl ? { docsUrl } : {}),
});

export const PRESETS: Record<PresetId, Preset> = {
  claude: {
    kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5", label: "Claude",
    models: ["claude-opus-5-5", "claude-opus-5-6", "claude-sonnet-5-6", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"],
    modelList: true, docsUrl: "https://console.anthropic.com/settings/keys",
  },
  deepseek: oa("DeepSeek", "https://api.deepseek.com", "deepseek-flash", ["deepseek-flash", "deepseek-v4-pro"], "https://platform.deepseek.com/api_keys"),
  "qwen-cn": oa("Qwen (China)", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus", ["qwen-plus", "qwen-max", "qwen-turbo"]),
  "qwen-intl": oa("Qwen (international)", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", "qwen-plus", ["qwen-plus", "qwen-max", "qwen-turbo"]),
  "kimi-cn": oa("Kimi (China)", "https://api.moonshot.cn/v1"),
  "kimi-intl": oa("Kimi (international)", "https://api.moonshot.ai/v1"),
  "zhipu-intl": oa("Zhipu GLM (international)", "https://api.z.ai/api/paas/v4"),
  openai: oa("OpenAI", "https://api.openai.com/v1", "", ["gpt-6-luna"], "https://platform.openai.com/api-keys"),
  openrouter: oa("OpenRouter", "https://openrouter.ai/api/v1"),
  gemini: oa("Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "", ["gemini-3.8-flash"], "https://aistudio.google.com/apikey"),
  groq: oa("Groq", "https://api.groq.com/openai/v1", "", ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"], "https://console.groq.com/keys"),
  mistral: oa("Mistral AI", "https://api.mistral.ai/v1", "", ["mistral-small-latest", "mistral-large-latest"], "https://console.mistral.ai/api-keys"),
  minimax: oa("MiniMax", "https://api.minimax.io/v1", "", ["MiniMax-M3", "MiniMax-M2.7"]),
  ollama: oa("Ollama on this computer", "http://localhost:11434/v1"),
  custom: { ...oa("Custom", ""), modelList: true },
};

/** Claude 5.x models take adaptive thinking and an effort; older ids take neither. */
export const usesEffort = (s: { kind: ProviderKind; model: string }) =>
  s.kind === "anthropic" && /^claude-(opus|sonnet|haiku)-5|^claude-fable-/.test(s.model);
/** The models that may fall back to another server-side (header `anthropic-beta`). */
const usesFallbacks = (s: { kind: ProviderKind; model: string }) =>
  s.kind === "anthropic" && /^claude-(opus-5-[56]|sonnet-5-[56]|fable-5-)/.test(s.model);

/** https always; http only for localhost / 127.0.0.1. */
export function checkBaseUrl(url: string): "ok" | "not-https" {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return "not-https";
  }
  if (u.protocol === "https:") return "ok";
  if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return "ok";
  return "not-https";
}

/** Ollama on the maker's own computer takes no key. */
export const keyOptional = (s: { preset: PresetId }) => s.preset === "ollama";

/** Ids a preset once offered that its maker has ended (DeepSeek, 2026-07-24), and what took their place. */
export const REPLACED_MODELS: Partial<Record<PresetId, Record<string, string>>> = {
  deepseek: { "deepseek-chat": "deepseek-flash", "deepseek-reasoner": "deepseek-v4-pro" },
};

// Named presets report token usage in the stream; Ollama and a custom server may refuse the option,
// and Mistral's API page does not list it.
const reportsUsage = (preset: PresetId) => preset !== "custom" && preset !== "ollama" && preset !== "mistral";

/** What one maker's API needs beyond the common shape, from its own documents. */
function extras(s: ProviderSettings, withTools: boolean): Record<string, unknown> {
  // With thinking on (the default), DeepSeek answers 400 unless every earlier reply's reasoning comes back,
  // in later requests too; Vizio's history keeps words only.
  if (s.preset === "deepseek") return { thinking: { type: "disabled" } };
  // "Chat Completions supports function calling only with reasoning_effort set to none."
  if (s.preset === "openai" && withTools && s.model.startsWith("gpt-6-luna")) return { reasoning_effort: "none" };
  return {};
}

export function buildRequest(
  s: ProviderSettings,
  key: string,
  // `stable` is byte-identical from request to request (it is cached); `dynamic` changes with the design.
  system: { stable: string; dynamic: string },
  // Plain chat messages, or (in a tool loop) the provider's own message objects appended after them.
  history: readonly (ChatMessage | Record<string, unknown>)[],
  tools?: readonly RequestTool[],
): { url: string; init: RequestInit } {
  // Trimmed once here, so the header holds exactly what the stream scrubs.
  key = key.trim();
  if (s.kind === "anthropic") {
    const fallbacks = usesFallbacks(s);
    return {
      url: ANTHROPIC_URL,
      init: {
        method: "POST",
        headers: {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
          "content-type": "application/json",
          ...(fallbacks ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}),
        },
        body: JSON.stringify({
          model: s.model,
          max_tokens: MAX_TOKENS,
          stream: true,
          // The tools, the instructions and the turns so far are the same on each round of a tool loop: cache them.
          cache_control: { type: "ephemeral" },
          system: [
            { type: "text", text: system.stable, cache_control: { type: "ephemeral" } },
            // The API refuses an empty text block (the connection probe sends no design).
            ...(system.dynamic.trim() ? [{ type: "text", text: system.dynamic }] : []),
          ],
          messages: history,
          ...(tools?.length ? { tools } : {}),
          ...(usesEffort(s) ? { thinking: { type: "adaptive" }, output_config: { effort: s.effort } } : {}),
          ...(fallbacks ? { fallbacks: "default" } : {}),
        }),
      },
    };
  }
  // Checked here, in the one place every request is built, so no caller can send
  // the key to a relative address (Vizio's own server) or over plain http.
  if (checkBaseUrl(s.baseUrl) !== "ok") throw new ChatFailure({ kind: "other", detail: "the address must be https" });
  return {
    url: `${s.baseUrl.trim().replace(/\/+$/, "")}/chat/completions`,
    init: {
      method: "POST",
      headers: key ? { authorization: `Bearer ${key}`, "content-type": "application/json" } : { "content-type": "application/json" },
      body: JSON.stringify({
        model: s.model,
        stream: true,
        ...(reportsUsage(s.preset) ? { stream_options: { include_usage: true } } : {}),
        ...extras(s, !!tools?.length),
        messages: [{ role: "system", content: system.dynamic.trim() ? `${system.stable}\n\n${system.dynamic}` : system.stable }, ...history],
        ...(tools?.length
          ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })) }
          : {}),
      }),
    },
  };
}
