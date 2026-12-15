import { afterEach, describe, expect, it, vi } from "vitest";
import { PRESETS, type ProviderSettings } from "./providers";
import { AI_KEY, forget, loadSaved, save } from "./storage";

const s: ProviderSettings = { preset: "claude", kind: "anthropic", baseUrl: PRESETS.claude.baseUrl, model: "m" };
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("key storage", () => {
  it("stores nothing unless save is called", () => {
    // Start from empty storage: the test setup leaves its own settings there (src/test/setup.ts).
    localStorage.clear();
    expect(loadSaved()).toBeNull();
    expect(localStorage.length).toBe(0);
  });
  it("saves, loads and forgets", () => {
    expect(save(s, "k1")).toBe(true);
    expect(localStorage.getItem(AI_KEY)).toContain("k1");
    expect(loadSaved()).toEqual({ settings: s, key: "k1" });
    forget();
    expect(loadSaved()).toBeNull();
    expect(localStorage.getItem(AI_KEY)).toBeNull();
  });
  it("uses the documented storage key", () => expect(AI_KEY).toBe("vizio-maker-v1:ai"));
  it("returns false when storage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(save(s, "k")).toBe(false);
  });
  it("survives storage that throws on read and remove", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadSaved()).toBeNull();
    expect(() => forget()).not.toThrow();
  });
  it("ignores corrupt or wrong-shaped records", () => {
    localStorage.setItem(AI_KEY, "{nope");
    expect(loadSaved()).toBeNull();
    localStorage.setItem(AI_KEY, JSON.stringify({ settings: { preset: "x", kind: "openai", baseUrl: "", model: "" }, key: "k" }));
    expect(loadSaved()).toBeNull();
  });
  it("keeps an Ollama entry with no key, but no other preset without one", () => {
    const o: ProviderSettings = { preset: "ollama", kind: "openai", baseUrl: PRESETS.ollama.baseUrl, model: "llama3" };
    save(o, "");
    expect(loadSaved()).toEqual({ settings: o, key: "" });
    save(s, "");
    expect(loadSaved()).toBeNull();
  });
  it("rejects inherited preset names and unsafe saved URLs", () => {
    localStorage.setItem(AI_KEY, JSON.stringify({ settings: { preset: "constructor", kind: "openai", baseUrl: "", model: "" }, key: "k" }));
    expect(loadSaved()).toBeNull();
    localStorage.setItem(AI_KEY, JSON.stringify({ settings: { preset: "custom", kind: "openai", baseUrl: "http://evil.test", model: "m" }, key: "k" }));
    expect(loadSaved()).toBeNull();
  });
});
