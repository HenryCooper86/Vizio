import { describe, expect, it } from "vitest";
import { buildRequest, checkBaseUrl, PRESETS, type ProviderSettings } from "./providers";

const KEY = "sk-test-SECRET-123";
const claude: ProviderSettings = { preset: "claude", kind: "anthropic", baseUrl: PRESETS.claude.baseUrl, model: "claude-sonnet-5-5" };
const hist = [{ role: "user" as const, content: "hi" }];

describe("buildRequest", () => {
  it("builds Claude's request with exact headers and body", () => {
    const r = buildRequest(claude, KEY, "SYS", hist);
    expect(r.url).toBe("https://api.anthropic.com/v1/messages");
    expect(r.init.method).toBe("POST");
    expect(r.init.headers).toEqual({
      "x-api-key": KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
      "content-type": "application/json",
    });
    expect(JSON.parse(r.init.body as string)).toEqual({
      model: "claude-sonnet-5-5", max_tokens: 16000, stream: true, cache_control: { type: "ephemeral" }, system: "SYS", messages: hist,
    });
  });
  it("sends tools in each provider's own shape, and none when there are none", () => {
    const tool = { name: "get_design", description: "d", input_schema: { type: "object", properties: {} } };
    expect(JSON.parse(buildRequest(claude, KEY, "S", hist, [tool]).init.body as string).tools).toEqual([tool]);
    const oa: ProviderSettings = { preset: "deepseek", kind: "openai", baseUrl: PRESETS.deepseek.baseUrl, model: "m" };
    expect(JSON.parse(buildRequest(oa, KEY, "S", hist, [tool]).init.body as string).tools).toEqual([
      { type: "function", function: { name: "get_design", description: "d", parameters: tool.input_schema } },
    ]);
    expect(JSON.parse(buildRequest(claude, KEY, "S", hist, []).init.body as string)).not.toHaveProperty("tools");
    expect(JSON.parse(buildRequest(oa, KEY, "S", hist).init.body as string)).not.toHaveProperty("tools");
  });
  it("joins OpenAI-compatible URLs with and without a trailing slash", () => {
    const s: ProviderSettings = { preset: "custom", kind: "openai", baseUrl: "https://x.test/v1", model: "m" };
    expect(buildRequest(s, KEY, "S", hist).url).toBe("https://x.test/v1/chat/completions");
    expect(buildRequest({ ...s, baseUrl: "https://x.test/v1/" }, KEY, "S", hist).url).toBe("https://x.test/v1/chat/completions");
  });
  it("sends a Bearer header and a system message for OpenAI-compatible", () => {
    const s: ProviderSettings = { preset: "deepseek", kind: "openai", baseUrl: PRESETS.deepseek.baseUrl, model: "deepseek-chat" };
    const r = buildRequest(s, KEY, "SYS", hist);
    expect((r.init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(r.init.body as string);
    expect(body).toEqual({ model: "deepseek-chat", stream: true, messages: [{ role: "system", content: "SYS" }, ...hist] });
  });
  it("sends no Authorization header for Ollama without a key", () => {
    const s: ProviderSettings = { preset: "ollama", kind: "openai", baseUrl: PRESETS.ollama.baseUrl, model: "llama3" };
    const h = buildRequest(s, "", "S", hist).init.headers as Record<string, string>;
    expect(h).toEqual({ "content-type": "application/json" });
    expect((buildRequest(s, "  ", "S", hist).init.headers as Record<string, string>).authorization).toBeUndefined();
  });
  it("trims the key before it goes into a header", () => {
    const s: ProviderSettings = { preset: "deepseek", kind: "openai", baseUrl: PRESETS.deepseek.baseUrl, model: "m" };
    expect((buildRequest(s, ` ${KEY} `, "S", hist).init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    expect((buildRequest(claude, ` ${KEY}\t`, "S", hist).init.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
  });
  it("puts the key only in a header", () => {
    for (const s of [claude, { ...claude, kind: "openai" as const, baseUrl: "https://x.test" }]) {
      const r = buildRequest(s, KEY, "S", hist);
      expect(r.url).not.toContain(KEY);
      expect(r.init.body as string).not.toContain(KEY);
    }
  });
});

describe("presets and checkBaseUrl", () => {
  it("has the spec's table", () => {
    expect(PRESETS.deepseek.model).toBe("deepseek-chat");
    expect(PRESETS["qwen-cn"].baseUrl).toBe("https://dashscope.aliyuncs.com/compatible-mode/v1");
    expect(PRESETS["kimi-intl"].model).toBe("");
    expect(PRESETS.ollama.baseUrl).toBe("http://localhost:11434/v1");
    expect(Object.keys(PRESETS)).not.toContain("zhipu-cn");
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
