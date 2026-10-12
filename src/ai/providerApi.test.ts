import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listModels, testConnection } from "./providerApi";
import type { RequestSettings } from "./settings";
const settings: RequestSettings = {
  provider: "openai",
  baseUrl: "https://api.openai.com/v1",
  model: "test-model",
  apiKey: "fake-key",
  tools: null,
};
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
const signal = () => new AbortController().signal;
it("lists bounded unique IDs through GET with credentials confined to headers", async () => {
  fetchMock.mockResolvedValue(
    reply({ data: [{ id: "one" }, { id: "one" }, { id: "two" }] }),
  );
  expect(await listModels(settings, signal())).toEqual(["one", "two"]);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/ai/models");
  expect(init.method).toBe("GET");
  expect(init.body).toBeUndefined();
  expect(init.headers["x-vizio-base-url"]).toBe(settings.baseUrl);
  fetchMock.mockResolvedValue(reply({ data: [] }));
  expect(await listModels(settings, signal())).toEqual([]);
  fetchMock.mockResolvedValue(
    reply({
      data: Array.from({ length: 1200 }, (_, i) => ({ id: `model-${i}` })),
    }),
  );
  expect(await listModels(settings, signal())).toHaveLength(1000);
  fetchMock.mockResolvedValue(reply({ data: [{ id: "x".repeat(201) }] }));
  await expect(listModels(settings, signal())).rejects.toThrow("model list");
});
it.each(["openai", "anthropic"])(
  "tests %s with a dedicated ping tool and no project",
  async (provider) => {
    fetchMock.mockResolvedValue(
      reply(
        provider === "openai"
          ? {
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    tool_calls: [
                      {
                        type: "function",
                        function: { name: "ping", arguments: "{}" },
                      },
                    ],
                  },
                },
              ],
            }
          : {
              stop_reason: "tool_use",
              content: [{ type: "tool_use", name: "ping", input: {} }],
            },
      ),
    );
    expect(
      await testConnection(
        {
          ...settings,
          provider,
          baseUrl:
            provider === "anthropic"
              ? "https://api.anthropic.com"
              : settings.baseUrl,
        },
        signal(),
      ),
    ).toEqual({ tools: true });
    const init = fetchMock.mock.calls[0][1],
      body = JSON.parse(init.body);
    expect(init.redirect).toBe("error");
    expect(init.body).not.toMatch(
      /fake-key|catalog|propose_edits|vehicle|selection/,
    );
    expect(JSON.stringify(body.tools)).toContain("ping");
    expect(
      init.headers[provider === "anthropic" ? "x-api-key" : "Authorization"],
    ).toBe(provider === "anthropic" ? "fake-key" : "Bearer fake-key");
  },
);
it("distinguishes text-only from tools and rejects incomplete or malformed calls", async () => {
  fetchMock.mockResolvedValue(
    reply({
      choices: [
        {
          finish_reason: "stop",
          message: { content: "Pong", tool_calls: null },
        },
      ],
    }),
  );
  expect(await testConnection(settings, signal())).toEqual({ tools: false });
  for (const data of [
    { choices: [{ finish_reason: "length", message: { content: "partial" } }] },
    {
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              {
                type: "function",
                function: { name: "wrong", arguments: "{}" },
              },
            ],
          },
        },
      ],
    },
    {
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            tool_calls: [
              {
                type: "function",
                function: { name: "ping", arguments: "broken" },
              },
            ],
          },
        },
      ],
    },
  ]) {
    fetchMock.mockResolvedValue(reply(data));
    await expect(testConnection(settings, signal())).rejects.toThrow("probe");
  }
});
it("sanitizes errors, blocks redirects and unsafe bases, and rejects late cancelled responses", async () => {
  fetchMock.mockResolvedValue(reply({ error: "fake-key" }, 401));
  await expect(listModels(settings, signal())).rejects.toThrow("API key");
  fetchMock.mockResolvedValue(reply({}, 302));
  await expect(listModels(settings, signal())).rejects.toThrow();
  await expect(
    listModels(
      { ...settings, baseUrl: "https://user:password@evil.test/v1" },
      signal(),
    ),
  ).rejects.toThrow("Base URL");
  const controller = new AbortController();
  fetchMock.mockImplementation(async () => {
    controller.abort();
    return reply({ data: [{ id: "late" }] });
  });
  await expect(listModels(settings, controller.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
});
it("bounds provider response bytes and honors abort before fetch", async () => {
  fetchMock.mockResolvedValue(reply({ data: "x".repeat(2 * 1024 * 1024) }));
  await expect(listModels(settings, signal())).rejects.toThrow("too large");
  fetchMock.mockClear();
  const c = new AbortController();
  c.abort();
  await expect(testConnection(settings, c.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
