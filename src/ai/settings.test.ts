import { beforeEach, expect, it, vi } from "vitest";
import { createSettings, SETTINGS_KEY, keyStorageKey } from "./settings";
beforeEach(() => localStorage.clear());
it("keeps regular and subscription credentials independent and session-only by default", () => {
  const store = createSettings(localStorage);
  store.set({ provider: "minimax" });
  store.setKey("regular-key", false);
  store.set({ provider: "minimax-token" });
  expect(store.getKey()).toBe("");
  store.setKey("plan-key", false);
  store.set({ provider: "minimax" });
  expect(store.getKey()).toBe("regular-key");
  expect(JSON.stringify(localStorage)).not.toMatch(/regular-key|plan-key/);
  expect(createSettings(localStorage).getKey()).toBe("");
});
it("remembers and forgets only the explicitly chosen preset", () => {
  const store = createSettings(localStorage);
  store.setKey("remembered-key", true);
  expect(createSettings(localStorage).getKey()).toBe("remembered-key");
  store.set({ provider: "openrouter" });
  store.setKey("router-key", true);
  store.forgetKey();
  expect(localStorage.getItem(keyStorageKey("openrouter"))).toBeNull();
  store.set({ provider: "openai" });
  expect(store.getKey()).toBe("remembered-key");
  store.set({ tools: true });
  store.forgetKey();
  expect(store.get().tools).toBeNull();
  expect(store.getKey()).toBe("");
});
it("invalidates capability for changed fields or key and never trusts a persisted capability", () => {
  const store = createSettings(localStorage);
  store.setKey("key", false);
  for (const patch of [
    { model: "next-model" },
    { baseUrl: "https://compatible.example/v1" },
    { provider: "groq" },
  ]) {
    store.set({ tools: true });
    store.set(patch);
    expect(store.get().tools).toBeNull();
  }
  store.set({ tools: true });
  store.setKey("new-key", false);
  expect(store.get().tools).toBeNull();
  expect(createSettings(localStorage).get().tools).toBeNull();
});
it("has stable subscription snapshots and works with blocked storage", () => {
  const blocked = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("full");
    },
    removeItem() {
      throw Error("blocked");
    },
  } as unknown as Storage;
  const store = createSettings(blocked),
    listener = vi.fn();
  const off = store.subscribe(listener);
  expect(store.snapshot()).toBe(store.snapshot());
  store.setKey("session-key", true);
  store.set({ model: "mine" });
  expect(store.getKey()).toBe("session-key");
  expect(store.get().model).toBe("mine");
  expect(listener).toHaveBeenCalledTimes(2);
  off();
  store.forgetKey();
  expect(listener).toHaveBeenCalledTimes(2);
});
it("rejects malformed persisted settings, unsafe bases, invalid keys and unknown providers", () => {
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({
      version: 1,
      provider: "constructor",
      connections: {
        openai: {
          model: "x",
          baseUrl: "https://secret@evil.test/v1",
          tools: true,
        },
      },
    }),
  );
  const store = createSettings(localStorage);
  expect(store.get().provider).toBe("openai");
  expect(store.get().baseUrl).toBe("https://api.openai.com/v1");
  expect(() => store.set({ provider: "unknown" })).toThrow("provider");
  expect(() => store.setKey("bad key", true)).toThrow("API key");
  store.set({ baseUrl: "https://api.openai.com/v1?key=private-key" });
  expect(JSON.stringify(localStorage)).not.toContain("private-key");
});
