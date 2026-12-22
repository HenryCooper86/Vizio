import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_KEY, forgetKey, hostOf, loadKey, loadSettings, saveKey, saveSettings, SETTINGS_KEY, type StoredSettings } from "./settings";
import { PRESETS } from "./providers";

const base: StoredSettings = {
  preset: "groq", kind: "openai", baseUrl: PRESETS.groq.baseUrl, model: "openai/gpt-oss-120b", effort: "high",
  remember: true, tools: true, connected: true,
};
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("settings", () => {
  it("defaults to Claude Opus 5.5 with medium effort and nothing stored", () => {
    localStorage.clear();
    expect(loadSettings()).toMatchObject({ preset: "claude", model: "claude-opus-5-5", effort: "medium", remember: false, tools: null, connected: false });
    expect(localStorage.length).toBe(0);
  });
  it("round-trips and never holds the key", () => {
    expect(saveSettings(base)).toBe(true);
    expect(loadSettings()).toEqual(base);
    expect(localStorage.getItem(SETTINGS_KEY)).not.toMatch(/key/i);
  });
  it("falls back to the default on a damaged or unsafe record", () => {
    localStorage.setItem(SETTINGS_KEY, "{nope");
    expect(loadSettings().preset).toBe("claude");
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...base, v: 1, baseUrl: "http://evil.test" }));
    expect(loadSettings().preset).toBe("claude");
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...base, v: 1, preset: "constructor" }));
    expect(loadSettings().preset).toBe("claude");
  });
  it("repairs an unknown effort to medium", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...base, v: 1, effort: "max" }));
    expect(loadSettings().effort).toBe("medium");
  });
});

describe("the key", () => {
  it("is offered only for its own host", () => {
    saveKey("api.groq.com", "k1");
    expect(loadKey("api.groq.com")).toBe("k1");
    expect(loadKey("api.openai.com")).toBe("");
    expect(loadKey("")).toBe("");
    expect(JSON.parse(localStorage.getItem(AI_KEY)!)).toEqual({ v: 2, host: "api.groq.com", key: "k1" });
    forgetKey();
    expect(loadKey("api.groq.com")).toBe("");
  });
  it("hostOf is the Claude host or the base URL's", () => {
    expect(hostOf({ kind: "anthropic", baseUrl: "" })).toBe("api.anthropic.com");
    expect(hostOf({ kind: "openai", baseUrl: "http://localhost:11434/v1" })).toBe("localhost:11434");
    expect(hostOf({ kind: "openai", baseUrl: "nonsense" })).toBe("");
  });
  it("migrates the old { settings, key } record once", () => {
    localStorage.setItem(AI_KEY, JSON.stringify({ settings: { preset: "deepseek", kind: "openai", baseUrl: PRESETS.deepseek.baseUrl, model: "deepseek-chat" }, key: "old" }));
    const s = loadSettings();
    expect(s).toMatchObject({ preset: "deepseek", model: "deepseek-flash", effort: "medium", remember: true });
    expect(loadKey("api.deepseek.com")).toBe("old");
    expect(JSON.parse(localStorage.getItem(AI_KEY)!).v).toBe(2);
    expect(loadSettings()).toEqual(s); // second load reads the new record
  });
});

describe("blocked storage", () => {
  it("never throws and reports failure", () => {
    for (const m of ["getItem", "setItem", "removeItem"] as const)
      vi.spyOn(Storage.prototype, m).mockImplementation(() => {
        throw new Error("blocked");
      });
    expect(loadSettings().preset).toBe("claude");
    expect(saveSettings(base)).toBe(false);
    expect(saveKey("h", "k")).toBe(false);
    expect(loadKey("h")).toBe("");
    expect(() => forgetKey()).not.toThrow();
  });
});
