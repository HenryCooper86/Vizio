import { beforeEach, afterEach, expect, it, vi } from "vitest";
import {
  loadConversationState,
  clearConversation,
  loadConversation,
  saveConversation,
} from "./conversations";
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());
it("stores visible messages per project and strips other fields", () => {
  const message = {
    role: "user" as const,
    content: "Add a camera",
    apiKey: "secret",
    edits: { operations: [] },
  };
  expect(saveConversation("project-a", [message])).toBe(true);
  expect(loadConversation("project-a")).toEqual([
    { role: "user", content: "Add a camera" },
  ]);
  expect(loadConversation("project-b")).toEqual([]);
  expect(
    localStorage.getItem("vizio.assistant.chat.v1.project-a"),
  ).not.toContain("secret");
  expect(clearConversation("project-a")).toBe(true);
  expect(loadConversation("project-a")).toEqual([]);
});
it("tolerates invalid storage and retains at most 80 recent messages", () => {
  localStorage.setItem("vizio.assistant.chat.v1.bad", "{bad");
  expect(loadConversation("bad")).toEqual([]);
  saveConversation(
    "a",
    Array.from({ length: 100 }, (_, i) => ({
      role: "user",
      content: String(i),
    })),
  );
  expect(loadConversation("a")).toHaveLength(80);
  expect(loadConversation("a")[0].content).toBe("20");
});
it("reports unavailable storage without discarding in-memory UI state", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("Full");
  });
  expect(saveConversation("a", [{ role: "user", content: "hello" }])).toBe(
    false,
  );
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error("Blocked");
  });
  expect(loadConversation("a")).toEqual([]);
});
it("persists a provider history boundary, strips secret metadata, and migrates legacy arrays", () => {
  const messages = [
    { role: "user" as const, content: "Earlier question" },
    { role: "assistant" as const, content: "Earlier answer" },
  ];
  saveConversation("boundary", messages, {
    provider: "groq",
    boundary: 2,
    apiKey: "never-archive",
    reasoning: "private",
  } as never);
  expect(loadConversationState("boundary")).toEqual({
    messages,
    provider: "groq",
    boundary: 2,
  });
  expect(JSON.stringify(localStorage)).not.toMatch(/never-archive|private/);
  localStorage.setItem(
    "vizio.assistant.chat.v1.legacy",
    JSON.stringify(messages),
  );
  expect(loadConversationState("legacy")).toEqual({
    messages,
    provider: null,
    boundary: 0,
  });
});
