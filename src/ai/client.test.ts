import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { requestAssistant, type Settings } from "./client";
import { createProject } from "../model/projects";
const settings: Settings = {
  provider: "openai",
  model: "test-model",
  apiKey: "test-credential",
  baseUrl: "https://api.openai.com/v1",
  tools: null,
};
const edits = { operations: [{ type: "rename_project", name: "A concept" }] };
const completion = (overrides = {}) => ({
  choices: [
    {
      finish_reason: "tool_calls",
      message: {
        content: "Review this change.",
        tool_calls: [
          {
            type: "function",
            function: {
              name: "propose_edits",
              arguments: JSON.stringify(edits),
            },
          },
        ],
      },
      ...overrides,
    },
  ],
});
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
function run(
  custom: Partial<Settings> = {},
  signal = new AbortController().signal,
) {
  return requestAssistant({
    settings: { ...settings, ...custom },
    project: createProject(),
    selectedIds: [],
    messages: [{ role: "user", content: "Rename my concept" }],
    signal,
  });
}
function respond(data: unknown, status = 200, type = "application/json") {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": type },
    }),
  );
}
describe("assistant provider adapter", () => {
  it("never transmits a key from the public HTTP IP endpoint", async () => {
    vi.stubGlobal("location", {
      protocol: "http:",
      hostname: "18.220.202.124",
    });
    await expect(run()).rejects.toThrow("HTTPS");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("requires a key and model without making any request", async () => {
    await expect(run({ apiKey: "" })).rejects.toThrow("API key");
    await expect(run({ model: "" })).rejects.toThrow("model ID");
    await expect(run({ provider: "custom" })).rejects.toThrow(
      "supported provider",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sends fresh context and tools through the same origin relay", async () => {
    respond(completion());
    expect(await run()).toEqual({ text: "Review this change.", edits });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/ai");
    expect(init.headers.Authorization).toBe("Bearer test-credential");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("test-model");
    expect(body.messages[0].content).toContain("Untitled concept");
    expect(body.messages[0].content).toContain("catalog");
    expect(body.tools[0].function.name).toBe("propose_edits");
    expect(init.redirect).toBe("error");
    expect(init.body).not.toContain("test-credential");
  });
  it("adapts Anthropic tool use and separates the system prompt", async () => {
    respond({
      stop_reason: "tool_use",
      content: [
        { type: "text", text: "A proposal" },
        { type: "tool_use", name: "propose_edits", input: edits },
      ],
    });
    expect(await run({ provider: "anthropic" })).toEqual({
      text: "A proposal",
      edits,
    });
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers["x-api-key"]).toBe("test-credential");
    expect(init.headers.Authorization).toBeUndefined();
    const body = JSON.parse(init.body);
    expect(body.system).toContain("Vizio");
    expect(body.messages[0].role).toBe("user");
    expect(body.tools[0].input_schema).toBeDefined();
  });
  it("bounds the combined text of Anthropic responses", async () => {
    respond({
      stop_reason: "end_turn",
      content: [
        { type: "text", text: "a".repeat(40_000) },
        { type: "text", text: "b".repeat(40_000) },
      ],
    });
    await expect(run({ provider: "anthropic" })).rejects.toThrow(
      "answer was too long",
    );
  });
  it("supports conversation-only responses", async () => {
    respond(
      completion({
        finish_reason: "stop",
        message: { content: "Use a compact camera." },
      }),
    );
    expect(await run()).toEqual({ text: "Use a compact camera." });
  });
  it.each(["length", "content_filter", null])(
    "rejects incomplete completion %s",
    async (finish_reason) => {
      respond(completion({ finish_reason }));
      await expect(run()).rejects.toThrow("incomplete or unsupported");
    },
  );
  it("rejects unknown tools, malformed JSON, multiple calls and inconsistent stop reason", async () => {
    for (const calls of [
      [
        {
          type: "function",
          function: { name: "execute_code", arguments: "{}" },
        },
      ],
      [
        {
          type: "function",
          function: { name: "propose_edits", arguments: "{" },
        },
      ],
      [1, 2].map(() => ({
        type: "function",
        function: { name: "propose_edits", arguments: "{}" },
      })),
    ]) {
      respond(completion({ message: { tool_calls: calls } }));
      await expect(run()).rejects.toThrow();
    }
    respond(completion({ finish_reason: "stop" }));
    await expect(run()).rejects.toThrow("invalid edit response");
  });
  it("does not reflect raw provider errors or credentials", async () => {
    respond({ error: { message: "secret test-credential" } }, 401);
    await expect(run()).rejects.toThrow("Check the API key");
    respond(
      completion({
        finish_reason: "stop",
        message: { content: "test-credential" },
      }),
    );
    expect((await run()).text).toBe("[redacted]");
  });
  it("recognizes an HTML fallback instead of treating it as an answer", async () => {
    respond("<html/>", 200, "text/html");
    await expect(run()).rejects.toThrow("AI service is running");
  });
  it("bounds responses and propagates cancellation", async () => {
    respond({ value: "x".repeat(2 * 1024 * 1024) });
    await expect(run()).rejects.toThrow("too large");
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new DOMException("Stopped", "AbortError")),
          );
        }),
    );
    const controller = new AbortController();
    const pending = run({}, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
it("uses provider request options and omits edit tools for a tested text-only connection", async () => {
  respond({
    choices: [
      {
        finish_reason: "stop",
        message: { content: "A thought", tool_calls: null },
      },
    ],
  });
  expect(
    await run({
      provider: "minimax",
      baseUrl: "https://api.minimax.io/v1",
      tools: false,
    }),
  ).toEqual({ text: "A thought" });
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(body.reasoning_split).toBe(true);
  expect(body.tools).toBeUndefined();
  expect(body.tool_choice).toBeUndefined();
});
it("strips Anthropic reasoning blocks and signatures from visible answers", async () => {
  respond({
    stop_reason: "end_turn",
    content: [
      {
        type: "thinking",
        thinking: "private reasoning",
        signature: "secret signature",
      },
      { type: "text", text: "A thought" },
    ],
  });
  expect(
    await run({ provider: "anthropic", baseUrl: "https://api.anthropic.com" }),
  ).toEqual({ text: "A thought" });
});
