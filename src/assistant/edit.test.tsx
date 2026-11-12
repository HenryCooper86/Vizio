// The assistant's editing round (rulings R154): the operations it may make,
// all or nothing, on a draft; its tools; the rounds of a request for Claude
// and for OpenAI-compatible servers; and the proposal the maker applies or
// discards. The open design changes only through Apply.

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import { strayEnglish } from "../i18n/testing";
import { runRequest } from "./agent";
import AssistantPanel from "./AssistantPanel";
import { describeChanges, makeProposal } from "./changes";
import { systemPrompt } from "./context";
import { MAX_OPS, applyOps } from "./ops";
import { PRESETS, type ProviderSettings } from "./providers";
import { parseSse } from "./stream";
import { TOOLS, createExecutor, designText } from "./tools";
import { requestHistory } from "./useAssistant";

const KEY = "test-key-not-real";
const enc = new TextEncoder();
const bodyOf = (s: string) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(enc.encode(s));
      c.close();
    },
  });
const sse = (...events: unknown[]) => events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("");

function bench() {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 });
  const sonar = addPart(uno.design, "hc-sr04", { x: 400, y: 0 });
  return { d: sonar.design, uno: uno.partId!, sonar: sonar.partId! };
}

describe("edit operations", () => {
  it("place, name and wire a part in one batch, by ref, name and printed label", () => {
    const { d } = bench();
    const r = applyOps(d, [
      { op: "add_part", type: "sg90", ref: "s", name: "Pan servo", near: "Arduino Uno R3" },
      { op: "connect", from: { part: "s", pin: "signal" }, to: { part: "Arduino Uno R3", pin: "D9" } },
      { op: "connect", from: { part: "Pan servo", pin: "GND" }, to: { part: "arduino uno r3", pin: "gnd1" } },
      { op: "set_note", part: "s", note: "turns the sensor" },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const servo = r.design.parts.find((p) => p.name === "Pan servo")!;
    expect(servo).toMatchObject({ type: "sg90", note: "turns the sensor" });
    expect(r.design.wires).toHaveLength(2);
    expect(r.design.wires[0]).toMatchObject({ a: { part: servo.id, pin: "signal" }, b: { pin: "d9" } });
    expect(d.parts).toHaveLength(2); // the design handed in is untouched
  });

  it("puts a new part clear of the others", () => {
    const { d } = bench();
    const r = applyOps(d, [{ op: "add_part", type: "sg90" }, { op: "add_part", type: "sg90" }, { op: "add_part", type: "l298n", near: "HC-SR04 ultrasonic sensor" }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const overlap = runChecks(r.design, "en"); // the checks still run on it
    expect(Array.isArray(overlap)).toBe(true);
    const spots = r.design.parts.map((p) => `${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it("is all or nothing, with one message per bad operation", () => {
    const { d } = bench();
    const r = applyOps(d, [
      { op: "add_part", type: "sg90", ref: "s" },
      { op: "connect", from: { part: "s", pin: "signal" }, to: { part: "Arduino Uno R3", pin: "D99" } },
      { op: "add_part", type: "flux-capacitor" },
      { op: "teleport" },
    ]);
    expect(r).toMatchObject({ ok: false });
    if (r.ok) return;
    expect(r.errors).toHaveLength(3);
    expect(r.errors[0]).toMatch(/^#2: Arduino Uno R3 has no pin "D99"; its pins are: /);
    expect(r.errors[1]).toMatch(/^#3: unknown part type "flux-capacitor"/);
    expect(r.errors[2]).toMatch(/^#4: unknown op "teleport"/);
  });

  it("refuses a name that could mean two parts, and a pin label that could mean two pins", () => {
    let { d } = bench();
    const second = addPart(d, "hc-sr04", { x: 400, y: 300 });
    d = renamePart(second.design, second.partId!, "HC-SR04 ultrasonic sensor");
    const twin = applyOps(d, [{ op: "remove_part", part: "HC-SR04 ultrasonic sensor" }]);
    expect(twin.ok || twin.errors[0]).toMatch(/names 2 parts; use the part's id/);
    const gnd = applyOps(d, [{ op: "connect", from: { part: second.partId!, pin: "GND" }, to: { part: "Arduino Uno R3", pin: "GND" } }]);
    expect(gnd.ok || gnd.errors[0]).toMatch(/"GND" matches \d+ pins of Arduino Uno R3; use a pin id/);
  });

  it("settings take only what the part allows; a wire that exists is not a mistake; disconnect removes it", () => {
    const { d, uno, sonar } = bench();
    expect(applyOps(d, [{ op: "set_setting", part: uno, setting: "nope", value: true }])).toMatchObject({ ok: false });
    const wired = addWire(d, { part: sonar, pin: "trig" }, { part: uno, pin: "d9" }).design;
    const again = applyOps(wired, [{ op: "connect", from: { part: sonar, pin: "Trig" }, to: { part: uno, pin: "D9" } }]);
    expect(again).toMatchObject({ ok: true });
    expect(again.ok && again.design.wires).toHaveLength(1);
    const cut = applyOps(wired, [{ op: "disconnect", from: { part: uno, pin: "D9" }, to: { part: sonar, pin: "Trig" } }]);
    expect(cut.ok && cut.design.wires).toHaveLength(0);
    expect(applyOps(d, [{ op: "disconnect", from: { part: uno, pin: "D9" }, to: { part: sonar, pin: "Trig" } }])).toMatchObject({ ok: false });
  });

  it("never throws on junk, and caps a batch", () => {
    const { d } = bench();
    for (const junk of [null, 3, "x", {}, [], [null], [3], [{}], [{ op: "connect" }], [{ op: "connect", from: 1, to: 2 }], [{ op: "add_part", type: 7 }], [{ op: "set_note", part: "Arduino Uno R3", note: 5 }]])
      expect(applyOps(d, junk), JSON.stringify(junk)).toMatchObject({ ok: false });
    expect(applyOps(d, Array.from({ length: MAX_OPS + 1 }, () => ({ op: "add_part", type: "sg90" })))).toMatchObject({ ok: false });
  });
});

describe("tools", () => {
  const exec = (d: Design, canEdit = true) => {
    let draft = d;
    const run = createExecutor({ getDraft: () => draft, setDraft: (n) => (draft = n), lang: "en", canEdit });
    return { run, draft: () => draft };
  };

  it("every tool has a name, a description and a closed object schema", () => {
    expect(TOOLS.map((t) => t.name)).toEqual(["search_parts", "get_part", "get_design", "run_checks", "apply_edits", "pin_setup_code"]);
    for (const t of TOOLS) {
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.input_schema).toMatchObject({ type: "object", additionalProperties: false });
    }
  });

  it("search finds parts by what they are, with the id to use", () => {
    const { run } = exec(bench().d);
    expect(run("search_parts", { query: "servo" }).text).toMatch(/^- sg90: SG90 micro servo \[Motors\]/m);
    expect(run("search_parts", { query: "ultrasonic distance" }).text).toContain("hc-sr04");
    expect(run("search_parts", { query: "zzzz" }).text).toMatch(/No part matches/);
  });

  it("a part's sheet gives every pin with its catalog figures, and nothing else's", () => {
    const { run } = exec(bench().d);
    const sheet = run("get_part", { type: "hc-sr04" }).text;
    expect(sheet).toMatch(/^HC-SR04 ultrasonic sensor \(type hc-sr04, Sensors\)/);
    expect(sheet).toMatch(/- vcc = "VCC": power-in; accepts [\d.]+–[\d.]+ V; draws up to [\d.]+ mA/);
    expect(sheet).toMatch(/- trig = "Trig": input/);
    expect(run("get_part", { type: "nope" })).toMatchObject({ isError: true });
  });

  it("apply_edits changes the draft only, and answers with the checks after", () => {
    const { d } = bench();
    const { run, draft } = exec(d);
    const r = run("apply_edits", { ops: [{ op: "connect", from: { part: "HC-SR04 ultrasonic sensor", pin: "VCC" }, to: { part: "Arduino Uno R3", pin: "5V" } }] });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/Applied 1 operation\(s\) to the draft[\s\S]*Checks now: /);
    expect(draft().wires).toHaveLength(1);
    expect(d.wires).toHaveLength(0);
    expect(run("get_design", {}).text).toContain('HC-SR04 ultrasonic sensor [vcc "VCC"] — Arduino Uno R3 [5v "5V"]');
    const bad = run("apply_edits", { ops: [{ op: "remove_part", part: "nobody" }] });
    expect(bad).toMatchObject({ isError: true });
    expect(bad.text).toMatch(/Batch rejected, nothing applied/);
    expect(draft().parts).toHaveLength(2);
  });

  it("a read-only design refuses edits and still answers reads", () => {
    const { run, draft } = exec(bench().d, false);
    expect(run("apply_edits", { ops: [{ op: "add_part", type: "sg90" }] })).toMatchObject({ isError: true });
    expect(draft().parts).toHaveLength(2);
    expect(run("run_checks", {}).isError).toBe(false);
  });

  it("gives the board's pin setup code, and says when there is no board", () => {
    const { d, uno, sonar } = bench();
    const wired = addWire(d, { part: sonar, pin: "trig" }, { part: uno, pin: "d9" }).design;
    expect(exec(wired).run("pin_setup_code", {}).text).toMatch(/for Arduino Uno R3:[\s\S]*9/);
    expect(exec(newDesign("Empty")).run("pin_setup_code", {})).toMatchObject({ isError: true });
  });

  it("the design text names every id an operation takes", () => {
    const { d, uno } = bench();
    expect(designText(d, "en")).toContain(`"Arduino Uno R3" id ${uno}, type arduino-uno-r3`);
  });
});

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

describe("a request in rounds", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  const claude: ProviderSettings = { preset: "claude", kind: "anthropic", baseUrl: PRESETS.claude.baseUrl, model: "claude-sonnet-5-5" };
  const openai: ProviderSettings = { preset: "deepseek", kind: "openai", baseUrl: "https://api.deepseek.com", model: "deepseek-chat" };
  const sent = (n: number) => JSON.parse(fetchMock.mock.calls[n][1].body as string);
  const base = (settings: ProviderSettings, run = vi.fn(() => ({ text: "RESULT", isError: false }))) => ({
    opts: { settings, key: KEY, system: "SYS", history: [{ role: "user" as const, content: "hi" }], tools: TOOLS, run, signal: new AbortController().signal, onText: vi.fn() },
    run,
  });

  it("Claude: runs the tool, hands the result back with the reply's blocks unchanged, and ends on words", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        body: bodyOf(
          sse(
            { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
            { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "SIG" } },
            { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Let me look." } },
            { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "tu_1", name: "get_part", input: {} } },
            { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: '{"type":"sg90"}' } },
            { type: "message_delta", delta: { stop_reason: "tool_use" } },
            { type: "message_stop" },
          ),
        ),
      })
      .mockResolvedValueOnce({ ok: true, body: bodyOf(sse({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "It has three pins." } }, { type: "message_stop" })) });
    const { opts, run } = base(claude);
    const onTool = vi.fn();
    const r = await runRequest({ ...opts, onTool });
    expect(run).toHaveBeenCalledWith("get_part", { type: "sg90" });
    expect(onTool).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ text: "Let me look.\n\nIt has three pins.", stop: "end", rounds: 2 });
    expect(sent(0).tools).toHaveLength(TOOLS.length);
    expect(sent(1).messages).toEqual([
      { role: "user", content: "hi" },
      {
        role: "assistant",
        content: [
          { type: "thinking", thinking: "", signature: "SIG" },
          { type: "text", text: "Let me look." },
          { type: "tool_use", id: "tu_1", name: "get_part", input: { type: "sg90" } },
        ],
      },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "tu_1", content: "RESULT" }] },
    ]);
  });

  it("OpenAI-compatible: the same round, in that server's shapes; an error result is still returned", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        body: bodyOf(
          sse(
            { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "apply_edits", arguments: '{"ops":' } }] } }] },
            { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "[]}" } }] } }] },
            { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
            "[DONE]",
          ),
        ),
      })
      .mockResolvedValueOnce({ ok: true, body: bodyOf(sse({ choices: [{ delta: { content: "Done." } }] }, "[DONE]")) });
    const { opts, run } = base(openai, vi.fn(() => ({ text: "Batch rejected", isError: true })));
    const r = await runRequest(opts);
    expect(run).toHaveBeenCalledWith("apply_edits", { ops: [] });
    expect(r).toMatchObject({ text: "Done.", stop: "end" });
    expect(sent(0).tools[0]).toMatchObject({ type: "function", function: { name: "search_parts" } });
    expect(sent(1).messages.slice(2)).toEqual([
      { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "apply_edits", arguments: '{"ops":[]}' } }] },
      { role: "tool", tool_call_id: "c1", content: "Batch rejected" },
    ]);
  });

  it("a call with broken arguments is not run; the model is told to send it again", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        body: bodyOf(
          sse(
            { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name: "apply_edits", input: {} } },
            { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"ops":[' } },
            { type: "message_delta", delta: { stop_reason: "tool_use" } },
            { type: "message_stop" },
          ),
        ),
      })
      .mockResolvedValueOnce({ ok: true, body: bodyOf(sse({ type: "message_stop" })) });
    const { opts, run } = base(claude);
    await runRequest(opts);
    expect(run).not.toHaveBeenCalled();
    expect(sent(1).messages[2].content[0]).toMatchObject({ type: "tool_result", tool_use_id: "tu_1", is_error: true });
    expect(sent(1).messages[1].content[0].input).toEqual({}); // what is replayed is still an object
  });

  it("calls made as the reply was cut off or declined are not run", async () => {
    for (const reason of ["max_tokens", "refusal"]) {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        body: bodyOf(
          sse(
            { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name: "apply_edits", input: {} } },
            { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"ops":[]}' } },
            { type: "message_delta", delta: { stop_reason: reason } },
            { type: "message_stop" },
          ),
        ),
      });
      const { opts, run } = base(claude);
      const r = await runRequest(opts);
      expect(run).not.toHaveBeenCalled();
      expect(r.stop).toBe(reason);
    }
  });

  it("stops at the round cap", async () => {
    const loop = () => ({
      ok: true,
      body: bodyOf(
        sse(
          { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu", name: "run_checks", input: {} } },
          { type: "message_delta", delta: { stop_reason: "tool_use" } },
          { type: "message_stop" },
        ),
      ),
    });
    fetchMock.mockImplementation(async () => loop());
    const { opts, run } = base(claude);
    const r = await runRequest(opts);
    expect(r).toMatchObject({ stop: "rounds", rounds: 8 });
    expect(fetchMock).toHaveBeenCalledTimes(8);
    expect(run).toHaveBeenCalledTimes(7);
  });

  it("a server that refuses tools is asked again without them, and says so", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 400, text: async () => JSON.stringify({ error: { message: "tools are not supported" } }) })
      .mockResolvedValueOnce({ ok: true, body: bodyOf(sse({ choices: [{ delta: { content: "In words." } }] }, "[DONE]")) });
    const { opts } = base(openai);
    const r = await runRequest(opts);
    expect(r).toMatchObject({ text: "In words.", toolless: true });
    expect(sent(1)).not.toHaveProperty("tools");
  });

  it("a rejected key is not retried", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, text: async () => "" });
    await expect(runRequest(base(claude).opts)).rejects.toMatchObject({ chat: { kind: "key" } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("what the model is told", () => {
  it("with tools: how to use them and that edits are proposals; without: that it can only read", () => {
    const d = bench().d;
    const edit = systemPrompt(d, "en", { edit: true });
    expect(edit).toContain("apply_edits changes the draft");
    expect(edit).toContain("never that you have changed their design");
    expect(edit).not.toContain("You cannot change the design");
    expect(systemPrompt(d, "en")).toContain("You cannot change the design, and you must not claim to have changed it.");
    expect(systemPrompt(d, "en", { edit: true, readOnly: true })).toContain("apply_edits is refused");
    expect(systemPrompt(d, "zh", { edit: true })).toContain("Answer in Simplified Chinese");
  });

  it("the outcome of a proposal goes into the history, so a discarded edit is never taken for done", () => {
    const h = requestHistory([
      { role: "user", content: "add a servo" },
      { role: "assistant", content: "I've proposed a servo.", proposal: { status: "discarded" } },
      { role: "user", content: "and now?" },
      { role: "assistant", content: "", proposal: { status: "applied" } },
    ]);
    expect(h[1].content).toBe(`I've proposed a servo.\n\n${ASSISTANT_EDIT.en.outcome.discarded}`);
    expect(h[3].content).toContain(ASSISTANT_EDIT.en.outcome.applied);
  });

  it("a maker's note on a part is in the design text", () => {
    const { d } = bench();
    const noted = { ...d, parts: d.parts.map((p, i) => (i === 1 ? { ...p, note: "front bumper" } : p)) };
    expect(systemPrompt(noted, "en")).toContain("maker's note: front bumper");
  });
});

describe("a proposal", () => {
  it("lists the changes from the two designs themselves, with the checks before and after", () => {
    const { d } = bench();
    const r = applyOps(d, [
      { op: "add_part", type: "sg90", ref: "s", name: "Pan servo" },
      { op: "connect", from: { part: "s", pin: "signal" }, to: { part: "Arduino Uno R3", pin: "D9" } },
      { op: "rename_part", part: "HC-SR04 ultrasonic sensor", name: "Eyes" },
      { op: "set_note", part: "Eyes", note: "front" },
    ]);
    if (!r.ok) throw new Error(r.errors.join());
    expect(describeChanges(d, r.design, "en")).toEqual([
      "Add Pan servo",
      "Rename HC-SR04 ultrasonic sensor to Eyes",
      "Write a note on Eyes",
      "Wire Pan servo · Signal to Arduino Uno R3 · D9",
    ].map((line) => expect.stringMatching(new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("Signal", ".+")}$`))));
    const p = makeProposal(d, r.design, "en")!;
    expect(p.status).toBe("pending");
    expect(p.before).toEqual({ problems: 0, todos: runChecks(d, "en").length });
    expect(p.after.todos + p.after.problems).toBe(runChecks(r.design, "en").length);
    expect(makeProposal(d, d, "en")).toBeNull();
    expect(strayEnglish(describeChanges(d, r.design, "zh").join(" "), ["Pan servo", "Eyes", "Arduino Uno R3", "HC-SR04 ultrasonic sensor", "Signal", "D9"])).toEqual([]);
  });
});

describe("in the panel", () => {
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
  const edits = (ops: unknown[]) => ({
    ok: true,
    body: bodyOf(
      sse(
        { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "tu_1", name: "apply_edits", input: {} } },
        { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify({ ops }) } },
        { type: "message_delta", delta: { stop_reason: "tool_use" } },
        { type: "message_stop" },
      ),
    ),
  });
  const words = (text: string) => ({ ok: true, body: bodyOf(sse({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }, { type: "message_stop" })) });
  async function start(user: ReturnType<typeof userEvent.setup>, design: Design, onApply = vi.fn(), readOnly = false) {
    const r = render(<AssistantPanel design={design} lang="en" onClose={vi.fn()} onApply={onApply} readOnly={readOnly} />);
    await user.type(screen.getByLabelText(/^key$/i), KEY);
    await user.click(screen.getByRole("button", { name: "Start" }));
    return { ...r, onApply };
  }
  const askFor = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    await user.type(screen.getByRole("textbox", { name: /ask about your design/i }), text);
    await user.click(screen.getByRole("button", { name: "Send" }));
  };
  const proposal = () => document.querySelector<HTMLElement>("[data-proposal]")!;

  it("shows what the assistant did and proposes; Apply hands the draft over once, as given", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90", name: "Pan servo" }])).mockResolvedValueOnce(words("I've proposed a servo."));
    const { onApply } = await start(user, d);
    await askFor(user, "add a servo");
    await waitFor(() => expect(proposal()).not.toBeNull());
    expect(screen.getByText("I've proposed a servo.")).toBeInTheDocument();
    expect(document.querySelector("[data-assistant-steps]")).toHaveTextContent("Made 1 change to the draft");
    expect(proposal()).toHaveTextContent("Add Pan servo");
    expect(proposal().querySelector("[data-proposal-checks]")).toHaveTextContent(/Problems 0 → 0 · To finish \d+ → \d+/);
    expect(onApply).not.toHaveBeenCalled();
    await user.click(within(proposal()).getByRole("button", { name: "Apply changes" }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const applied: Design = onApply.mock.calls[0][0];
    expect(applied.parts.map((p) => p.name)).toEqual(["Arduino Uno R3", "HC-SR04 ultrasonic sensor", "Pan servo"]);
    expect(proposal()).toHaveAttribute("data-proposal", "applied");
    expect(within(proposal()).queryByRole("button", { name: "Apply changes" })).toBeNull();
  });

  it("Discard leaves the design alone, and the model hears of it next time", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(words("Proposed.")).mockResolvedValueOnce(words("OK."));
    const { onApply } = await start(user, bench().d);
    await askFor(user, "add a servo");
    await waitFor(() => expect(proposal()).not.toBeNull());
    await user.click(within(proposal()).getByRole("button", { name: "Discard" }));
    expect(onApply).not.toHaveBeenCalled();
    expect(proposal()).toHaveAttribute("data-proposal", "discarded");
    await askFor(user, "never mind");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const body = JSON.parse(fetchMock.mock.calls[2][1].body as string);
    expect(body.messages[1].content).toContain(ASSISTANT_EDIT.en.outcome.discarded);
  });

  it("a proposal can't be applied once the design has moved on", async () => {
    const user = userEvent.setup();
    const { d } = bench();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(words("Proposed."));
    const { onApply, rerender } = await start(user, d);
    await askFor(user, "add a servo");
    await waitFor(() => expect(proposal()).not.toBeNull());
    rerender(<AssistantPanel design={renamePart(d, d.parts[0].id, "Brain")} lang="en" onClose={vi.fn()} onApply={onApply} />);
    expect(within(proposal()).queryByRole("button", { name: "Apply changes" })).toBeNull();
    expect(proposal()).toHaveTextContent("Your design changed after this was proposed");
    expect(onApply).not.toHaveBeenCalled();
  });

  it("with proposing turned off it sends no tools and the old read-only instructions", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("Answer."));
    await start(user, bench().d);
    await user.click(screen.getByRole("checkbox", { name: "Let it propose changes" }));
    await askFor(user, "what is this?");
    await waitFor(() => expect(screen.getByText("Answer.")).toBeInTheDocument());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).not.toHaveProperty("tools");
    expect(body.system).toContain("You cannot change the design");
  });

  it("a shared design: no toggle, no edit prompts, and the model is told it can't change it", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("Answer."));
    await start(user, bench().d, vi.fn(), true);
    expect(screen.queryByRole("checkbox", { name: "Let it propose changes" })).toBeNull();
    expect(document.querySelector("[data-assistant-action]")).toBeNull();
    await askFor(user, "what is this?");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).system).toContain("apply_edits is refused");
  });

  it("a question handed in from a warning is sent as it is", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(words("Because."));
    const { d } = bench();
    const { rerender } = await start(user, d);
    rerender(<AssistantPanel design={d} lang="en" onClose={vi.fn()} ask={{ text: "Explain this warning", n: 1 }} />);
    await waitFor(() => expect(screen.getByText("Because.")).toBeInTheDocument());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).messages.at(-1)).toEqual({ role: "user", content: "Explain this warning" });
  });

  it("the key never reaches a tool result, a step or a proposal", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(edits([{ op: "add_part", type: "sg90" }])).mockResolvedValueOnce(words("Proposed."));
    const { container } = await start(user, bench().d);
    await askFor(user, "add a servo");
    await waitFor(() => expect(proposal()).not.toBeNull());
    expect(container.textContent).not.toContain(KEY);
    for (const call of fetchMock.mock.calls) expect(call[1].body as string).not.toContain(KEY);
  });
});
