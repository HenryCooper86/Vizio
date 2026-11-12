// Provider presets and request builders. The key goes only into headers.

export type ProviderKind = "anthropic" | "openai";
export type PresetId =
  | "claude" | "deepseek" | "qwen-cn" | "qwen-intl" | "kimi-cn" | "kimi-intl"
  | "zhipu-intl" | "openai" | "openrouter" | "ollama" | "custom";
export type ProviderSettings = { preset: PresetId; kind: ProviderKind; baseUrl: string; model: string };
export type ChatMessage = { role: "user" | "assistant"; content: string };

// A cap, not a target: a reply with tool calls and the model's own reasoning
// needs room, and a reply cut mid-call is a wasted request.
export const MAX_TOKENS = 16_000;
/** A tool as both kinds of provider take it (the Claude shape; OpenAI's is built from it). */
export type RequestTool = { name: string; description: string; input_schema: Record<string, unknown> };
export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

const oa = (label: string, baseUrl: string, model = "") => ({ kind: "openai" as const, baseUrl, model, label });

export const PRESETS: Record<PresetId, { kind: ProviderKind; baseUrl: string; model: string; label: string }> = {
  claude: { kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5-5", label: "Claude" },
  deepseek: oa("DeepSeek", "https://api.deepseek.com", "deepseek-chat"),
  "qwen-cn": oa("Qwen (China)", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus"),
  "qwen-intl": oa("Qwen (international)", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", "qwen-plus"),
  "kimi-cn": oa("Kimi (China)", "https://api.moonshot.cn/v1"),
  "kimi-intl": oa("Kimi (international)", "https://api.moonshot.ai/v1"),
  "zhipu-intl": oa("Zhipu GLM (international)", "https://api.z.ai/api/paas/v4"),
  openai: oa("OpenAI", "https://api.openai.com/v1"),
  openrouter: oa("OpenRouter", "https://openrouter.ai/api/v1"),
  ollama: oa("Ollama on this computer", "http://localhost:11434/v1"),
  custom: oa("Custom", ""),
};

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

export function buildRequest(
  s: ProviderSettings,
  key: string,
  system: string,
  // Plain chat messages, or (in a tool loop) the provider's own message objects appended after them.
  history: readonly (ChatMessage | Record<string, unknown>)[],
  tools?: readonly RequestTool[],
): { url: string; init: RequestInit } {
  // Trimmed once here, so the header holds exactly what the stream scrubs.
  key = key.trim();
  if (s.kind === "anthropic") {
    return {
      url: ANTHROPIC_URL,
      init: {
        method: "POST",
        headers: {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: s.model,
          max_tokens: MAX_TOKENS,
          stream: true,
          // The tools, the instructions and the turns so far are the same on each round of a tool loop: cache them.
          cache_control: { type: "ephemeral" },
          system,
          messages: history,
          ...(tools?.length ? { tools } : {}),
        }),
      },
    };
  }
  return {
    url: `${s.baseUrl.trim().replace(/\/+$/, "")}/chat/completions`,
    init: {
      method: "POST",
      headers: key ? { authorization: `Bearer ${key}`, "content-type": "application/json" } : { "content-type": "application/json" },
      body: JSON.stringify({
        model: s.model,
        stream: true,
        messages: [{ role: "system", content: system }, ...history],
        ...(tools?.length
          ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })) }
          : {}),
      }),
    },
  };
}
