// What the assistant remembers on this device. Two records:
//   vizio-maker-v1:ai-settings  provider, model, effort and flags; never the key; always saved.
//   vizio-maker-v1:ai           the key, only after "Remember on this device", with the host it
//                               belongs to, so it is never offered to another server.
// Every access is wrapped: with site data blocked the session lives in memory.
// The key is never logged. (src/storage/store.ts reads only `vizio-maker-v1:design:` keys and its
// own index, so neither record, nor the conversations, is ever mistaken for a design.)

import { checkBaseUrl, EFFORTS, PRESETS, type Effort, type PresetId, type ProviderSettings, REPLACED_MODELS } from "./providers";

export const SETTINGS_KEY = "vizio-maker-v1:ai-settings";
export const AI_KEY = "vizio-maker-v1:ai";

export type StoredSettings = ProviderSettings & {
  /** "Remember on this device": the key may rest in storage. */
  remember: boolean;
  /** The last tool-calling probe's answer; null when untested. */
  tools: boolean | null;
  /** A request on exactly these settings and key succeeded. */
  connected: boolean;
};

/** Where the key would go: the host a request is sent to. */
export function hostOf(s: Pick<ProviderSettings, "kind" | "baseUrl">): string {
  if (s.kind === "anthropic") return "api.anthropic.com";
  try {
    return new URL(s.baseUrl.trim()).host;
  } catch {
    return "";
  }
}

export const defaultSettings = (): StoredSettings => ({
  preset: "claude",
  kind: PRESETS.claude.kind,
  baseUrl: PRESETS.claude.baseUrl,
  model: PRESETS.claude.model,
  effort: "medium",
  remember: false,
  tools: null,
  connected: false,
});

const store = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** A record's settings if they hold together, else null. */
function readSettings(s: any): ProviderSettings | null {
  if (
    !s || typeof s !== "object" || !Object.hasOwn(PRESETS, s.preset) ||
    (s.kind !== "anthropic" && s.kind !== "openai") ||
    typeof s.baseUrl !== "string" || typeof s.model !== "string" ||
    (s.baseUrl !== "" && checkBaseUrl(s.baseUrl) !== "ok")
  )
    return null;
  const effort: Effort = EFFORTS.includes(s.effort) ? s.effort : "medium";
  return { preset: s.preset as PresetId, kind: s.kind, baseUrl: s.baseUrl.slice(0, 500), model: (REPLACED_MODELS[s.preset as PresetId]?.[s.model] ?? s.model).slice(0, 200), effort };
}

const readJson = (key: string): any => {
  try {
    const raw = store()?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export function loadSettings(): StoredSettings {
  const j = readJson(SETTINGS_KEY);
  const s = j && j.v === 1 ? readSettings(j) : null;
  if (s) return { ...s, remember: j.remember === true, tools: typeof j.tools === "boolean" ? j.tools : null, connected: j.connected === true };
  // The old record held settings and key together: its settings move over once, its key stays put
  // (and is rewritten as the new key record when the maker next saves with "remember").
  const old = readJson(AI_KEY);
  const o = old && !("v" in old) ? readSettings(old.settings) : null;
  if (o && typeof old.key === "string") {
    const migrated: StoredSettings = { ...o, remember: true, tools: null, connected: false };
    if (saveSettings(migrated) && !saveKey(hostOf(o), old.key)) forgetKey();
    return migrated;
  }
  return defaultSettings();
}

export function saveSettings(s: StoredSettings): boolean {
  try {
    const { preset, kind, baseUrl, model, effort, remember, tools, connected } = s;
    store()!.setItem(SETTINGS_KEY, JSON.stringify({ v: 1, preset, kind, baseUrl, model, effort, remember, tools, connected }));
    return true;
  } catch {
    return false;
  }
}

/** The remembered key, only if it was saved for this host. */
export function loadKey(host: string): string {
  const j = readJson(AI_KEY);
  return j && j.v === 2 && host && j.host === host && typeof j.key === "string" ? j.key : "";
}

export function saveKey(host: string, key: string): boolean {
  try {
    store()!.setItem(AI_KEY, JSON.stringify({ v: 2, host, key }));
    return true;
  } catch {
    return false;
  }
}

export function forgetKey(): void {
  try {
    store()?.removeItem(AI_KEY);
  } catch {
    /* nothing stored that we can reach */
  }
}
