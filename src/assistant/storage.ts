// The only place the key may rest: `vizio-maker-v1:ai`, after the explicit
// "Remember on this device" opt-in. Every access is wrapped.

import { checkBaseUrl, keyOptional, PRESETS, type PresetId, type ProviderSettings } from "./providers";

export const AI_KEY = "vizio-maker-v1:ai";

export function loadSaved(): { settings: ProviderSettings; key: string } | null {
  try {
    const raw = globalThis.localStorage?.getItem(AI_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    const s = j?.settings;
    if (
      !s || typeof j.key !== "string" || !Object.hasOwn(PRESETS, s.preset) || (!j.key && !keyOptional(s)) ||
      (s.kind !== "anthropic" && s.kind !== "openai") ||
      typeof s.baseUrl !== "string" || typeof s.model !== "string" ||
      (s.baseUrl !== "" && checkBaseUrl(s.baseUrl) !== "ok")
    )
      return null;
    return { settings: { preset: s.preset as PresetId, kind: s.kind, baseUrl: s.baseUrl, model: s.model }, key: j.key };
  } catch {
    return null;
  }
}

export function save(settings: ProviderSettings, key: string): boolean {
  try {
    globalThis.localStorage.setItem(AI_KEY, JSON.stringify({ settings, key }));
    return true;
  } catch {
    return false;
  }
}

export function forget(): void {
  try {
    globalThis.localStorage?.removeItem(AI_KEY);
  } catch {
    /* nothing stored that we can reach */
  }
}
