import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSettings } from "../ai/settings";
import { AssistantSettings } from "./AssistantSettings";
beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
it("exposes all presets, manual IDs, regional bases, remember/forget and honest untested state", () => {
  const store = createSettings(localStorage),
    close = vi.fn();
  render(<AssistantSettings store={store} onClose={close} />);
  expect(
    screen.getByLabelText("Provider").querySelectorAll("option"),
  ).toHaveLength(16);
  fireEvent.change(screen.getByLabelText("Provider"), {
    target: { value: "minimax" },
  });
  expect(screen.getByLabelText("Base URL")).toHaveValue(
    "https://api.minimax.io/v1",
  );
  expect(
    document.querySelector('option[value="https://api.minimax.cn/v1"]'),
  ).not.toBeNull();
  fireEvent.change(screen.getByLabelText("Model"), {
    target: { value: "manual-model" },
  });
  fireEvent.change(screen.getByLabelText("API key"), {
    target: { value: "fake-session-key" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("Untested");
  expect(JSON.stringify(localStorage)).not.toContain("fake-session-key");
  fireEvent.click(screen.getByLabelText("Remember the key on this device"));
  expect(JSON.stringify(localStorage)).toContain("fake-session-key");
  fireEvent.click(screen.getByRole("button", { name: "Save connection" }));
  expect(close).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByLabelText("Provider"), {
    target: { value: "minimax-token" },
  });
  expect(screen.getByLabelText("API key")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Provider"), {
    target: { value: "minimax" },
  });
  expect(screen.getByLabelText("API key")).toHaveValue("fake-session-key");
  fireEvent.click(screen.getByRole("button", { name: "Forget key" }));
  expect(store.getKey()).toBe("");
  expect(JSON.stringify(localStorage)).not.toContain("fake-session-key");
});
it("lists models and only a completed tool probe marks ready; text-only stays distinct", async () => {
  const store = createSettings(null);
  store.set({ model: "mine" });
  store.setKey("fake-key", false);
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(response({ data: [{ id: "discovered-model" }] }))
    .mockResolvedValueOnce(
      response({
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
      }),
    )
    .mockResolvedValueOnce(
      response({
        choices: [{ finish_reason: "stop", message: { content: "Pong" } }],
      }),
    );
  vi.stubGlobal("fetch", fetchMock);
  render(<AssistantSettings store={store} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "List models" }));
  await waitFor(() =>
    expect(
      document.querySelector('option[value="discovered-model"]'),
    ).not.toBeNull(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
  await waitFor(() => expect(store.get().tools).toBe(true));
  expect(screen.getByRole("status")).toHaveTextContent("Ready");
  fireEvent.change(screen.getByLabelText("Model"), {
    target: { value: "text-model" },
  });
  expect(store.get().tools).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
  await waitFor(() => expect(store.get().tools).toBe(false));
  expect(screen.getByRole("status")).toHaveTextContent("Text only");
  expect(screen.getByRole("status")).not.toHaveTextContent("Ready");
});
it.each(["List models", "Test connection"])(
  "ignores a late %s result after a provider change",
  async (action) => {
    let resolve!: (r: Response) => void;
    const pending = new Promise<Response>((r) => (resolve = r)),
      fetchMock = vi.fn((_url: string, _init: RequestInit) => pending);
    vi.stubGlobal("fetch", fetchMock);
    const store = createSettings(null);
    store.set({ provider: "openrouter", model: "mine" });
    store.setKey("fake-key-a", false);
    render(<AssistantSettings store={store} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: action }));
    fireEvent.change(screen.getByLabelText("Provider"), {
      target: { value: "groq" },
    });
    await act(async () => {
      resolve(
        response(
          action === "List models"
            ? { data: [{ id: "from-old-provider" }] }
            : {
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
              },
        ),
      );
      await pending;
    });
    expect(screen.getByLabelText("Provider")).toHaveValue("groq");
    expect(store.getKey()).toBe("");
    expect(store.get().tools).toBeNull();
    expect(
      document.querySelector('option[value="from-old-provider"]'),
    ).toBeNull();
    expect(fetchMock.mock.calls[0][1].signal!.aborted).toBe(true);
  },
);
it("blocks incomplete setup and never displays or stores a credential echoed by a failure", async () => {
  const store = createSettings(localStorage);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockRejectedValue(new Error("echo fake-secret")),
  );
  render(<AssistantSettings store={store} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("model ID");
  fireEvent.change(screen.getByLabelText("Model"), {
    target: { value: "mine" },
  });
  fireEvent.change(screen.getByLabelText("API key"), {
    target: { value: "fake-secret" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("[API key removed]"),
  );
  expect(screen.getByRole("alert")).not.toHaveTextContent("fake-secret");
  expect(JSON.stringify(localStorage)).not.toContain("fake-secret");
});
