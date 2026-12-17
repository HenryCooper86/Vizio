// The assistant's editing side (rulings R154, R213): the stream's tool events,
// what the model hears of a draft's outcome, and in the panel the draft
// model: a reply's changes are one draft, previewed (the switch, a Fix, or a
// draft that deletes or brings in an own part) or applied at once as one undo
// step with "Undo this" and "Show changes". The open design changes only
// through onApply.

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { addPart, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import { LangProvider } from "../i18n/LangProvider";
import { resetCustomParts } from "../parts/customRegistry";
import AssistantPanel from "./AssistantPanel";
import { defaultSettings, saveKey, saveSettings } from "./settings";
import { parseSse } from "./stream";
import { requestHistory } from "./useAssistant";

const KEY = "test-key-not-real";
const enc = new TextEncoder();
const sse = (...events: unknown[]) => events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("");
const reply = (s: string, status = 200) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(s));
        c.close();
      },
    }),
    { status },
  );

function bench() {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 });
  const sonar = addPart(uno.design, "hc-sr04", { x: 400, y: 0 });
  return { d: sonar.design, uno: uno.partId!, sonar: sonar.partId! };
}

describe("the stream's tool events", () => {
  it("reads a Claude tool call: the block, its JSON in pieces, and the stop", () => {
    const parse = parseSse("anthropic");
    const events = parse(
      sse(
        { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "SIG" } },
        { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Looking." } },
        { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "tu_1", name: "get_part", input: {} } },
        { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: '{"type":' } },
        { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: '"sg90"}' } },
        { type: "message_delta", delta: { stop_reason: "tool_use" } },
        { type: "message_stop" },
      ),
    );
    expect(events).toEqual([
      { type: "block", index: 0, block: { type: "thinking", thinking: "", signature: "" } },
      { type: "block-delta", index: 0, kind: "signature", text: "SIG" },
      { type: "text", text: "Looking." },
      { type: "block", index: 2, block: { type: "tool_use", id: "tu_1", name: "get_part", input: {} } },
      { type: "block-delta", index: 2, kind: "json", text: '{"type":' },
      { type: "block-delta", index: 2, kind: "json", text: '"sg90"}' },
      { type: "stop", reason: "tool_use" },
      { type: "done" },
    ]);
  });

  it("reads an OpenAI-compatible tool call, with or without an index, and arguments sent whole", () => {
    const parse = parseSse("openai");
    const events = parse(
      sse(
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "run_checks", arguments: "" } }] } }] },
        { choices: [{ delta: { tool_calls: [{ function: { arguments: "{}" } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 1, id: "c2", function: { name: "get_part", arguments: { type: "sg90" } } }] } }] },
        { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
        "[DONE]",
      ),
    );
    expect(events).toEqual([
      { type: "tool-delta", index: 0, id: "c1", name: "run_checks", args: "" },
      { type: "tool-delta", index: null, args: "{}" },
      { type: "tool-delta", index: 1, id: "c2", name: "get_part", args: '{"type":"sg90"}' },
      { type: "stop", reason: "tool_use" },
      { type: "done" },
    ]);
  });
});

describe("what the model hears", () => {
  it("the outcome of a draft goes into the history, so a discarded edit is never taken for done", () => {
    const h = requestHistory([
      { role: "user", text: "add a servo\n\nSources: a.md (1/1 characters)", prompt: "add a servo" },
      { role: "assistant", text: "Added.", outcome: "discarded" },
      { role: "status", text: "The draft was discarded; your design is unchanged." },
      { role: "user", text: "try again" },
      { role: "assistant", text: "Done.", outcome: "applied" },
    ]);
    expect(h).toEqual([
      { role: "user", content: "add a servo" },
      { role: "assistant", content: `Added.\n\n${ASSISTANT_EDIT.en.outcome.discarded}` },
      { role: "user", content: "try again" },
      { role: "assistant", content: `Done.\n\n${ASSISTANT_EDIT.en.outcome.applied}` },
    ]);
  });
});

describe("in the panel", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    localStorage.clear();
    saveSettings({ ...defaultSettings(), remember: true });
    saveKey("api.anthropic.com", KEY);
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    resetCustomParts();
  });
  const edits = (ops: unknown[]) =>
    reply(
      sse(
        { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name: "apply_edits", input: {} } },
        { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify({ ops }) } },
        { type: "message_delta", delta: { stop_reason: "tool_use" } },
        { type: "message_stop" },
      ),
    );
  const words = (text: string) => reply(sse({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }, { type: "message_stop" }));
  type Extra = Partial<Parameters<typeof AssistantPanel>[0]>;
  function show(design: Design, extra: Extra = {}) {
    const hooks = { onApply: vi.fn(), onUndo: vi.fn(), onHighlight: vi.fn(), onSaveOwnParts: vi.fn() };
    const ui = (d: Design, more: Extra = {}) => (
      <LangProvider initial="en">
        <AssistantPanel design={d} lang="en" onClose={vi.fn()} {...hooks} {...extra} {...more} />
      </LangProvider>
    );
    const r = render(ui(design));
    return { ...r, ...hooks, again: (d: Design, more: Extra = {}) => r.rerender(ui(d, more)) };
  }
  const say = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    await user.type(screen.getByRole("textbox", { name: "Message the assistant" }), text);
    await user.click(screen.getByRole("button", { name: "Send" }));
  };
  const dialog = () => document.querySelector<HTMLElement>("[data-assistant-preview]");
  const previewOff = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("checkbox", { name: "Preview changes before applying" }));
  const status = () => [...document.querySelectorAll(".assistant-status")].map((s) => s.textContent);

  it("previews first by default: before and after, the changes and the checks; Apply hands the draft over once", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90", name: "Pan servo" }])).mockResolvedValueOnce(words("I've added a servo."));
    const h = show(d);
    expect(screen.getByRole("checkbox", { name: "Preview changes before applying" })).toBeChecked();
    await say(user, "add a servo");
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(screen.getByText("I've added a servo.")).toBeInTheDocument();
    expect(document.querySelector("[data-assistant-steps]")).toHaveTextContent("Made 1 change to the draft");
    const dlg = dialog()!;
    expect(within(dlg).getByRole("heading", { name: "Preview the assistant's changes" })).toBeInTheDocument();
    expect(dlg.querySelectorAll(".assistant-preview-figure svg")).toHaveLength(2);
    expect(dlg.querySelector("[data-preview-changes]")).toHaveTextContent("Add Pan servo");
    expect(dlg).toHaveTextContent(/Before \(0 problems, \d+ to finish\)/);
    expect(dlg.querySelector("[data-preview-outcome]")).toBeNull(); // only a fix has an outcome
    expect(h.onApply).not.toHaveBeenCalled();
    await user.click(within(dlg).getByRole("button", { name: "Apply changes" }));
    expect(h.onApply).toHaveBeenCalledTimes(1);
    const applied: Design = h.onApply.mock.calls[0]![0];
    expect(applied.parts.map((p) => p.name)).toEqual(["Arduino Uno R3", "HC-SR04 ultrasonic sensor", "Pan servo"]);
    expect(dialog()).toBeNull();
    expect(status()).toContain("Draft applied.");
    // The app now holds the applied design: Undo this is offered, and hands the undo back.
    h.again(applied);
    const undo = document.querySelector<HTMLButtonElement>("[data-undo-reply]")!;
    expect(undo).toBeEnabled();
    await user.click(undo);
    expect(h.onUndo).toHaveBeenCalledTimes(1);
  });

  it("Discard draft leaves the design alone, and the model hears of it next time", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(words("Proposed.")).mockResolvedValueOnce(words("OK."));
    const h = show(bench().d);
    await say(user, "add a servo");
    await waitFor(() => expect(dialog()).not.toBeNull());
    await user.click(dialog()!.querySelector<HTMLElement>("[data-preview-discard]")!);
    expect(h.onApply).not.toHaveBeenCalled();
    expect(status()).toContain(ASSISTANT_PANEL.en.discarded);
    expect(document.querySelector("[data-undo-reply]")).toBeNull();
    await say(user, "never mind");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const body = JSON.parse(fetchMock.mock.calls[2]![1].body as string);
    expect(JSON.stringify(body.messages[1].content)).toContain(ASSISTANT_EDIT.en.outcome.discarded);
  });

  it("with the preview off a draft goes in at once, marked on the diagram, with Undo this and Show changes", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90", name: "Pan servo" }])).mockResolvedValueOnce(words("Added."));
    const h = show(d);
    await previewOff(user);
    await say(user, "add a servo");
    await waitFor(() => expect(h.onApply).toHaveBeenCalledTimes(1));
    expect(dialog()).toBeNull();
    const applied: Design = h.onApply.mock.calls[0]![0];
    const servo = applied.parts.find((p) => p.name === "Pan servo")!;
    expect(h.onHighlight).toHaveBeenLastCalledWith({ parts: [servo.id], wires: [] }, applied);
    // Undo this only while the open design is the one the reply made.
    const undo = () => document.querySelector<HTMLButtonElement>("[data-undo-reply]")!;
    expect(undo()).toBeDisabled();
    h.again(applied);
    expect(undo()).toBeEnabled();
    h.again(renamePart(applied, servo.id, "Tilt servo"));
    expect(undo()).toBeDisabled();
    h.onHighlight.mockClear();
    // Show changes follows the same rule: on another design the marks would point at the wrong places.
    expect(document.querySelector("[data-show-changes]")).toBeDisabled();
    h.again(applied);
    expect(document.querySelector("[data-show-changes]")).toBeEnabled();
    await user.click(document.querySelector<HTMLElement>("[data-show-changes]")!);
    expect(h.onHighlight).toHaveBeenCalledWith({ parts: [servo.id], wires: [] }, expect.anything());
  });

  it("a draft that deletes a part is previewed even with the switch off, the removal said first", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    fetchMock.mockResolvedValueOnce(edits([{ op: "remove_part", part: "HC-SR04 ultrasonic sensor" }])).mockResolvedValueOnce(words("Removed it."));
    const h = show(d);
    await previewOff(user);
    await say(user, "remove the sensor");
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(within(dialog()!).getByRole("alert")).toHaveTextContent("HC-SR04 ultrasonic sensor");
    expect(h.onApply).not.toHaveBeenCalled();
  });

  it("an own part the draft makes is previewed, and kept on this device once applied", async () => {
    const user = userEvent.setup();
    const spec = { name: "Glow strip", category: "Helpers", pins: [{ label: "VIN", kind: "power-in" }, { label: "GND", kind: "ground" }] };
    fetchMock.mockResolvedValueOnce(edits([{ op: "make_part", ref: "g", spec }])).mockResolvedValueOnce(words("Made it."));
    const h = show(bench().d);
    await previewOff(user);
    await say(user, "make a glow strip");
    await waitFor(() => expect(dialog()).not.toBeNull());
    await user.click(within(dialog()!).getByRole("button", { name: "Apply changes" }));
    expect(h.onSaveOwnParts).toHaveBeenCalledTimes(1);
    expect(h.onSaveOwnParts.mock.calls[0]![0].map((s: { name: string }) => s.name)).toEqual(["Glow strip"]);
  });

  it("says so in the thread when the library would not keep an own part, in both languages", async () => {
    const user = userEvent.setup();
    const spec = { name: "Glow strip", category: "Helpers", pins: [{ label: "VIN", kind: "power-in" }, { label: "GND", kind: "ground" }] };
    fetchMock.mockResolvedValueOnce(edits([{ op: "make_part", ref: "g", spec }])).mockResolvedValueOnce(words("Made it."));
    show(bench().d, { onSaveOwnParts: vi.fn(() => ["Glow strip"]) });
    await previewOff(user);
    await say(user, "make a glow strip");
    await waitFor(() => expect(dialog()).not.toBeNull());
    await user.click(within(dialog()!).getByRole("button", { name: "Apply changes" }));
    expect(await screen.findByText(ASSISTANT_PANEL.en.ownNotKept("Glow strip"))).toBeInTheDocument();
    expect(ASSISTANT_PANEL.zh.ownNotKept("Glow strip")).toContain("Glow strip");
  });

  it("a later reply does not save an own part the design already carried", async () => {
    const user = userEvent.setup();
    const spec = { name: "Glow strip", category: "Helpers", pins: [{ label: "VIN", kind: "power-in" }, { label: "GND", kind: "ground" }] };
    fetchMock
      .mockResolvedValueOnce(edits([{ op: "make_part", ref: "g", spec }])).mockResolvedValueOnce(words("Made it."))
      .mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90", name: "Pan servo" }])).mockResolvedValueOnce(words("Added."));
    const h = show(bench().d);
    await previewOff(user);
    await say(user, "make a glow strip");
    await waitFor(() => expect(dialog()).not.toBeNull());
    await user.click(within(dialog()!).getByRole("button", { name: "Apply changes" }));
    const applied: Design = h.onApply.mock.calls[0]![0];
    h.again(applied);
    await say(user, "add a servo");
    await waitFor(() => expect(h.onApply).toHaveBeenCalledTimes(2));
    expect(h.onSaveOwnParts).toHaveBeenCalledTimes(1);
  });

  it("a Fix from a warning always previews, with the outcome for that warning", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    const target = runChecks(d, "en").find((w) => w.parts.length === 1 && d.parts.find((p) => p.id === w.parts[0])?.type === "hc-sr04")!;
    expect(target).toBeDefined();
    const wire = (pin: string, to: string) => ({ op: "connect", from: { part: "HC-SR04 ultrasonic sensor", pin }, to: { part: "Arduino Uno R3", pin: to } });
    fetchMock
      .mockResolvedValueOnce(edits([wire("VCC", "5V"), wire("GND", "gnd1"), wire("Trig", "D9"), wire("Echo", "D10")]))
      .mockResolvedValueOnce(words("Wired the sensor."));
    const h = show(d);
    await previewOff(user);
    h.again(d, { request: { text: "Fix this warning", targets: [target], n: 1 } });
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(dialog()!.querySelector("[data-preview-outcome]")).toHaveTextContent(`Fixed: ${target.what}`);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.messages.at(-1)).toEqual({ role: "user", content: "Fix this warning" });
    expect(JSON.stringify(body.system)).toContain("Skill: Fix warnings");
  });

  it("a draft can't be applied once the design has moved on", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(words("Proposed."));
    const h = show(d);
    await say(user, "add a servo");
    await waitFor(() => expect(dialog()).not.toBeNull());
    h.again(renamePart(d, d.parts[0]!.id, "Brain"));
    expect(within(dialog()!).getByRole("button", { name: "Apply changes" })).toBeDisabled();
    expect(dialog()).toHaveTextContent(ASSISTANT_PANEL.en.staleNote);
    expect(h.onApply).not.toHaveBeenCalled();
  });

  it("a reply that fails after editing drops its draft and says so", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(new Response("{}", { status: 500 }));
    const h = show(bench().d);
    await say(user, "add a servo");
    await waitFor(() => expect(status()).toContain(ASSISTANT_PANEL.en.discarded));
    expect(dialog()).toBeNull();
    expect(h.onApply).not.toHaveBeenCalled();
    expect(document.querySelector(".assistant-msg.error")).toHaveTextContent("Error 500");
  });

  it("a shared design: no switch, no editing cards, and edits are refused", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(words("I can't change a shared design."));
    const h = show(bench().d, { readOnly: true });
    expect(screen.queryByRole("checkbox", { name: "Preview changes before applying" })).toBeNull();
    expect([...document.querySelectorAll("[data-assistant-action]")].map((b) => b.getAttribute("data-assistant-action"))).toEqual(["review", "power", "code", "explain"]);
    await say(user, "add a servo");
    await screen.findByText("I can't change a shared design.");
    expect(dialog()).toBeNull();
    expect(h.onApply).not.toHaveBeenCalled();
    const second = JSON.parse(fetchMock.mock.calls[1]![1].body as string);
    expect(JSON.stringify(second.messages)).toMatch(/read-only|refused/i);
  });

  it("the key never reaches a tool result, a step, the dialog or a request body", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(words("Proposed."));
    show(bench().d);
    await say(user, "add a servo");
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(document.body.textContent).not.toContain(KEY);
    for (const call of fetchMock.mock.calls) expect(call[1].body as string).not.toContain(KEY);
  });
});
