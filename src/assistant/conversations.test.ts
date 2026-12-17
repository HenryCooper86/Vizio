import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_KEY, CHAT_PREFIX, conversationContext, createConversationStore, MAX_CONVERSATIONS, MAX_TEXT, MAX_VISIBLE } from "./conversations";

const msg = (text: string) => ({ visible: [{ role: "user" as const, text }], designId: "d1", designName: "Car" });
beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("conversation store", () => {
  it("saves, lists newest first, activates and finds the current one", () => {
    const st = createConversationStore(localStorage);
    vi.spyOn(Date, "now").mockReturnValueOnce(1000);
    const a = st.save(msg("first  question"))!;
    vi.spyOn(Date, "now").mockReturnValueOnce(2000);
    const b = st.save(msg("second"))!;
    expect(a.title).toBe("first question");
    expect(a.id).toMatch(/^[a-zA-Z0-9-]{1,100}$/);
    expect(st.list().map((c) => c.id)).toEqual([b.id, a.id]);
    expect(st.current()?.id).toBe(b.id);
    expect(localStorage.getItem(ACTIVE_KEY)).toBe(b.id);
    st.clearActive();
    expect(st.current()).toBeNull();
    expect(st.failed()).toBe(false);
  });
  it("updates in place, keeping createdAt and the id", () => {
    const st = createConversationStore(localStorage);
    vi.spyOn(Date, "now").mockReturnValueOnce(1000);
    const a = st.save(msg("hi"))!;
    vi.spyOn(Date, "now").mockReturnValueOnce(5000);
    const a2 = st.save({ ...msg("hi"), id: a.id, totals: { input: 3 } })!;
    expect(a2).toMatchObject({ id: a.id, createdAt: 1000, updatedAt: 5000, totals: { input: 3, output: 0, cacheRead: 0, cacheWrite: 0 } });
    expect(st.list()).toHaveLength(1);
  });
  it("saves nothing for an empty thread", () => {
    expect(createConversationStore(localStorage).save({ visible: [] })).toBeNull();
  });
  it("caps messages and their length", () => {
    const st = createConversationStore(localStorage);
    const visible = Array.from({ length: MAX_VISIBLE + 5 }, (_, i) => ({ role: "user" as const, text: i === MAX_VISIBLE + 4 ? "x".repeat(MAX_TEXT + 10) : `m${i}` }));
    const c = st.save({ visible })!;
    expect(c.visible).toHaveLength(MAX_VISIBLE);
    expect(c.visible[0]!.text).toBe("m5");
    expect(c.visible.at(-1)!.text).toHaveLength(MAX_TEXT);
  });
  it("evicts the oldest beyond 50, never the one just saved", () => {
    const st = createConversationStore(localStorage);
    let t = 1;
    vi.spyOn(Date, "now").mockImplementation(() => t++);
    const first = st.save(msg("old"))!;
    for (let i = 0; i < MAX_CONVERSATIONS; i++) st.save(msg(`c${i}`));
    expect(st.list()).toHaveLength(MAX_CONVERSATIONS);
    expect(st.get(first.id)).toBeNull();
    expect(localStorage.getItem(CHAT_PREFIX + first.id)).toBeNull();
  });
  it("skips malformed records and ones under the wrong key", () => {
    localStorage.setItem(CHAT_PREFIX + "bad", "{nope");
    localStorage.setItem(CHAT_PREFIX + "x", JSON.stringify({ version: 1, id: "y", visible: [] }));
    localStorage.setItem(CHAT_PREFIX + "z", JSON.stringify({ version: 1, id: "z", visible: [{ role: "robot", text: "a" }] }));
    localStorage.setItem(CHAT_PREFIX + "ok", JSON.stringify({ version: 1, id: "ok", visible: [{ role: "user", text: "hello" }] }));
    expect(createConversationStore(localStorage).list().map((c) => c.id)).toEqual(["ok"]);
  });
  it("removes a conversation and clears active if it was open", () => {
    const st = createConversationStore(localStorage);
    const a = st.save(msg("a"))!;
    expect(st.remove("../x")).toBe(false);
    expect(st.remove(a.id)).toBe(true);
    expect(st.list()).toEqual([]);
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull();
  });
  it("keeps a record in memory when storage is full, and says so", () => {
    const st = createConversationStore(localStorage);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const a = st.save(msg("kept"))!;
    expect(st.failed()).toBe(true);
    expect(st.list().map((c) => c.id)).toEqual([a.id]);
  });
  it("works with no storage at all", () => {
    const st = createConversationStore(null);
    const a = st.save(msg("mem"))!;
    expect(st.get(a.id)?.title).toBe("mem");
    expect(st.failed()).toBe(true);
  });
});

describe("conversationContext", () => {
  it("gives plain user/assistant turns from the first user message", () => {
    expect(
      conversationContext([
        { role: "status", text: "Draft applied." },
        { role: "assistant", text: "Hello" },
        { role: "user", text: "build a car" },
        { role: "error", text: "boom" },
        { role: "assistant", text: "  " },
        { role: "assistant", text: "Done" },
      ]),
    ).toEqual([{ role: "user", content: "build a car" }, { role: "assistant", content: "Done" }]);
    expect(conversationContext([{ role: "assistant", text: "x" }])).toEqual([]);
  });
  it("keeps at most 40 turns, starting on a user turn", () => {
    const v = Array.from({ length: 61 }, (_, i) => ({ role: i % 2 ? ("assistant" as const) : ("user" as const), text: `t${i}` }));
    const out = conversationContext(v);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out[0]!.role).toBe("user");
    expect(out.at(-1)!.content).toBe("t60");
  });
});
