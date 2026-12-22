import { describe, expect, it } from "vitest";
import { buildRequest, checkBaseUrl, PRESETS, usesEffort, type ProviderSettings } from "./providers";

const KEY = "sk-test-SECRET-123";
const claude: ProviderSettings = { preset: "claude", kind: "anthropic", baseUrl: PRESETS.claude.baseUrl, model: "claude-sonnet-5-5", effort: "high" };
const SYS = { stable: "STABLE", dynamic: "DYN" };
const hist = [{ role: "user" as const, content: "hi" }];

describe("buildRequest", () => {
  it("builds Claude's request with exact headers and body", () => {
    const r = buildRequest(claude, KEY, SYS, hist);
    expect(r.url).toBe("https://api.anthropic.com/v1/messages");
    expect(r.init.method).toBe("POST");
    expect(r.init.headers).toEqual({
      "x-api-key": KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
      "content-type": "application/json",
      "anthropic-beta": "server-side-fallback-2026-07-01",
    });
    expect(JSON.parse(r.init.body as string)).toEqual({
      model: "claude-sonnet-5-5", max_tokens: 64000, stream: true, cache_control: { type: "ephemeral" },
      system: [{ type: "text", text: "STABLE", cache_control: { type: "ephemeral" } }, { type: "text", text: "DYN" }],
      messages: hist, thinking: { type: "adaptive" }, output_config: { effort: "high" }, fallbacks: "default",
    });
  });
  it("sends tools in each provider's own shape, and none when there are none", () => {
    const tool = { name: "get_design", description: "d", input_schema: { type: "object", properties: {} } };
    expect(JSON.parse(buildRequest(claude, KEY, SYS, hist, [tool]).init.body as string).tools).toEqual([tool]);
    const oa: ProviderSettings = { preset: "deepseek", kind: "openai", baseUrl: PRESETS.deepseek.baseUrl, model: "m", effort: "medium" };
    expect(JSON.parse(buildRequest(oa, KEY, SYS, hist, [tool]).init.body as string).tools).toEqual([
      { type: "function", function: { name: "get_design", description: "d", parameters: tool.input_schema } },
    ]);
    expect(JSON.parse(buildRequest(claude, KEY, SYS, hist, []).init.body as string)).not.toHaveProperty("tools");
    expect(JSON.parse(buildRequest(oa, KEY, SYS, hist).init.body as string)).not.toHaveProperty("tools");
  });
  it("joins OpenAI-compatible URLs with and without a trailing slash", () => {
    const s: ProviderSettings = { preset: "custom", kind: "openai", baseUrl: "https://x.test/v1", model: "m", effort: "medium" };
    expect(buildRequest(s, KEY, SYS, hist).url).toBe("https://x.test/v1/chat/completions");
    expect(buildRequest({ ...s, baseUrl: "https://x.test/v1/" }, KEY, SYS, hist).url).toBe("https://x.test/v1/chat/completions");
  });
  it("sends a Bearer header and a system message for OpenAI-compatible", () => {
    const s: ProviderSettings = { preset: "deepseek", kind: "openai", baseUrl: PRESETS.deepseek.baseUrl, model: "deepseek-flash", effort: "medium" };
    const r = buildRequest(s, KEY, SYS, hist);
    expect((r.init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(r.init.body as string);
    expect(body).toEqual({
      model: "deepseek-flash", stream: true, stream_options: { include_usage: true }, thinking: { type: "disabled" },
      messages: [{ role: "system", content: "STABLE\n\nDYN" }, ...hist],
    });
  });
  it("sends no Authorization header for Ollama without a key", () => {
    const s: ProviderSettings = { preset: "ollama", kind: "openai", baseUrl: PRESETS.ollama.baseUrl, model: "llama3", effort: "medium" };
    const h = buildRequest(s, "", SYS, hist).init.headers as Record<string, string>;
    expect(h).toEqual({ "content-type": "application/json" });
    expect((buildRequest(s, "  ", SYS, hist).init.headers as Record<string, string>).authorization).toBeUndefined();
  });
  it("trims the key before it goes into a header", () => {
    const s: ProviderSettings = { preset: "deepseek", kind: "openai", baseUrl: PRESETS.deepseek.baseUrl, model: "m", effort: "medium" };
    expect((buildRequest(s, ` ${KEY} `, SYS, hist).init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    expect((buildRequest(claude, ` ${KEY}\t`, SYS, hist).init.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
  });
  it("puts the key only in a header", () => {
    for (const s of [claude, { ...claude, kind: "openai" as const, baseUrl: "https://x.test" }]) {
      const r = buildRequest(s, KEY, SYS, hist);
      expect(r.url).not.toContain(KEY);
      expect(r.init.body as string).not.toContain(KEY);
    }
  });
});

describe("model families", () => {
  const body = (s: ProviderSettings) => JSON.parse(buildRequest(s, KEY, SYS, hist).init.body as string);
  it("sends neither thinking, effort nor fallbacks for an older Claude id", () => {
    const b = body({ ...claude, model: "claude-sonnet-4-5" });
    expect(b).not.toHaveProperty("thinking");
    expect(b).not.toHaveProperty("output_config");
    expect(b).not.toHaveProperty("fallbacks");
    expect((buildRequest({ ...claude, model: "claude-sonnet-4-5" }, KEY, SYS, hist).init.headers as Record<string, string>)["anthropic-beta"]).toBeUndefined();
  });
  it("sends thinking but no fallbacks for Haiku 5.5; both for Opus and Fable", () => {
    expect(body({ ...claude, model: "claude-haiku-5-5" })).toMatchObject({ thinking: { type: "adaptive" } });
    expect(body({ ...claude, model: "claude-haiku-5-5" })).not.toHaveProperty("fallbacks");
    expect(body({ ...claude, model: "claude-opus-5-5", effort: "xhigh" })).toMatchObject({ output_config: { effort: "xhigh" }, fallbacks: "default" });
    for (const model of ["claude-opus-5-6", "claude-sonnet-5-6"]) expect(body({ ...claude, model })).toMatchObject({ thinking: { type: "adaptive" }, fallbacks: "default" });
    expect(body({ ...claude, model: "claude-fable-5-2" })).toMatchObject({ fallbacks: "default" });
  });
  it("never sends sampling parameters or a forced tool choice", () => {
    const tool = { name: "t", description: "d", input_schema: {} };
    for (const s of [claude, { ...claude, kind: "openai" as const, preset: "openai" as const, baseUrl: "https://x.test" }]) {
      const b = JSON.parse(buildRequest(s, KEY, SYS, hist, [tool]).init.body as string);
      for (const k of ["temperature", "top_p", "top_k", "tool_choice"]) expect(b).not.toHaveProperty(k);
    }
  });
  it("turns gpt-6-luna's reasoning off only when it is given tools", () => {
    const s: ProviderSettings = { preset: "openai", kind: "openai", baseUrl: PRESETS.openai.baseUrl, model: "gpt-6-luna", effort: "medium" };
    expect(JSON.parse(buildRequest(s, KEY, SYS, hist, [{ name: "t", description: "d", input_schema: {} }]).init.body as string)).toMatchObject({ reasoning_effort: "none" });
    expect(body(s)).not.toHaveProperty("reasoning_effort");
  });
  it("asks for stream usage only from named OpenAI-compatible presets", () => {
    const oa = (preset: ProviderSettings["preset"]): ProviderSettings => ({ preset, kind: "openai", baseUrl: "https://x.test", model: "m", effort: "medium" });
    expect(body(oa("groq"))).toHaveProperty("stream_options");
    expect(body(oa("mistral"))).not.toHaveProperty("stream_options");
    expect(body(oa("custom"))).not.toHaveProperty("stream_options");
    expect(body(oa("ollama"))).not.toHaveProperty("stream_options");
  });
  it("usesEffort is true only for Claude 5.x", () => {
    expect(usesEffort(claude)).toBe(true);
    expect(usesEffort({ kind: "anthropic", model: "claude-fable-5-2" })).toBe(true);
    expect(usesEffort({ kind: "anthropic", model: "claude-3-7-sonnet" })).toBe(false);
    expect(usesEffort({ kind: "openai", model: "claude-opus-5-5" })).toBe(false);
  });
});

describe("presets and checkBaseUrl", () => {
  it("has the spec's table", () => {
    expect(PRESETS.deepseek.model).toBe("deepseek-flash");
    expect(PRESETS["qwen-cn"].baseUrl).toBe("https://dashscope.aliyuncs.com/compatible-mode/v1");
    expect(PRESETS["kimi-intl"].model).toBe("");
    expect(PRESETS.ollama.baseUrl).toBe("http://localhost:11434/v1");
    expect(Object.keys(PRESETS)).not.toContain("zhipu-cn");
    expect(PRESETS.claude.model).toBe("claude-opus-5-5");
    expect(PRESETS.claude.models).toEqual(["claude-opus-5-5", "claude-opus-5-6", "claude-sonnet-5-6", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"]);
    expect(PRESETS.gemini.baseUrl).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
    expect(PRESETS.groq.models).toEqual(["openai/gpt-oss-120b", "llama-3.3-70b-versatile"]);
    expect(PRESETS.mistral.label).toBe("Mistral AI");
    expect(PRESETS.minimax.baseUrl).toBe("https://api.minimax.io/v1");
  });
  it("allows https, and http only on localhost", () => {
    expect(checkBaseUrl("https://a.test/v1")).toBe("ok");
    expect(checkBaseUrl("http://localhost:11434/v1")).toBe("ok");
    expect(checkBaseUrl("http://127.0.0.1:8080")).toBe("ok");
    expect(checkBaseUrl("http://a.test/v1")).toBe("not-https");
    expect(checkBaseUrl("http://localhost.evil.test")).toBe("not-https");
    expect(checkBaseUrl("http://127.0.0.1.nip.io")).toBe("not-https");
    expect(checkBaseUrl("http://localhost@evil.com")).toBe("not-https");
    expect(checkBaseUrl("ftp://a.test")).toBe("not-https");
    expect(checkBaseUrl("nonsense")).toBe("not-https");
    expect(checkBaseUrl("")).toBe("not-https");
  });
});

describe("buildRequest refuses an address the key must not go to", () => {
  const custom = (baseUrl: string): ProviderSettings => ({ preset: "custom", kind: "openai", baseUrl, model: "m", effort: "medium" });
  it.each(["", "   ", "/v1", "http://a.test/v1", "ftp://a.test"])("throws for %j without the key in the message", (u) => {
    let err: unknown;
    try {
      buildRequest(custom(u), KEY, SYS, hist);
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    expect((err as Error).name).toBe("ChatFailure");
    expect(JSON.stringify(err) + String((err as Error).message)).not.toContain(KEY);
  });
  it("still builds for https and localhost http", () => {
    expect(buildRequest(custom("https://a.test/v1"), KEY, SYS, hist).url).toBe("https://a.test/v1/chat/completions");
    expect(buildRequest(custom("http://localhost:11434/v1"), "", SYS, hist).url).toBe("http://localhost:11434/v1/chat/completions");
  });
});
