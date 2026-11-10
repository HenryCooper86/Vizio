import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { saveDesign, setLastOpened } from "../storage/store";
import { LangProvider } from "../i18n/LangProvider";
import { TutorialCard } from "./TutorialCard";

const noHash = { getHash: () => "", clearHash: vi.fn() };
const enc = new TextEncoder();
const rect = (l: number, t: number, w: number, h: number) =>
  ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h, x: l, y: t, toJSON() {} }) as DOMRect;
const panel = () => screen.findByRole("region", { name: "Assistant" });
const setWidth = (w: number) => {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
};
const realWidth = window.innerWidth;

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear();
  setWidth(1280);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setWidth(realWidth);
});

describe("the Assistant button", () => {
  it("opens and closes the panel, and focus returns to the button", async () => {
    render(<App initial={newDesign("T")} />);
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    const btn = screen.getByRole("button", { name: "Assistant" });
    await userEvent.click(btn);
    await userEvent.click(within(await panel()).getByRole("button", { name: "Close assistant" }));
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    expect(btn).toHaveFocus();
  });

  it("shrinks the workspace beside the open panel (a class on the app root), and gives it back on close", async () => {
    const { container } = render(<App initial={newDesign("T")} />);
    const root = container.querySelector(".app")!;
    expect(root).not.toHaveClass("with-assistant");
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    await panel();
    expect(root).toHaveClass("with-assistant");
    await userEvent.click(within(await panel()).getByRole("button", { name: "Close assistant" }));
    expect(root).not.toHaveClass("with-assistant");
  });

  it("closes with Escape and returns focus too", async () => {
    render(<App initial={newDesign("T")} />);
    const btn = screen.getByRole("button", { name: "Assistant" });
    await userEvent.click(btn);
    await panel();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    expect(btn).toHaveFocus();
  });

  it("has a text label in the top bar and a tooltip, before Tutorial", () => {
    render(<App initial={newDesign("T")} />);
    const btn = screen.getByRole("button", { name: "Assistant" });
    expect(btn).toHaveAttribute("title");
    expect(btn).toHaveTextContent("Assistant");
    expect(btn.compareDocumentPosition(screen.getByRole("button", { name: "Tutorial" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is reached from More on a narrow screen", async () => {
    const mm = vi.fn((q: string) => ({ matches: q.includes("759") || q.includes("480"), media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("matchMedia", mm);
    render(<App initial={newDesign("T")} />);
    expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
    const more = screen.getByRole("button", { name: "More" });
    await userEvent.click(more);
    await userEvent.click(screen.getByRole("menuitem", { name: "Assistant" }));
    await userEvent.click(within(await panel()).getByRole("button", { name: "Close assistant" }));
    expect(more).toHaveFocus();
  });

  it("opens on a read-only shared design", async () => {
    const { encodeShare } = await import("../share/share");
    const link = await encodeShare(newDesign("Shared"), "http://x/");
    render(<App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} />);
    await screen.findByText(/viewing a shared design/);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    await panel();
  });
});

describe("closing and reopening", () => {
  it("keeps the setup, the key and the chat for the session, with no new fetch", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(enc.encode(`data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: "kept answer" } })}\n\ndata: {"type":"message_stop"}\n\n`));
            c.close();
          },
        }),
        { status: 200 },
      ),
    );
    render(<App initial={newDesign("T")} />);
    const btn = screen.getByRole("button", { name: "Assistant" });
    await userEvent.click(btn);
    let p = within(await panel());
    await userEvent.type(p.getByLabelText(/^key$/i), "dummy-key");
    await userEvent.click(p.getByRole("button", { name: "Start" }));
    await userEvent.click(p.getByRole("button", { name: "Explain my warnings" }));
    await screen.findByText("kept answer");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await userEvent.click(p.getByRole("button", { name: "Close assistant" }));
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    expect(btn).toHaveFocus();
    await userEvent.click(btn);
    p = within(await panel());
    expect(p.getByText("kept answer")).toBeInTheDocument();
    expect(p.getByText("Explain my warnings")).toBeInTheDocument(); // the question
    expect(p.getByRole("textbox", { name: /ask about your design/i })).toHaveFocus();
    await userEvent.click(p.getByRole("button", { name: "Assistant settings" }));
    expect(p.getByLabelText(/^key$/i)).toHaveValue("dummy-key");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("vizio-maker-v1:ai")).toBeNull();
  });

  it("leaves nothing focusable while closed", async () => {
    render(<App initial={newDesign("T")} />);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const el = await panel();
    await userEvent.click(within(el).getByRole("button", { name: "Close assistant" }));
    expect(el).not.toBeVisible();
    expect(el.contains(document.activeElement)).toBe(false);
  });

  it("sits just below the top bar, whatever its height", async () => {
    render(<App initial={newDesign("T")} />);
    const bar = document.querySelector(".topbar") as HTMLElement;
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(rect(0, 0, 1280, 97));
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const el = await panel();
    await waitFor(() => expect(el.style.getPropertyValue("--assistant-top")).toBe("105px"));
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(rect(0, 0, 1280, 57));
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(el.style.getPropertyValue("--assistant-top")).toBe("65px");
  });
});

describe("design switch", () => {
  it("aborts a running stream and clears the chat when another design opens", async () => {
    const car = obstacleCar();
    saveDesign(car);
    const other = newDesign("Other");
    saveDesign(other);
    setLastOpened(car.id);
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      signal = init.signal as AbortSignal;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode(`data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: "partial" } })}\n\n`));
          signal!.addEventListener("abort", () => { try { c.error(new DOMException("a", "AbortError")); } catch { /* closed */ } });
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    });
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const p = within(await panel());
    await userEvent.type(p.getByLabelText(/^key$/i), "dummy-key");
    await userEvent.click(p.getByRole("button", { name: "Start" }));
    await userEvent.click(p.getByRole("button", { name: "Explain my warnings" }));
    await screen.findByText("partial");
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.click(screen.getByRole("button", { name: "Open Other" }));
    await waitFor(() => expect(signal!.aborted).toBe(true));
    expect(screen.queryByText("partial")).toBeNull();
    expect(screen.getByRole("region", { name: "Assistant" })).toBeInTheDocument();
  });
});

describe("tutorial card", () => {
  it("keeps off an open assistant panel", async () => {
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    const parts = screen.getByRole("button", { name: "Parts" });
    vi.spyOn(parts, "getBoundingClientRect").mockReturnValue(rect(700, 10, 80, 30));
    act(() => void window.dispatchEvent(new Event("resize")));
    const card = screen.getByRole("region", { name: "Tutorial" });
    expect(card).toHaveStyle({ left: "792px" }); // beside the ring, nothing in the way
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const p = await panel();
    vi.spyOn(p, "getBoundingClientRect").mockReturnValue(rect(900, 56, 372, 700));
    act(() => void window.dispatchEvent(new Event("resize")));
    const left = parseFloat(card.style.left);
    expect(left + 320).toBeLessThanOrEqual(900); // fallback card width 320
  });

  it("keeps the offer card off an open panel", async () => {
    render(<App {...noHash} />);
    const card = screen.getByRole("region", { name: "Tutorial" });
    expect(card.style.left).toBe(""); // its usual corner
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const p = await panel();
    vi.spyOn(p, "getBoundingClientRect").mockReturnValue(rect(900, 56, 372, 700));
    act(() => void window.dispatchEvent(new Event("resize")));
    await waitFor(() => expect(card.style.left).not.toBe(""));
    expect(parseFloat(card.style.left) + 320).toBeLessThanOrEqual(900);
  });

  it("keeps a step with no target off the panel too", () => {
    const fake = document.createElement("section");
    fake.className = "assistant-panel";
    document.body.appendChild(fake);
    vi.spyOn(fake, "getBoundingClientRect").mockReturnValue(rect(900, 56, 372, 700));
    const view = {
      kind: "running" as const,
      state: { step: "done", kind: "done" as const, number: null, total: 6, targets: [], wrongWire: null, firstWire: false },
      copy: { title: "Done", body: "That's it", hint: null },
      error: null,
      focusToken: 0,
    };
    const props = { onStart() {}, onNoThanks() {}, onSkip() {}, onNext() {}, onFinish() {}, drawerOpen: false, libraryShown: true, onFit() {}, onFrame() {} };
    const { rerender } = render(<TutorialCard view={view} {...props} />);
    const card = screen.getByRole("region", { name: "Tutorial" });
    expect(card.style.left).toBe(""); // panel closed: its usual corner
    rerender(<TutorialCard view={view} assistantOpen {...props} />);
    expect(card.style.left).not.toBe("");
    expect(parseFloat(card.style.left) + 320).toBeLessThanOrEqual(900);
    fake.remove();
  });

  it("goes behind a full-width panel when docked", async () => {
    setWidth(700);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("759"), media: q, addEventListener() {}, removeEventListener() {} }));
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    const card = screen.getByRole("region", { name: "Tutorial" });
    expect(card).not.toHaveClass("is-behind");
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Assistant" }));
    await panel();
    await waitFor(() => expect(card).toHaveClass("is-behind"));
  });
});

describe("loading", () => {
  it("evaluates the panel module only when the panel is first opened", async () => {
    vi.resetModules();
    const loaded = vi.fn();
    vi.doMock("../assistant/AssistantPanel", () => {
      loaded();
      return { default: () => <section role="region" aria-label="Assistant" /> };
    });
    const { default: Fresh } = await import("../App");
    render(<Fresh initial={newDesign("T")} />);
    expect(loaded).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    await panel();
    expect(loaded).toHaveBeenCalledTimes(1);
    vi.doUnmock("../assistant/AssistantPanel");
  });
});

describe("closing stops the answer", () => {
  const sse = (t: string) => `data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: t } })}\n\n`;
  const DONE = `data: {"type":"message_stop"}\n\n`;
  function manualStream() {
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    let signal!: AbortSignal;
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      signal = init.signal as AbortSignal;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          ctl = c;
          signal.addEventListener("abort", () => { try { c.error(new DOMException("a", "AbortError")); } catch { /* closed */ } });
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    });
    return { push: (s: string) => ctl.enqueue(enc.encode(s)), signal: () => signal };
  }
  async function startAnswer(startLabel = "Start", askLabel = "Explain my warnings", closeLabel = "Close assistant") {
    const m = manualStream();
    render(<App initial={newDesign("T")} />);
    const btn = screen.getByRole("button", { name: "Assistant" });
    await userEvent.click(btn);
    const p = within(await panel());
    await userEvent.type(p.getByLabelText(/^key$|密钥/i), "dummy-key");
    await userEvent.click(p.getByRole("button", { name: startLabel }));
    await userEvent.click(p.getByRole("button", { name: askLabel }));
    return { m, btn, p, closeLabel };
  }
  const NOTE = "Stopped when the panel was closed.";

  async function expectKept(btn: HTMLElement, m: ReturnType<typeof manualStream>) {
    expect(m.signal().aborted).toBe(true);
    await userEvent.click(btn);
    const p = within(await panel());
    expect(p.getByText("Partial")).toBeInTheDocument();
    expect(p.getByText(NOTE)).toBeInTheDocument();
    expect(p.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(p.getByRole("textbox", { name: /ask about your design/i })).toBeEnabled();
    expect(p.queryByRole("alert")).toBeNull();
  }

  it("closing mid-answer aborts and keeps the partial answer", async () => {
    const { m, btn, p } = await startAnswer();
    await act(async () => m.push(sse("Partial")));
    await screen.findByText("Partial");
    await userEvent.click(p.getByRole("button", { name: "Close assistant" }));
    await expectKept(btn, m);
  });

  it("Escape mid-answer does the same", async () => {
    const { m, btn } = await startAnswer();
    await act(async () => m.push(sse("Partial")));
    await screen.findByText("Partial");
    screen.getByRole("textbox", { name: /ask about your design/i }).focus();
    await userEvent.keyboard("{Escape}");
    await expectKept(btn, m);
  });

  it("closing after the answer finished adds no note", async () => {
    const { m, btn, p } = await startAnswer();
    await act(async () => m.push(sse("Partial") + DONE));
    await screen.findByText("Partial");
    await waitFor(() => expect(p.queryByRole("button", { name: "Stop" })).toBeNull());
    await userEvent.click(p.getByRole("button", { name: "Close assistant" }));
    await userEvent.click(btn);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it("announces nothing while closed (live region sits in the hidden panel)", async () => {
    const { m, p } = await startAnswer();
    await act(async () => m.push(sse("Partial")));
    await userEvent.click(p.getByRole("button", { name: "Close assistant" }));
    const live = document.querySelector(".assistant-panel [aria-live]") as HTMLElement;
    expect(live.closest("[hidden]")).not.toBeNull();
    expect(live).toHaveTextContent("");
  });

  it("zh note", async () => {
    localStorage.setItem("vizio-maker-v1:lang", "zh");
    const m = manualStream();
    render(<LangProvider><App initial={newDesign("T")} /></LangProvider>);
    const btn = screen.getByRole("button", { name: "助手" });
    await userEvent.click(btn);
    const p = within(await screen.findByRole("region", { name: "助手" }));
    await userEvent.type(p.getByLabelText(/密钥/), "dummy-key");
    await userEvent.click(p.getByRole("button", { name: "开始" }));
    await userEvent.click(p.getByRole("button", { name: "解释我的警告" }));
    await act(async () => m.push(sse("Partial")));
    await screen.findByText("Partial");
    await userEvent.click(p.getByRole("button", { name: "关闭助手" }));
    await userEvent.click(btn);
    expect(within(await screen.findByRole("region", { name: "助手" })).getByText("关闭面板时已停止。")).toBeInTheDocument();
  });
});
