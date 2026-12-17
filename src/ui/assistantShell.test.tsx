// The assistant in the app (R213): the top-bar button and the A key, a
// floating card over the workspace (no column beside it any more), a warning's
// Fix and Ask, the workspace held still while a request runs, a draft applied
// as one undo step, another design archiving the thread, the tutorial card
// keeping off the card, lazy loading, and closing that stops a request.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { defaultSettings, saveKey, saveSettings } from "../assistant/settings";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { saveDesign, setLastOpened } from "../storage/store";
import { LangProvider } from "../i18n/LangProvider";
import { assistantMoved } from "./assistantPlace";
import { TutorialCard } from "./TutorialCard";

const noHash = { getHash: () => "", clearHash: vi.fn() };
const KEY = "dummy-key";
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
const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const respond = (s: string) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(s));
        c.close();
      },
    }),
    { status: 200 },
  );
const words = (text: string) => respond(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }) + ev({ type: "message_stop" }));
const edits = (ops: unknown[]) =>
  respond(
    ev({ type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name: "apply_edits", input: {} } }) +
      ev({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify({ ops }) } }) +
      ev({ type: "message_delta", delta: { stop_reason: "tool_use" } }) +
      ev({ type: "message_stop" }),
  );
/** A stream the test feeds by hand; it errors when its request is aborted. */
function manualStream(fetchMock: ReturnType<typeof vi.fn>) {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  let signal!: AbortSignal;
  fetchMock.mockImplementation((_url: string, init: RequestInit) => {
    signal = init.signal as AbortSignal;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        ctl = c;
        signal.addEventListener("abort", () => {
          try {
            c.error(new DOMException("a", "AbortError"));
          } catch {
            /* closed */
          }
        });
      },
    });
    return Promise.resolve(new Response(body, { status: 200 }));
  });
  return {
    push: (s: string) => ctl.enqueue(enc.encode(s)),
    end: () => ctl.close(),
    signal: () => signal,
  };
}
const text = (t: string) => ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } });
/** Settings saved and the key remembered: the card opens on the chat. */
function remembered() {
  saveSettings({ ...defaultSettings(), remember: true });
  saveKey("api.anthropic.com", KEY);
}
function bench() {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 });
  return addPart(uno.design, "hc-sr04", { x: 400, y: 0 }).design;
}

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

describe("the Assistant button and the A key", () => {
  it("the button opens and closes the card, and focus returns to it", async () => {
    render(<App initial={newDesign("T")} />);
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    const btn = screen.getByRole("button", { name: "Assistant" });
    await userEvent.click(btn);
    await userEvent.click(within(await panel()).getByRole("button", { name: "Close assistant" }));
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    expect(btn).toHaveFocus();
    await userEvent.click(btn);
    await panel();
    await userEvent.click(btn);
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
  });

  it("floats over the workspace: the app root keeps its layout", async () => {
    const { container } = render(<App initial={newDesign("T")} />);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    await panel();
    expect(container.querySelector(".app")!.className).not.toMatch(/with-assistant/);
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

  it("Escape from inside a dialog in the card leaves the card open", async () => {
    render(<App initial={newDesign("T")} />);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const el = await panel();
    const dlg = document.createElement("dialog");
    el.appendChild(dlg);
    fireEvent.keyDown(dlg, { key: "Escape" });
    expect(screen.getByRole("region", { name: "Assistant" })).toBeInTheDocument();
    dlg.remove();
  });

  it("A opens and closes it, but not while typing, with a modifier, or while a dialog is open", async () => {
    remembered();
    render(<App initial={newDesign("T")} />);
    await userEvent.keyboard("a");
    const el = await panel();
    // Typing an "a" in the box is just a letter.
    await userEvent.type(within(el).getByRole("textbox", { name: "Message the assistant" }), "a");
    expect(screen.getByRole("region", { name: "Assistant" })).toBeVisible();
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(screen.getByRole("region", { name: "Assistant" })).toBeVisible();
    await userEvent.keyboard("a");
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.keyboard("a");
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
  });

  it("the close button's tooltip names the key", async () => {
    render(<App initial={newDesign("T")} />);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    expect(within(await panel()).getByRole("button", { name: "Close assistant" })).toHaveAttribute("title", "Close (A)");
  });

  it("is reached from More on a narrow screen", async () => {
    const mm = vi.fn((q: string) => ({ matches: q.includes("759") || q.includes("480"), media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("matchMedia", mm);
    render(<App initial={newDesign("T")} />);
    expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
    const more = screen.getByRole("button", { name: "More" });
    await userEvent.click(more);
    await userEvent.click(screen.getByRole("menuitem", { name: "Assistant" }));
    const el = await panel();
    // Full screen on a phone: no fold, and the header is not a handle.
    expect(within(el).queryByRole("button", { name: "Fold the assistant" })).toBeNull();
    await userEvent.click(within(el).getByRole("button", { name: "Close assistant" }));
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
  it("keeps the setup, the key and the thread for the session, with no new fetch", async () => {
    fetchMock.mockImplementation(async () => words("kept answer"));
    render(<App initial={newDesign("T")} />);
    const btn = screen.getByRole("button", { name: "Assistant" });
    await userEvent.click(btn);
    let p = within(await panel());
    await userEvent.type(p.getByLabelText("Key"), KEY);
    await userEvent.click(p.getByRole("button", { name: "Save" }));
    await userEvent.click(p.getByRole("button", { name: "Explain my design" }));
    await screen.findByText("kept answer");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await userEvent.click(p.getByRole("button", { name: "Close assistant" }));
    expect(btn).toHaveFocus();
    await userEvent.click(btn);
    p = within(await panel());
    expect(p.getByText("kept answer")).toBeInTheDocument();
    expect(p.getByRole("textbox", { name: "Message the assistant" })).toHaveFocus();
    await userEvent.click(p.getByRole("button", { name: "Assistant settings" }));
    expect(p.getByLabelText("Key")).toHaveValue(KEY);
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
});

describe("a warning's Fix and Ask", () => {
  it("Fix opens the card and sends with the warning as target; the draft previews with its outcome, and Apply is one undo step", async () => {
    remembered();
    const d = bench();
    const wire = (pin: string, to: string) => ({ op: "connect", from: { part: "HC-SR04 ultrasonic sensor", pin }, to: { part: "Arduino Uno R3", pin: to } });
    fetchMock.mockResolvedValueOnce(edits([wire("VCC", "5V"), wire("GND", "gnd1"), wire("Trig", "D9"), wire("Echo", "D10")])).mockResolvedValueOnce(words("Wired it."));
    const { container } = render(<App initial={d} />);
    await userEvent.click(document.querySelector(".warn-badge") as HTMLElement);
    const list = screen.getByRole("region", { name: "Warnings" });
    const row = list.querySelector<HTMLElement>("[data-fix-assistant]")!;
    expect(row).toHaveTextContent("Fix");
    await userEvent.click(row);
    await panel();
    const dialog = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-assistant-preview]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(dialog.querySelector("[data-preview-outcome]")).toHaveTextContent(/^Outcome✓ Fixed: /);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.messages.at(-1).content).toMatch(/^Fix this warning: “/);
    expect(container.querySelectorAll(".body [data-wire]").length).toBe(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply changes" }));
    await waitFor(() => expect(container.querySelectorAll(".body [data-wire]").length).toBe(4));
    // One undo step takes all four wires out again.
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(container.querySelectorAll(".body [data-wire]").length).toBe(0));
  });

  it("Ask sends the warning as a question", async () => {
    remembered();
    fetchMock.mockResolvedValueOnce(words("Because."));
    render(<App initial={bench()} />);
    await userEvent.click(document.querySelector(".warn-badge") as HTMLElement);
    await userEvent.click(screen.getByRole("region", { name: "Warnings" }).querySelector<HTMLElement>("[data-ask-assistant]")!);
    await screen.findByText("Because.");
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.messages.at(-1).content).toMatch(/^Explain this warning and propose a fix for it/);
  });

  it("a shared design's rows have Ask but no Fix", async () => {
    const { encodeShare } = await import("../share/share");
    const link = await encodeShare(bench(), "http://x/");
    render(<App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} />);
    await screen.findByText(/viewing a shared design/);
    await userEvent.click(document.querySelector(".warn-badge") as HTMLElement);
    const list = screen.getByRole("region", { name: "Warnings" });
    expect(list.querySelector("[data-ask-assistant]")).not.toBeNull();
    expect(list.querySelector("[data-fix-assistant]")).toBeNull();
  });

  it("before setup a Fix waits in the box while the settings open", async () => {
    render(<App initial={bench()} />);
    await userEvent.click(document.querySelector(".warn-badge") as HTMLElement);
    await userEvent.click(screen.getByRole("region", { name: "Warnings" }).querySelector<HTMLElement>("[data-fix-assistant]")!);
    const p = within(await panel());
    await userEvent.type(p.getByLabelText("Key"), KEY);
    await userEvent.click(p.getByRole("button", { name: "Save" }));
    expect((p.getByRole("textbox", { name: "Message the assistant" }) as HTMLTextAreaElement).value).toMatch(/^Fix this warning/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("while a request runs", () => {
  it("the workspace and the top bar are inert, but the Assistant button and the card are not; Stop ends it", async () => {
    remembered();
    const m = manualStream(fetchMock);
    const { container } = render(<App initial={obstacleCar()} />);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const p = within(await panel());
    await userEvent.click(p.getByRole("button", { name: "Explain my design" }));
    await act(async () => m.push(text("Partial")));
    const root = container.querySelector(".app")!;
    expect(root).toHaveAttribute("data-assistant-busy");
    expect(container.querySelector(".body")).toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Designs" })).toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Assistant" })).not.toHaveAttribute("inert");
    // The keys that edit from anywhere do nothing meanwhile.
    const before = container.querySelectorAll("[data-part]").length;
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(container.querySelectorAll("[data-part]").length).toBe(before);
    await userEvent.click(p.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(root).not.toHaveAttribute("data-assistant-busy"));
    expect(container.querySelector(".body")).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Designs" })).not.toHaveAttribute("inert");
  });
});

describe("design switch", () => {
  it("archives the thread and starts a fresh one when another design opens", async () => {
    remembered();
    const car = obstacleCar();
    saveDesign(car);
    const other = newDesign("Other");
    saveDesign(other);
    setLastOpened(car.id);
    fetchMock.mockResolvedValueOnce(words("About the car."));
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const p = within(await panel());
    await userEvent.click(p.getByRole("button", { name: "Explain my design" }));
    await screen.findByText("About the car.");
    await userEvent.click(screen.getByRole("button", { name: "Designs" }));
    await userEvent.click(screen.getByRole("button", { name: "Open Other" }));
    await waitFor(() => expect(screen.queryByText("About the car.")).toBeNull());
    expect(screen.getByRole("region", { name: "Assistant" })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("region", { name: "Assistant" })).getByRole("button", { name: "Conversation history" }));
    expect(document.querySelector("[data-conversation-row]")).toHaveTextContent(car.name);
  });
});

describe("tutorial card", () => {
  it("keeps off an open assistant card, and again when the card moves", async () => {
    render(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    const parts = screen.getByRole("button", { name: "Parts" });
    vi.spyOn(parts, "getBoundingClientRect").mockReturnValue(rect(700, 10, 80, 30));
    act(() => void window.dispatchEvent(new Event("resize")));
    const card = screen.getByRole("region", { name: "Tutorial" });
    expect(card).toHaveStyle({ left: "792px" }); // beside the ring, nothing in the way
    await userEvent.click(screen.getByRole("button", { name: "Assistant" }));
    const p = await panel();
    const spot = vi.spyOn(p, "getBoundingClientRect").mockReturnValue(rect(900, 56, 380, 600));
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(parseFloat(card.style.left) + 320).toBeLessThanOrEqual(900);
    // Dragged elsewhere: the card says it moved, and the tutorial card measures again.
    spot.mockReturnValue(rect(0, 400, 380, 300));
    act(() => assistantMoved());
    expect(card).toHaveStyle({ left: "792px" });
  });

  it("keeps the offer card off an open card", async () => {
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

  it("keeps a step with no target off the card too", () => {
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
    expect(card.style.left).toBe("");
    rerender(<TutorialCard view={view} assistantOpen {...props} />);
    expect(card.style.left).not.toBe("");
    expect(parseFloat(card.style.left) + 320).toBeLessThanOrEqual(900);
    fake.remove();
  });

  it("goes behind the full-screen card on a phone", async () => {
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
  const NOTE = "Stopped when the panel was closed.";
  async function startAnswer() {
    remembered();
    const m = manualStream(fetchMock);
    render(<App initial={newDesign("T")} />);
    const btn = screen.getByRole("button", { name: "Assistant" });
    await userEvent.click(btn);
    const p = within(await panel());
    await userEvent.click(p.getByRole("button", { name: "Explain my design" }));
    return { m, btn, p };
  }
  async function expectKept(btn: HTMLElement, m: ReturnType<typeof manualStream>) {
    expect(m.signal().aborted).toBe(true);
    await userEvent.click(btn);
    const p = within(await panel());
    expect(p.getByText("Partial")).toBeInTheDocument();
    expect(p.getByText(NOTE)).toBeInTheDocument();
    expect(p.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(p.getByRole("textbox", { name: "Message the assistant" })).toBeEnabled();
    expect(document.querySelector(".app")).not.toHaveAttribute("data-assistant-busy");
  }

  it("closing mid-answer aborts and keeps the partial answer", async () => {
    const { m, btn, p } = await startAnswer();
    await act(async () => m.push(text("Partial")));
    await screen.findByText("Partial");
    await userEvent.click(p.getByRole("button", { name: "Close assistant" }));
    await expectKept(btn, m);
  });

  it("Escape mid-answer does the same", async () => {
    const { m, btn } = await startAnswer();
    await act(async () => m.push(text("Partial")));
    await screen.findByText("Partial");
    screen.getByRole("button", { name: "Stop" }).focus();
    await userEvent.keyboard("{Escape}");
    await expectKept(btn, m);
  });

  it("closing after the answer finished adds no note", async () => {
    const { m, btn, p } = await startAnswer();
    await act(async () => m.push(text("Partial") + ev({ type: "message_stop" })));
    await screen.findByText("Partial");
    await waitFor(() => expect(p.queryByRole("button", { name: "Stop" })).toBeNull());
    await userEvent.click(p.getByRole("button", { name: "Close assistant" }));
    await userEvent.click(btn);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it("the note in Chinese", async () => {
    localStorage.setItem("vizio-maker-v1:lang", "zh");
    remembered();
    const m = manualStream(fetchMock);
    render(
      <LangProvider>
        <App initial={newDesign("T")} />
      </LangProvider>,
    );
    const btn = screen.getByRole("button", { name: "助手" });
    await userEvent.click(btn);
    const p = within(await screen.findByRole("region", { name: "助手" }));
    await userEvent.click(p.getByRole("button", { name: "讲解我的设计" }));
    await act(async () => m.push(text("Partial")));
    await screen.findByText("Partial");
    await userEvent.click(p.getByRole("button", { name: "关闭助手" }));
    await userEvent.click(btn);
    expect(within(await screen.findByRole("region", { name: "助手" })).getByText("关闭面板时已停止。")).toBeInTheDocument();
  });
});
