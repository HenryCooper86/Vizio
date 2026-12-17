// The assistant's floating card (R213): setup, the thread, sources, usage,
// saved conversations, single-shot, errors, the card's own moves, and Chinese.
// The editing side (preview, direct apply, Fix) is in edit.test.tsx.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WarningsHiddenContext } from "../challenges/hiding";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { LangProvider } from "../i18n/LangProvider";
import type { Lang } from "../i18n/lang";
import { strayEnglish } from "../i18n/testing";
import Answer from "./Answer";
import AssistantPanel from "./AssistantPanel";
import { AI_KEY, SETTINGS_KEY, defaultSettings, saveKey, saveSettings } from "./settings";
import { PANEL_KEY } from "./useFloating";

// A prompt that fails to build, on request: the request must end, not hang busy.
const boom = vi.hoisted(() => ({ on: false }));
vi.mock("./prompt", async (orig) => {
  const m = await orig<typeof import("./prompt")>();
  return {
    ...m,
    dynamicSystem: (...a: Parameters<typeof m.dynamicSystem>) => {
      if (boom.on) throw new Error("prompt broke");
      return m.dynamicSystem(...a);
    },
  };
});

const KEY = "test-key-not-real";
const enc = new TextEncoder();
const ev = (o: unknown) => `data: ${typeof o === "string" ? o : JSON.stringify(o)}\n\n`;
const stream = (s: string, status = 200) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(s));
        c.close();
      },
    }),
    { status },
  );
/** A Claude reply in words, with its usage. */
const words = (text: string, u = { input: 1200, output: 40, cached: 800 }) =>
  stream(
    ev({ type: "message_start", message: { usage: { input_tokens: u.input, output_tokens: 1, cache_read_input_tokens: u.cached } } }) +
      ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }) +
      ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }) +
      ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: u.output } }) +
      ev({ type: "message_stop" }),
  );
const toolCall = (name: string, input: unknown) =>
  stream(
    ev({ type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name, input: {} } }) +
      ev({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(input) } }) +
      ev({ type: "message_delta", delta: { stop_reason: "tool_use" } }) +
      ev({ type: "message_stop" }),
  );
/** A stream the test feeds by hand. */
function manual() {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return {
    response: new Response(body, { status: 200 }),
    push: (s: string) => ctl.enqueue(enc.encode(s)),
    end: () => {
      try {
        ctl.close();
      } catch {
        /* reader already cancelled */
      }
    },
  };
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
  boom.on = false;
});

type Extra = Partial<Parameters<typeof AssistantPanel>[0]>;
function show(design: Design = newDesign("Car"), lang: Lang = "en", extra: Extra = {}) {
  const onClose = vi.fn();
  const ui = (d: Design, more: Extra = {}) => (
    <LangProvider initial={lang}>
      <AssistantPanel design={d} lang={lang} onClose={onClose} {...extra} {...more} />
    </LangProvider>
  );
  const r = render(ui(design));
  return { ...r, onClose, design, again: (d: Design, more: Extra = {}) => r.rerender(ui(d, more)) };
}
/** Settings already saved, with the key remembered: the card opens on the chat. */
function remembered(over: Partial<ReturnType<typeof defaultSettings>> = {}) {
  saveSettings({ ...defaultSettings(), remember: true, ...over });
  saveKey("api.anthropic.com", KEY);
}
const box = () => screen.getByRole("textbox", { name: "Message the assistant" });
async function say(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(box(), text);
  await user.click(screen.getByRole("button", { name: "Send" }));
}
const body = (n: number) => JSON.parse(fetchMock.mock.calls[n]![1].body as string);

describe("setup", () => {
  it("opens on the settings, keeps the key hidden and unremembered, and says where the data goes", async () => {
    const user = userEvent.setup();
    show();
    expect(document.querySelector("[data-assistant-status]")).toHaveAttribute("data-state", "unset");
    const key = screen.getByLabelText("Key");
    expect(key).toHaveAttribute("type", "password");
    expect(key).toHaveAttribute("autocomplete", "off");
    await user.click(screen.getByRole("button", { name: "Show key" }));
    expect(key).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Remember on this device")).not.toBeChecked();
    expect(screen.getByText(/sent to Claude with your key\. Vizio has no server/)).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Ollama on this computer" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Message the assistant" })).toBeNull();
  });

  it("Save keeps the settings; the key is stored only with Remember, and Forget key clears it", async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByLabelText("Key"), KEY);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(box()).toBeInTheDocument();
    expect(localStorage.getItem(SETTINGS_KEY)).toContain("claude");
    expect(localStorage.getItem(SETTINGS_KEY)).not.toContain(KEY);
    expect(localStorage.getItem(AI_KEY)).toBeNull();
    expect(document.querySelector("[data-assistant-status]")).toHaveAttribute("data-state", "untested");
    await user.click(screen.getByRole("button", { name: "Assistant settings" }));
    await user.click(screen.getByLabelText("Remember on this device"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(localStorage.getItem(AI_KEY)).toContain(KEY);
    await user.click(screen.getByRole("button", { name: "Assistant settings" }));
    await user.click(screen.getByRole("button", { name: "Forget key" }));
    expect(localStorage.getItem(AI_KEY)).toBeNull();
    expect(screen.getByLabelText("Key")).toHaveValue("");
    expect(screen.getByText("Key forgotten.")).toBeInTheDocument();
  });

  it("a key typed for one host is cleared when the address moves to another", async () => {
    const user = userEvent.setup();
    show();
    await user.selectOptions(screen.getByLabelText("Provider"), "custom");
    await user.type(screen.getByLabelText("Base URL"), "https://one.example/v1");
    await user.type(screen.getByLabelText("Key"), KEY);
    await user.clear(screen.getByLabelText("Base URL"));
    await user.type(screen.getByLabelText("Base URL"), "https://two.example/v1");
    expect(screen.getByLabelText("Key")).toHaveValue("");
  });

  it("Test connection says whether the model calls tools; saved, the status line says Ready or Single-shot", async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByLabelText("Key"), KEY);
    fetchMock.mockResolvedValueOnce(toolCall("ping", {}));
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByText("Connected. This model calls tools.")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]![1].headers["x-api-key"]).toBe(KEY);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(document.querySelector("[data-assistant-status]")).toHaveAttribute("data-state", "ready");
    await user.click(screen.getByRole("button", { name: "Assistant settings" }));
    fetchMock.mockResolvedValueOnce(words("pong"));
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByText(/can't call tools, so the assistant will answer in one plan/)).toBeInTheDocument();
    expect(document.querySelector("[data-assistant-status]")).toHaveAttribute("data-state", "single");
  });

  it("List models fills the model suggestions; a failure says so without the key", async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByLabelText("Key"), KEY);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "claude-b" }, { id: "claude-a" }] }), { status: 200 }));
    await user.click(screen.getByRole("button", { name: "List models" }));
    expect(await screen.findByText("2 models listed; pick one in the Model field.")).toBeInTheDocument();
    const list = document.getElementById(screen.getByLabelText("Model").getAttribute("list")!)!;
    expect([...list.querySelectorAll("option")].map((o) => o.value)).toEqual(["claude-a", "claude-b"]);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: `bad ${KEY}` } }), { status: 500 }));
    await user.click(screen.getByRole("button", { name: "List models" }));
    const fail = await screen.findByText(/Could not list models/);
    expect(fail.textContent).not.toContain(KEY);
  });

  it("Ollama needs no key, and says how to let this page reach it, in both languages", async () => {
    for (const lang of ["en", "zh"] as const) {
      const user = userEvent.setup();
      show(newDesign("Car"), lang);
      await user.selectOptions(screen.getByLabelText(lang === "en" ? "Provider" : "服务商"), "ollama");
      expect(screen.getByLabelText(lang === "en" ? "Key" : "密钥")).toBeDisabled();
      expect(document.querySelector(".assistant-settings")).toHaveTextContent("OLLAMA_ORIGINS=https://vizio.bionicloud.net");
      cleanup();
    }
  });
});

describe("the thread", () => {
  it("shows the intro and the eight cards on an empty thread; fetches nothing before Send", () => {
    remembered();
    show();
    expect(screen.getByText(ASSISTANT_PANEL.en.intro)).toBeInTheDocument();
    expect([...document.querySelectorAll("[data-assistant-action]")].map((b) => b.getAttribute("data-assistant-action"))).toEqual([
      "build", "fix", "review", "wire", "power", "part", "code", "explain",
    ]);
    expect(box()).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends, streams the answer as text, and the key goes only into the headers", async () => {
    remembered();
    const user = userEvent.setup();
    const m = manual();
    fetchMock.mockResolvedValueOnce(m.response);
    show();
    await say(user, "what is this?");
    expect(document.querySelector("[data-assistant-msg=user]")).toHaveTextContent("what is this?");
    expect(document.querySelector("[data-assistant-panel]")).toHaveAttribute("data-busy");
    expect(screen.getByRole("img", { name: "Thinking" })).toBeInTheDocument();
    act(() => m.push(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "A **car**" } })));
    await waitFor(() => expect(screen.getByText("car").tagName).toBe("STRONG"));
    act(() => {
      m.push(ev({ type: "message_stop" }));
      m.end();
    });
    await waitFor(() => expect(document.querySelector("[data-assistant-panel]")).not.toHaveAttribute("data-busy"));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.headers["x-api-key"]).toBe(KEY);
    expect(init.body as string).not.toContain(KEY);
    expect(body(0).messages.at(-1)).toEqual({ role: "user", content: "what is this?" });
    expect(document.querySelector("[data-assistant-action]")).toBeNull();
  });

  it("Enter sends, Shift+Enter makes a new line", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(words("ok"));
    show();
    await user.type(box(), "one{Shift>}{Enter}{/Shift}two");
    expect(box()).toHaveValue("one\ntwo");
    await user.type(box(), "{Enter}");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(body(0).messages.at(-1).content).toBe("one\ntwo");
  });

  it("each tool step is a line in one activity block, before the reply's words", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(toolCall("run_checks", {})).mockResolvedValueOnce(words("All clear."));
    show();
    await say(user, "check it");
    await screen.findByText("All clear.");
    const steps = document.querySelectorAll("[data-assistant-steps] .assistant-status");
    expect(steps).toHaveLength(1);
    const thread = document.querySelector(".assistant-thread")!;
    expect(thread.innerHTML.indexOf("data-assistant-steps")).toBeLessThan(thread.innerHTML.indexOf("All clear."));
  });

  it("Stop ends the request, keeps the words so far and says it stopped", async () => {
    remembered();
    const user = userEvent.setup();
    const m = manual();
    fetchMock.mockImplementationOnce((_u: string, init: RequestInit) => {
      init.signal!.addEventListener("abort", () => m.end());
      return Promise.resolve(m.response);
    });
    show();
    await say(user, "long one");
    act(() => m.push(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Partial" } })));
    await screen.findByText("Partial");
    await user.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(document.querySelector("[data-assistant-note]")).toHaveTextContent("(Stopped.)"));
    expect(screen.getByText("Partial")).toBeInTheDocument();
    expect(box()).toBeEnabled();
  });

  it("New thread clears the thread and keeps the old one in the history", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("First answer."));
    show();
    await say(user, "first question");
    await screen.findByText("First answer.");
    await user.click(screen.getByRole("button", { name: "New thread" }));
    expect(screen.queryByText("First answer.")).toBeNull();
    expect(box()).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Conversation history" }));
    expect(document.querySelectorAll("[data-conversation-row]")).toHaveLength(1);
    expect(document.querySelector("[data-conversation-row]")).toHaveTextContent("first question");
  });

  it("the usage line gives the last request and the thread, priced for Claude as an estimate", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("one")).mockResolvedValueOnce(words("two"));
    show();
    await say(user, "a");
    await screen.findByText("one");
    expect(document.querySelector("[data-assistant-usage]")).toHaveTextContent(/^last: 1,200 in · 40 out · 800 cached · ≈ \$[\d.]+ \(estimate\) · thread: 1,200 in/);
    await say(user, "b");
    await screen.findByText("two");
    expect(document.querySelector("[data-assistant-usage]")).toHaveTextContent(/thread: 2,400 in · 80 out · 1,600 cached/);
  });

  it("a card fills the box or sends with its skill; Fix with no warnings says so", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("Explained."));
    show();
    await user.click(document.querySelector<HTMLElement>("[data-assistant-action=fix]")!);
    expect(document.querySelector(".assistant-card-note")).toHaveTextContent("Your design has no warnings to fix.");
    await user.click(document.querySelector<HTMLElement>("[data-assistant-action=build]")!);
    expect(box()).toHaveValue("Build this for me: ");
    await user.clear(box());
    await user.click(document.querySelector<HTMLElement>("[data-assistant-action=explain]")!);
    await screen.findByText("Explained.");
    expect(body(0).messages.at(-1).content).toBe(ASSISTANT_PANEL.en.prompts.explain);
    expect(JSON.stringify(body(0).system)).toContain("Skill: Explain my design");
  });

  it("attached documents go with the request, and the message names them with what was used", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("Read it."));
    show();
    fireEvent.change(screen.getByLabelText("Choose files to attach"), { target: { files: [new File(["SERVO PINOUT"], "servo.md", { type: "text/plain" })] } });
    await screen.findByText("servo.md");
    await say(user, "use the file");
    await screen.findByText("Read it.");
    const last = body(0).messages.at(-1);
    expect(JSON.stringify(last.content)).toContain("SERVO PINOUT");
    expect(document.querySelector("[data-assistant-msg=user]")).toHaveTextContent("Sources: servo.md (12/12 characters)");
    // A new thread starts with no sources.
    await user.click(screen.getByRole("button", { name: "New thread" }));
    expect(screen.queryByText("servo.md")).toBeNull();
  });

  it("waits while a challenge hides the warnings: no box, nothing sent, and it says why in both languages (R183)", async () => {
    for (const lang of ["en", "zh"] as const) {
      remembered();
      const design = newDesign("Ping");
      const r = render(
        <LangProvider initial={lang}>
          <WarningsHiddenContext.Provider value>
            <AssistantPanel design={design} lang={lang} onClose={vi.fn()} request={{ n: 1, text: "What is wrong?" }} />
          </WarningsHiddenContext.Provider>
        </LangProvider>,
      );
      const note = document.querySelector("[data-assistant-paused]")!;
      expect(note).toHaveTextContent(CHALLENGE_LEAD[lang].assistantOff);
      if (lang === "zh") expect(strayEnglish(note.textContent!)).toEqual([]);
      expect(document.querySelector(".assistant-composer")).toBeNull();
      expect(document.querySelector("[data-assistant-action]")).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
      r.rerender(
        <LangProvider initial={lang}>
          <WarningsHiddenContext.Provider value={false}>
            <AssistantPanel design={design} lang={lang} onClose={vi.fn()} />
          </WarningsHiddenContext.Provider>
        </LangProvider>,
      );
      expect(document.querySelector(".assistant-composer")).not.toBeNull();
      cleanup();
      localStorage.clear();
    }
  });
});

describe("saved conversations", () => {
  it("are kept, reopened from the history with a note, and deleted after a confirm in the row", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("About the car.")).mockResolvedValueOnce(words("About the arm."));
    const design = newDesign("Car");
    show(design);
    await say(user, "tell me about the car");
    await screen.findByText("About the car.");
    await user.click(screen.getByRole("button", { name: "New thread" }));
    await say(user, "and the arm");
    await screen.findByText("About the arm.");
    await user.click(screen.getByRole("button", { name: "Conversation history" }));
    const rows = () => [...document.querySelectorAll<HTMLElement>("[data-conversation-row]")];
    expect(rows()).toHaveLength(2);
    await user.type(screen.getByRole("searchbox", { name: "Search conversations" }), "tell");
    expect(rows().map((r) => r.textContent)).toHaveLength(1);
    await user.click(within(rows()[0]!).getAllByRole("button")[0]!);
    expect(screen.getByText("About the car.")).toBeInTheDocument();
    expect(screen.queryByText("About the arm.")).toBeNull();
    expect(screen.getByText(ASSISTANT_PANEL.en.reopened)).toBeInTheDocument();
    // The model hears the reopened thread.
    fetchMock.mockResolvedValueOnce(words("Still the car."));
    await say(user, "more");
    await screen.findByText("Still the car.");
    expect(body(2).messages.map((x: { content: unknown }) => x.content)).toEqual(["tell me about the car", "About the car.", "more"]);
    await user.click(screen.getByRole("button", { name: "Conversation history" }));
    const arm = rows().find((r) => r.textContent!.includes("and the arm"))!;
    await user.click(within(arm).getByRole("button", { name: /Delete conversation/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Delete this conversation from this browser?");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(rows()).toHaveLength(1);
  });

  it("the open design's last thread comes back with the panel, another design's does not", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("Kept."));
    const design = newDesign("Car");
    show(design);
    await say(user, "remember me");
    await screen.findByText("Kept.");
    cleanup();
    show(design);
    expect(screen.getByText("Kept.")).toBeInTheDocument();
    expect(screen.getByText(ASSISTANT_PANEL.en.reopened)).toBeInTheDocument();
    cleanup();
    show(newDesign("Other"));
    expect(screen.queryByText("Kept.")).toBeNull();
  });

  it("another design archives the thread and ends a running request", async () => {
    remembered();
    const user = userEvent.setup();
    const m = manual();
    let aborted = false;
    fetchMock.mockImplementationOnce((_u: string, init: RequestInit) => {
      init.signal!.addEventListener("abort", () => {
        aborted = true;
        m.end();
      });
      return Promise.resolve(m.response);
    });
    const r = show(newDesign("Car"));
    await say(user, "about the car");
    act(() => m.push(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Half" } })));
    await screen.findByText("Half");
    r.again(newDesign("Arm"));
    await waitFor(() => expect(aborted).toBe(true));
    expect(screen.queryByText("Half")).toBeNull();
    expect(box()).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Conversation history" }));
    expect(document.querySelector("[data-conversation-row]")).toHaveTextContent("about the car");
  });
});

describe("single-shot", () => {
  it("a model without tool calls answers with one plan the app applies to a draft", async () => {
    remembered({ tools: false });
    const user = userEvent.setup();
    const plan = { reply: "Added a servo.", ops: [{ op: "add_part", type: "sg90", name: "Pan servo" }] };
    fetchMock.mockResolvedValueOnce(words(JSON.stringify(plan)));
    const onApply = vi.fn();
    show(newDesign("Car"), "en", { onApply });
    expect(document.querySelector("[data-assistant-status]")).toHaveAttribute("data-state", "single");
    await say(user, "add a servo");
    await screen.findByRole("dialog");
    expect(body(0)).not.toHaveProperty("tools");
    expect(JSON.stringify(body(0).system)).toMatch(/single-shot|JSON/i);
  });

  it("a reply that is not a plan twice says so in words", async () => {
    remembered({ tools: false });
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("no json here")).mockResolvedValueOnce(words("still none"));
    show();
    await say(user, "add a servo");
    expect(await screen.findByText(ASSISTANT_PANEL.en.notJson)).toBeInTheDocument();
  });
});

describe("single-shot outcomes", () => {
  it("a refusal shows its note, not the not-json error", async () => {
    remembered({ tools: false });
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      stream(ev({ type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } }) + ev({ type: "message_delta", delta: { stop_reason: "refusal" } }) + ev({ type: "message_stop" })),
    );
    show();
    await say(user, "add a servo");
    expect(await screen.findByText(ASSISTANT_EDIT.en.refusal)).toBeInTheDocument();
    expect(screen.queryByText(ASSISTANT_PANEL.en.notJson)).toBeNull();
  });

  it("a rejected plan gets a localised note, never the tool's English", async () => {
    remembered({ tools: false });
    const user = userEvent.setup();
    const plan = { summary: "Tried.", ops: [{ op: "remove_part", part: "No such part" }] };
    fetchMock.mockResolvedValueOnce(words(JSON.stringify(plan)));
    show();
    await say(user, "remove it");
    expect(await screen.findByText(ASSISTANT_EDIT.en.rejected)).toBeInTheDocument();
    expect(screen.queryByText(/The edits were rejected/)).toBeNull();
    expect(ASSISTANT_EDIT.zh.rejected).not.toBe("");
  });
});

describe("a request that cannot start", () => {
  it("a prompt that throws ends the request and leaves the card usable", async () => {
    remembered();
    const user = userEvent.setup();
    const busy = vi.fn();
    show(newDesign("Car"), "en", { onBusy: busy });
    boom.on = true;
    await say(user, "hello");
    await waitFor(() => expect(document.querySelector("[data-assistant-panel]")).not.toHaveAttribute("data-busy"));
    expect(box()).toBeEnabled();
    expect(busy).toHaveBeenLastCalledWith(false);
  });
});

describe("focus and the drag header", () => {
  it("names the header as a movable group with a hint a screen reader reads", () => {
    remembered();
    show();
    const handle = document.querySelector<HTMLElement>("[data-assistant-handle]")!;
    expect(handle).toHaveAttribute("role", "group");
    expect(handle).toHaveAttribute("aria-roledescription", ASSISTANT_PANEL.en.moveRole);
    const hint = document.getElementById(handle.getAttribute("aria-describedby")!)!;
    expect(hint).toHaveTextContent(ASSISTANT_PANEL.en.moveHint);
  });

  it("the composer gets focus back when a request ends that began with focus in the card", async () => {
    remembered();
    const user = userEvent.setup();
    const m = manual();
    fetchMock.mockResolvedValueOnce(m.response);
    show();
    await say(user, "hello");
    expect(box()).toBeDisabled();
    act(() => {
      m.push(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hi." } }) + ev({ type: "message_stop" }));
      m.end();
    });
    await waitFor(() => expect(box()).toBeEnabled());
    await waitFor(() => expect(box()).toHaveFocus());
  });

  it("does not take focus from somewhere else the maker moved it to", async () => {
    remembered();
    const user = userEvent.setup();
    const m = manual();
    fetchMock.mockResolvedValueOnce(m.response);
    const outside = document.createElement("input");
    document.body.appendChild(outside);
    show();
    await say(user, "hello");
    outside.focus();
    act(() => {
      m.push(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hi." } }) + ev({ type: "message_stop" }));
      m.end();
    });
    await waitFor(() => expect(box()).toBeEnabled());
    expect(outside).toHaveFocus();
    outside.remove();
  });
});

describe("errors", () => {
  it("an unreachable provider, a rejected key (which opens the settings) and a server error without the key", async () => {
    remembered();
    const user = userEvent.setup();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    show();
    await say(user, "hi");
    expect(await screen.findByText(/couldn't reach Claude/)).toBeInTheDocument();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: `boom ${KEY}` } }), { status: 500 }));
    await say(user, "again");
    const err = await screen.findByText(/Error 500/);
    expect(err.textContent).not.toContain(KEY);
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    await say(user, "once more");
    expect(await screen.findByText("Claude didn't accept the key.")).toBeInTheDocument();
    expect(screen.getByLabelText("Key")).toBeInTheDocument();
    // The failed messages are not sent again as empty turns.
    expect(body(2).messages.every((x: { content: unknown }) => x.content !== "")).toBe(true);
  });
});

describe("the floating card", () => {
  it("folds to its header and moves by keys; both are remembered", async () => {
    remembered();
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Fold the assistant" }));
    expect(document.querySelector(".assistant-panel")).toHaveClass("is-folded");
    expect(screen.queryByRole("textbox", { name: "Message the assistant" })).toBeNull();
    expect(JSON.parse(localStorage.getItem(PANEL_KEY)!)).toMatchObject({ folded: true });
    await user.click(screen.getByRole("button", { name: "Unfold the assistant" }));
    const handle = document.querySelector<HTMLElement>("[data-assistant-handle]")!;
    handle.focus();
    await user.keyboard("{ArrowLeft}{ArrowUp}");
    const saved = JSON.parse(localStorage.getItem(PANEL_KEY)!);
    expect(saved.folded).toBe(false);
    expect(typeof saved.x).toBe("number");
    expect((document.querySelector(".assistant-panel") as HTMLElement).style.left).not.toBe("");
  });

  it("is dragged by its header, not from its buttons", () => {
    remembered();
    show();
    const handle = document.querySelector<HTMLElement>("[data-assistant-handle]")!;
    const panel = document.querySelector<HTMLElement>(".assistant-panel")!;
    panel.setPointerCapture = () => {};
    handle.setPointerCapture = () => {};
    fireEvent.pointerDown(screen.getByRole("button", { name: "New thread" }), { button: 0, clientX: 500, clientY: 300, pointerId: 1, isPrimary: true, pointerType: "mouse" });
    fireEvent.pointerMove(handle, { clientX: 400, clientY: 250, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(localStorage.getItem(PANEL_KEY)).toBeNull();
    fireEvent.pointerDown(handle, { button: 0, clientX: 500, clientY: 300, pointerId: 1, isPrimary: true, pointerType: "mouse" });
    fireEvent.pointerMove(handle, { clientX: 400, clientY: 250, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(JSON.parse(localStorage.getItem(PANEL_KEY)!)).toMatchObject({ v: 1 });
  });

  it("Escape inside closes it", async () => {
    remembered();
    const user = userEvent.setup();
    const { onClose } = show();
    box().focus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("Answer", () => {
  it("renders bold, code, code blocks and lists", () => {
    const { container } = render(<Answer text={"**bold** and `code`\n\n```\nblock\n```\n\n- one\n- two"} />);
    expect(container.querySelector("strong")).toHaveTextContent("bold");
    expect(container.querySelector("code")).toHaveTextContent("code");
    expect(container.querySelector("pre")).toHaveTextContent("block");
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });
  it("shows scripts, images and links as text", () => {
    const { container } = render(<Answer text={'<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1))'} />);
    expect(container.querySelector("script, img, a")).toBeNull();
    expect(container.textContent).toContain("<script>");
  });
});

describe("Chinese", () => {
  it("the card, the settings and the thread have no stray English", async () => {
    const user = userEvent.setup();
    show(newDesign("小车"), "zh");
    // The provider list holds the services' own names.
    const words = () => {
      const copy = document.querySelector(".assistant-panel")!.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("option, code, kbd").forEach((o) => o.remove());
      return copy.textContent!;
    };
    const settings = words();
    expect(strayEnglish(settings, ["Claude", "claude", "opus", "Anthropic", "API", "Console", "Opus"])).toEqual([]);
    await user.type(screen.getByLabelText("密钥"), KEY);
    await user.click(screen.getByRole("button", { name: "保存" }));
    const text = words();
    expect(strayEnglish(text, ["Claude", "claude", "opus", "Enter", "Shift", "Markdown", "PDF", "Word", "docx"])).toEqual([]);
  });
});
