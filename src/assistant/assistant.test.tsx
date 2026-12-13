import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WarningsHiddenContext } from "../challenges/hiding";
import { newDesign } from "../design/schema";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { strayEnglish } from "../i18n/testing";
import type { Lang } from "../i18n/lang";
import Answer from "./Answer";
import AssistantPanel from "./AssistantPanel";
import { AI_KEY } from "./storage";

const KEY = "test-key-not-real";
const enc = new TextEncoder();
const anth = (...texts: string[]) =>
  texts
    .map((t) => `data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: t } })}\n\n`)
    .join("") + `data: {"type":"message_stop"}\n\n`;

function bodyOf(s: string): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(s));
      c.close();
    },
  });
}
/** A stream the test feeds by hand. */
function manual() {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return { body, push: (s: string) => ctl.enqueue(enc.encode(s)), end: () => { try { ctl.close(); } catch { /* reader already cancelled */ } } };
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(lang: Lang = "en", onClose = vi.fn()) {
  const design = newDesign("Car");
  const r = render(<AssistantPanel design={design} lang={lang} onClose={onClose} />);
  return { ...r, onClose, design };
}
async function setup(user: ReturnType<typeof userEvent.setup>, lang: Lang = "en") {
  const name = lang === "en" ? /^key$/i : /密钥/;
  await user.type(screen.getByLabelText(name), KEY);
  await user.click(screen.getByRole("button", { name: lang === "en" ? "Start" : "开始" }));
}
async function ask(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByRole("textbox", { name: /ask about your design/i }), text);
  await user.click(screen.getByRole("button", { name: "Send" }));
}

describe("setup", () => {
  it("disables Start until key, model and a valid URL are set", async () => {
    const user = userEvent.setup();
    open();
    const start = screen.getByRole("button", { name: "Start" });
    expect(start).toBeDisabled();
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    expect(start).toBeEnabled(); // Claude preset has a model
    await user.clear(screen.getByLabelText(/^model$/i));
    expect(start).toBeDisabled();
    await user.type(screen.getByLabelText(/^model$/i), "m");
    expect(start).toBeEnabled();
    await user.selectOptions(screen.getByLabelText(/^provider$/i), "custom");
    expect(screen.getByLabelText(/^key$/i)).toHaveValue(""); // a new service clears the key
    await user.type(screen.getByLabelText(/^model$/i), "m");
    await user.type(screen.getByLabelText(/base url/i), "http://example.com/v1");
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    expect(start).toBeDisabled(); // http off localhost
    await user.clear(screen.getByLabelText(/base url/i));
    await user.type(screen.getByLabelText(/base url/i), "https://example.com/v1");
    await user.type(screen.getByLabelText(/^key$/i), KEY); // a new host cleared it
    expect(start).toBeEnabled();
  });
  it("shows the privacy note with the provider's name, remember off, key hidden", () => {
    open();
    expect(screen.getByText(/sent to Claude using your key\. Vizio has no server/)).toBeInTheDocument();
    expect(screen.getByLabelText(/remember on this device/i)).not.toBeChecked();
    const key = screen.getByLabelText(/^key$/i);
    expect(key).toHaveAttribute("type", "password");
    expect(key).toHaveAttribute("autocomplete", "off");
  });
  it("localizes Ollama and Custom presets", () => {
    open();
    expect(screen.getByRole("option", { name: "Ollama on this computer" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Custom" })).toBeInTheDocument();
  });
  it("stores the key only after the opt-in, and Forget key clears it", async () => {
    const user = userEvent.setup();
    open();
    await setup(user);
    expect(localStorage.getItem(AI_KEY)).toBeNull();
    cleanup();
    open();
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    await user.click(screen.getByLabelText(/remember on this device/i));
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(localStorage.getItem(AI_KEY)).toContain(KEY);
    await user.click(screen.getByRole("button", { name: "Assistant settings" }));
    await user.click(screen.getByRole("button", { name: "Forget key" }));
    expect(localStorage.getItem(AI_KEY)).toBeNull();
    expect(screen.getByLabelText(/^key$/i)).toHaveValue("");
    expect(screen.getByLabelText(/remember on this device/i)).not.toBeChecked();
  });
});

describe("chat", () => {
  it("waits while a challenge hides the warnings: no box to ask in, nothing sent, and it says why in both languages (R183)", async () => {
    for (const lang of ["en", "zh"] as const) {
      const user = userEvent.setup();
      const design = newDesign("Ping");
      const r = render(
        <WarningsHiddenContext.Provider value>
          <AssistantPanel design={design} lang={lang} onClose={vi.fn()} ask={{ n: 1, text: "What is wrong with my wiring?" }} />
        </WarningsHiddenContext.Provider>,
      );
      await setup(user, lang);
      const note = document.querySelector("[data-assistant-paused]")!;
      expect(note).toHaveTextContent(CHALLENGE_LEAD[lang].assistantOff);
      if (lang === "zh") expect(strayEnglish(note.textContent!)).toEqual([]);
      expect(document.querySelector(".assistant-composer")).toBeNull();
      expect(document.querySelector(".assistant-edit-toggle")).toBeNull();
      // A question handed in from outside is not sent either.
      expect(fetchMock).not.toHaveBeenCalled();
      // The warnings are back (the second hint, or the challenge stopped): so is the box.
      r.rerender(
        <WarningsHiddenContext.Provider value={false}>
          <AssistantPanel design={design} lang={lang} onClose={vi.fn()} />
        </WarningsHiddenContext.Provider>,
      );
      expect(document.querySelector("[data-assistant-paused]")).toBeNull();
      expect(document.querySelector(".assistant-composer")).not.toBeNull();
      cleanup();
      localStorage.clear();
    }
  });

  it("fetches nothing before Send", async () => {
    const user = userEvent.setup();
    open();
    await setup(user);
    await user.type(screen.getByRole("textbox", { name: /ask about your design/i }), "hi");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("shows starters, streams an answer with Thinking first, key only in headers", async () => {
    const user = userEvent.setup();
    const m = manual();
    fetchMock.mockResolvedValue(new Response(m.body, { status: 200 }));
    open();
    await setup(user);
    for (const s of ["Explain my warnings", "Check my wiring", "What should I wire next?"])
      expect(screen.getByRole("button", { name: s })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Explain my warnings" }));
    expect(await screen.findByText("Thinking…")).toBeInTheDocument();
    await act(async () => m.push(anth("Hel", "lo ")));
    await waitFor(() => expect(screen.queryByText("Thinking…")).toBeNull());
    expect(screen.getByText(/Hello/)).toBeInTheDocument();
    await act(async () => m.end());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).not.toContain(KEY);
    expect(JSON.stringify((init as RequestInit).body)).not.toContain(KEY);
    expect(((init as RequestInit).headers as Record<string, string>)["x-api-key"]).toBe(KEY);
    expect(screen.queryByRole("button", { name: "Explain my warnings" })).toBeNull();
  });
  it("Enter sends, Shift+Enter makes a new line", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => new Response(bodyOf(anth("ok")), { status: 200 }));
    open();
    await setup(user);
    const box = screen.getByRole("textbox", { name: /ask about your design/i });
    await user.type(box, "a{Shift>}{Enter}{/Shift}b");
    expect(box).toHaveValue("a\nb");
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(box, "{Enter}");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.messages.at(-1)).toEqual({ role: "user", content: "a\nb" });
  });
  it("Stop aborts the request and keeps the partial answer", async () => {
    const user = userEvent.setup();
    const m = manual();
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      signal = init.signal as AbortSignal;
      return new Response(m.body, { status: 200 });
    });
    open();
    await setup(user);
    await ask(user, "q");
    await act(async () => m.push(anth("part").replace(/data: \{"type":"message_stop"\}\n\n/, "")));
    await screen.findByText("part");
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(signal?.aborted).toBe(true);
    expect(screen.getByText("part")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("New chat clears the conversation", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => new Response(bodyOf(anth("answer one")), { status: 200 }));
    open();
    await setup(user);
    await ask(user, "first question");
    await screen.findByText("answer one");
    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(screen.queryByText("answer one")).toBeNull();
    expect(screen.queryByText("first question")).toBeNull();
    expect(screen.getByRole("button", { name: "Check my wiring" })).toBeInTheDocument();
  });
  it("adds the cut-off note", async () => {
    const user = userEvent.setup();
    const sse =
      anth("long").replace('data: {"type":"message_stop"}', `data: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "max_tokens" } })}\n\ndata: {"type":"message_stop"}`);
    fetchMock.mockResolvedValue(new Response(bodyOf(sse), { status: 200 }));
    open();
    await setup(user);
    await ask(user, "q");
    expect(await screen.findByText("(The answer was cut off.)")).toBeInTheDocument();
  });
  it("announces a finished answer once, not per chunk", async () => {
    const user = userEvent.setup();
    const m = manual();
    fetchMock.mockResolvedValue(new Response(m.body, { status: 200 }));
    open();
    await setup(user);
    const live = () => document.querySelector('[aria-live="polite"]')!;
    await ask(user, "q");
    await act(async () => m.push(anth("a", "b").replace(/data: \{"type":"message_stop"\}\n\n/, "")));
    await screen.findByText("ab");
    expect(live().textContent).toBe("");
    await act(async () => {
      m.push(`data: {"type":"message_stop"}\n\n`);
      m.end();
    });
    await waitFor(() => expect(live().textContent).toBe("Answer ready."));
  });
  it("resets the chat when another design opens", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => new Response(bodyOf(anth("old answer")), { status: 200 }));
    const { rerender, onClose } = open();
    await setup(user);
    await ask(user, "q");
    await screen.findByText("old answer");
    rerender(<AssistantPanel design={newDesign("Other")} lang="en" onClose={onClose} />);
    expect(screen.queryByText("old answer")).toBeNull();
  });
});

describe("history hygiene", () => {
  const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string).messages as { role: string; content: string }[]);
  it("Stop before any text, then Send: no empty message goes out", async () => {
    const user = userEvent.setup();
    const m = manual();
    fetchMock.mockResolvedValueOnce(new Response(m.body, { status: 200 }));
    open();
    await setup(user);
    await ask(user, "first");
    await user.click(await screen.findByRole("button", { name: "Stop" }));
    fetchMock.mockImplementation(async () => new Response(bodyOf(anth("ok")), { status: 200 }));
    await ask(user, "second");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const msgs = bodies()[1]!;
    expect(msgs.every((x) => x.content !== "")).toBe(true);
    expect(msgs.map((x) => x.role)).toEqual(["user"]);
    expect(msgs[0]!.content).toBe("second");
  });
  it("a failed send then a retry sends one user message", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    open();
    await setup(user);
    await ask(user, "one");
    await screen.findByRole("alert");
    fetchMock.mockImplementation(async () => new Response(bodyOf(anth("ok")), { status: 200 }));
    await ask(user, "two");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(bodies()[1]).toEqual([{ role: "user", content: "two" }]);
  });
  it("a thrown failure ends the busy state", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response("{}", { status: 401 }));
    open();
    await setup(user);
    await ask(user, "q");
    await screen.findByRole("alert");
    expect(screen.queryByText("Thinking…")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    await user.type(screen.getByRole("textbox", { name: /ask about your design/i }), "again");
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });
  it("New chat focuses the composer", async () => {
    const user = userEvent.setup();
    open();
    await setup(user);
    screen.getByRole("button", { name: "Check my wiring" }).focus();
    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(screen.getByRole("textbox", { name: /ask about your design/i })).toHaveFocus();
  });
});

describe("Ollama", () => {
  it("shows the origins note in both languages and needs no key", async () => {
    const user = userEvent.setup();
    open();
    const note = "Start Ollama with OLLAMA_ORIGINS=https://vizio.bionicloud.net so this page can reach it.";
    expect(screen.queryByText(note)).toBeNull();
    await user.selectOptions(screen.getByLabelText(/^provider$/i), "ollama");
    expect(screen.getByText(note)).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start" });
    expect(start).toBeDisabled(); // no model yet
    await user.type(screen.getByLabelText(/^model$/i), "llama3");
    expect(start).toBeEnabled(); // no key needed
    fetchMock.mockImplementation(async () => new Response(bodyOf(`data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n\n`), { status: 200 }));
    await user.click(start);
    await ask(user, "q");
    await screen.findByText("hi");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://localhost:11434/v1/chat/completions");
    expect((init as RequestInit).headers).toEqual({ "content-type": "application/json" });
    cleanup();
    open("zh");
    await user.selectOptions(screen.getByLabelText(/服务商/), "ollama");
    expect(screen.getByText(/OLLAMA_ORIGINS=https:\/\/vizio\.bionicloud\.net/)).toBeInTheDocument();
    expect(screen.queryByText(note)).toBeNull();
  });
});

describe("model suggestions", () => {
  it("offers the spec's Claude models", () => {
    open();
    const opts = [...document.querySelectorAll("#assistant-models option")].map((o) => o.getAttribute("value"));
    expect(opts).toEqual(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5", "claude-fable-5-1"]);
    expect(screen.getByLabelText(/^model$/i)).toHaveValue("claude-sonnet-5-5");
  });
});

describe("key across presets", () => {
  it("clears the key when the base URL moves to another host, keeps it on the same host", async () => {
    const user = userEvent.setup();
    open();
    await user.selectOptions(screen.getByLabelText(/^provider$/i), "deepseek");
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    const url = screen.getByLabelText(/base url/i);
    await user.type(url, "/v2"); // same host
    expect(screen.getByLabelText(/^key$/i)).toHaveValue(KEY);
    await user.clear(url);
    await user.type(url, "https://evil.example/v1");
    expect(screen.getByLabelText(/^key$/i)).toHaveValue("");
  });
  it("keeps the key for the same host and clears it for another", async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    await user.selectOptions(screen.getByLabelText(/^provider$/i), "openai");
    expect(screen.getByLabelText(/^key$/i)).toHaveValue("");
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    await user.selectOptions(screen.getByLabelText(/^provider$/i), "claude");
    expect(screen.getByLabelText(/^key$/i)).toHaveValue("");
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    await user.selectOptions(screen.getByLabelText(/^provider$/i), "claude");
    expect(screen.getByLabelText(/^key$/i)).toHaveValue(KEY);
  });
});

describe("errors", () => {
  async function failWith(res: () => Promise<Response>) {
    const user = userEvent.setup();
    fetchMock.mockImplementation(res);
    open();
    await setup(user);
    await ask(user, "q");
    return screen.findByRole("alert");
  }
  it("TypeError: couldn't reach", async () => {
    expect((await failWith(() => Promise.reject(new TypeError("Failed to fetch")))).textContent).toMatch(
      /^Your browser couldn't reach Claude\./,
    );
  });
  it("401", async () => {
    expect((await failWith(async () => new Response("{}", { status: 401 }))).textContent).toBe("Claude didn't accept the key.");
  });
  it("429", async () => {
    expect((await failWith(async () => new Response("{}", { status: 429 }))).textContent).toBe(
      "Claude says too many requests. Wait a moment and try again.",
    );
  });
  it("500 with the provider's message, never the key", async () => {
    const el = await failWith(async () => new Response(JSON.stringify({ error: { message: `boom ${KEY}` } }), { status: 500 }));
    expect(el.textContent).toContain("500");
    expect(el.textContent).toContain("boom");
    expect(el.textContent).not.toContain(KEY);
  });
  it("keeps partial text when an error event arrives", async () => {
    const user = userEvent.setup();
    const sse = anth("partial").replace(/data: \{"type":"message_stop"\}\n\n/, "") + `data: ${JSON.stringify({ type: "error", error: { message: "dropped" } })}\n\n`;
    fetchMock.mockResolvedValue(new Response(bodyOf(sse), { status: 200 }));
    open();
    await setup(user);
    await ask(user, "q");
    expect((await screen.findByRole("alert")).textContent).toContain("dropped");
    expect(screen.getByText("partial")).toBeInTheDocument();
  });
  it("a connection that drops mid-stream says unreachable, in both languages", async () => {
    const drop = async () => {
      const rs = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode(anth("partial").replace(/data: \{"type":"message_stop"\}\n\n/, "")));
        },
        pull() {
          throw new TypeError("network error");
        },
      });
      return new Response(rs, { status: 200 });
    };
    const el = await failWith(drop);
    expect(el.textContent).toMatch(/^Your browser couldn't reach Claude\./);
    expect(el.textContent).not.toContain("reported an error");
    expect(screen.getByText("partial")).toBeInTheDocument();
    cleanup();
    const user = userEvent.setup();
    open("zh");
    await setup(user, "zh");
    await user.type(screen.getByRole("textbox", { name: /询问你的设计/ }), "q");
    await user.click(screen.getByRole("button", { name: "发送" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/无法连接 Claude/);
  });
  it("a mid-stream error event", async () => {
    const sse = `data: ${JSON.stringify({ type: "error", error: { message: "overloaded" } })}\n\n`;
    expect((await failWith(async () => new Response(bodyOf(sse), { status: 200 }))).textContent).toContain("overloaded");
  });
});

describe("Answer", () => {
  it("renders bold, code, code blocks and lists", () => {
    const { container } = render(
      <Answer text={"Use **GND** and `GP2`.\n\n- one\n- two\n\n1. first\n2. second\n\n```\nline a\nline b\n```"} />,
    );
    expect(container.querySelector("strong")?.textContent).toBe("GND");
    expect(container.querySelector("p code")?.textContent).toBe("GP2");
    expect(container.querySelectorAll("ul li")).toHaveLength(2);
    expect(container.querySelectorAll("ol li")).toHaveLength(2);
    expect(container.querySelector("pre code")?.textContent).toBe("line a\nline b");
  });
  it("shows scripts, images and links as text", () => {
    const text = `<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1)) ![i](http://e/x.png)`;
    const { container } = render(<Answer text={text} />);
    expect(container.querySelector("script, img, a")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(container.textContent).toContain("[x](javascript:alert(1))");
  });
  it("copes with an unfinished code fence while streaming", () => {
    const { container } = render(<Answer text={"```\nhalf"} />);
    expect(container.querySelector("pre code")?.textContent).toBe("half");
  });
});

describe("accessibility", () => {
  it("is a labelled region and focuses the composer once in chat", async () => {
    const user = userEvent.setup();
    open();
    expect(screen.getByRole("region", { name: "Assistant" })).toBeInTheDocument();
    await setup(user);
    expect(screen.getByRole("textbox", { name: /ask about your design/i })).toHaveFocus();
  });
  it("opens with the composer focused when a key is remembered", () => {
    localStorage.setItem(
      AI_KEY,
      JSON.stringify({ settings: { preset: "claude", kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "m" }, key: KEY }),
    );
    open();
    expect(screen.getByRole("textbox", { name: /ask about your design/i })).toHaveFocus();
  });
  it("Escape closes only when focus is inside", async () => {
    const { onClose } = open();
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    fireEvent.keyDown(outside, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    const onWindow = vi.fn();
    window.addEventListener("keydown", onWindow);
    const notCancelled = fireEvent.keyDown(screen.getByLabelText(/^key$/i), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notCancelled).toBe(false); // preventDefault
    expect(onWindow).not.toHaveBeenCalled(); // the diagram's window listener never sees it
    window.removeEventListener("keydown", onWindow);
    outside.remove();
  });
});

const spaced = (el: Element) => [...el.querySelectorAll("*")].map((n) => (n.children.length ? "" : n.textContent)).join(" ");

describe("Chinese", () => {
  it("uses Chinese labels with no stray English", async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValue(new TypeError("x"));
    const { container } = open("zh");
    const extra = ["Claude", "Qwen", "Kimi", "DeepSeek", "OpenAI", "OpenRouter", "Ollama", "GLM", "sonnet", "claude", "https", "http"];
    expect(screen.getByRole("region", { name: "助手" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "自定义" })).toBeInTheDocument();
    expect(screen.getByText(/Vizio 没有服务器/)).toBeInTheDocument();
    expect(strayEnglish(spaced(container), extra)).toEqual([]);
    await setup(user, "zh");
    expect(screen.getByRole("button", { name: "解释我的警告" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "检查我的接线" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/无法连接 Claude/);
    expect(strayEnglish(spaced(container), extra)).toEqual([]);
  });
});
