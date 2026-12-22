import { afterEach, describe, expect, it, vi } from "vitest";
import { listModels, probeTools } from "./connection";
import type { ProviderSettings } from "./providers";

const KEY = "sk-test-SECRET-123";
const bad: ProviderSettings[] = [
  { preset: "custom", kind: "openai", baseUrl: "", model: "m", effort: "medium" },
  { preset: "custom", kind: "openai", baseUrl: "http://a.test/v1", model: "m", effort: "medium" },
];

afterEach(() => vi.unstubAllGlobals());

describe("probeTools", () => {
  const ollama: ProviderSettings = { preset: "ollama", kind: "openai", baseUrl: "http://localhost:11434/v1", model: "m", effort: "medium" };
  const openai: ProviderSettings = { preset: "openai", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-6-luna", effort: "medium" };
  const probe = (s: ProviderSettings, res: Response) => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => res);
    vi.stubGlobal("fetch", f);
    return { f, answer: probeTools(s, KEY, new AbortController().signal) };
  };
  it("a server that says the model has no tools has answered: false, not a failed test", async () => {
    await expect(probe(ollama, new Response('{"error":{"message":"m does not support tools"}}', { status: 400 })).answer).resolves.toBe(false);
    await expect(probe(ollama, new Response('{"error":{"message":"bad model"}}', { status: 400 })).answer).rejects.toMatchObject({ chat: { detail: "bad model" } });
  });
  it("a reply cut short before any call is no verdict", async () => {
    await expect(probe(ollama, new Response('data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n')).answer).rejects.toMatchObject({ name: "ChatFailure" });
  });
  it("names OpenAI's token limit the way its reasoning models take it", async () => {
    const { f, answer } = probe(openai, new Response("data: [DONE]\n\n"));
    await answer;
    const sent = JSON.parse(f.mock.calls[0]![1].body as string);
    expect(sent).toHaveProperty("max_completion_tokens");
    expect(sent).not.toHaveProperty("max_tokens");
  });
});

describe("connection calls never send the key to a bad address", () => {
  it.each(bad)("probeTools and listModels refuse %j before any fetch", async (s) => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const ctl = new AbortController();
    await expect(probeTools(s, KEY, ctl.signal)).rejects.toMatchObject({ name: "ChatFailure" });
    await expect(listModels(s, KEY, ctl.signal)).rejects.toMatchObject({ name: "ChatFailure" });
    expect(f).not.toHaveBeenCalled();
  });
});
