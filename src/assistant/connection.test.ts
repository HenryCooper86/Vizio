import { afterEach, describe, expect, it, vi } from "vitest";
import { listModels, probeTools } from "./connection";
import type { ProviderSettings } from "./providers";

const KEY = "sk-test-SECRET-123";
const bad: ProviderSettings[] = [
  { preset: "custom", kind: "openai", baseUrl: "", model: "m", effort: "medium" },
  { preset: "custom", kind: "openai", baseUrl: "http://a.test/v1", model: "m", effort: "medium" },
];

afterEach(() => vi.unstubAllGlobals());

describe("connection calls never send the key to a bad address", () => {
  it.each(bad)("probeTools and listModels refuse %j before any fetch", async (s) => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const ctl = new AbortController();
    await expect(probeTools(s, KEY, ctl.signal)).rejects.toMatchObject({ name: "ChatFailure" });
    await expect(listModels(s, KEY, ctl.signal)).rejects.toMatchObject({ name: "ChatFailure" });
    expect(f).not.toHaveBeenCalled();
  });
});
