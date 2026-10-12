import { providerById } from "../../shared/assistant-providers.js";
export type Connection = {
  provider: string;
  model: string;
  baseUrl: string;
  tools: boolean | null;
};
export type RequestSettings = Connection & { apiKey: string };
export const SETTINGS_KEY = "vizio.assistant.settings.v1";
export const keyStorageKey = (provider: string) =>
  `vizio.assistant.key.${provider}`;
export function validBase(value: string) {
  try {
    const u = new URL(value);
    return (
      value.length <= 2048 &&
      !/[%\\\s]/.test(value) &&
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      u.href.replace(/\/+$/, "") === value.replace(/\/+$/, "")
    );
  } catch {
    return false;
  }
}
const validKey = (key: unknown): key is string =>
  typeof key === "string" && /^[\x21-\x7e]{1,4096}$/.test(key);
const defaults = (provider = "openai"): Connection => ({
  provider,
  model: "",
  baseUrl: providerById(provider)!.baseUrl,
  tools: null,
});
/** Device configuration is separate from project and chat data. Keys are opt-in. */
export function createSettings(storage: Storage | null) {
  const read = (name: string) => {
    try {
      return storage?.getItem(name) ?? null;
    } catch {
      return null;
    }
  };
  const write = (name: string, value: string) => {
    try {
      storage?.setItem(name, value);
    } catch {
      /* Session keeps working. */
    }
  };
  const remove = (name: string) => {
    try {
      storage?.removeItem(name);
    } catch {
      /* Session keeps working. */
    }
  };
  const connections = new Map<string, Connection>();
  const keys = new Map<string, { key: string; remember: boolean }>();
  let connection = defaults();
  try {
    const raw = read(SETTINGS_KEY);
    const stored = raw && raw.length <= 64_000 ? JSON.parse(raw) : null;
    if (
      stored?.version === 1 &&
      stored.connections &&
      typeof stored.connections === "object"
    ) {
      for (const [provider, value] of Object.entries(stored.connections)) {
        const v = value as Record<string, unknown>;
        if (
          providerById(provider) &&
          v &&
          typeof v.model === "string" &&
          v.model.length <= 200 &&
          !/[\u0000-\u001f\u007f]/.test(v.model) &&
          typeof v.baseUrl === "string" &&
          validBase(v.baseUrl)
        )
          connections.set(provider, {
            provider,
            model: v.model,
            baseUrl: v.baseUrl,
            tools: null,
          });
      }
      if (providerById(stored.provider))
        connection =
          connections.get(stored.provider) ?? defaults(stored.provider);
    }
  } catch {
    /* Malformed settings use defaults. */
  }
  function keySlot() {
    let slot = keys.get(connection.provider);
    if (!slot) {
      const stored = read(keyStorageKey(connection.provider));
      slot = {
        key: validKey(stored) ? stored : "",
        remember: validKey(stored),
      };
      keys.set(connection.provider, slot);
    }
    return slot;
  }
  const listeners = new Set<() => void>();
  function makeSnapshot() {
    const slot = keySlot();
    return Object.freeze({
      connection: Object.freeze({ ...connection }),
      key: slot.key,
      remember: slot.remember,
    });
  }
  let snapshot = makeSnapshot();
  function changed() {
    snapshot = makeSnapshot();
    listeners.forEach((listener) => listener());
  }
  function persist() {
    const safe = Object.fromEntries(
      [...connections]
        .filter(([, c]) => validBase(c.baseUrl))
        .map(([id, c]) => [id, { model: c.model, baseUrl: c.baseUrl }]),
    );
    write(
      SETTINGS_KEY,
      JSON.stringify({
        version: 1,
        provider: connection.provider,
        connections: safe,
      }),
    );
  }
  return {
    get: () => snapshot.connection,
    getKey: () => snapshot.key,
    remembersKey: () => snapshot.remember,
    snapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(patch: Partial<Connection>) {
      const provider = patch.provider ?? connection.provider;
      if (!providerById(provider)) throw Error("Choose a supported provider.");
      const switched = provider !== connection.provider;
      let next = {
        ...(switched
          ? (connections.get(provider) ?? defaults(provider))
          : connection),
        ...patch,
        provider,
      };
      if (
        typeof next.model !== "string" ||
        next.model.length > 200 ||
        /[\u0000-\u001f\u007f]/.test(next.model)
      )
        throw Error("Enter a valid model ID.");
      if (typeof next.baseUrl !== "string" || next.baseUrl.length > 2048)
        throw Error("Enter a valid Base URL.");
      if (next.tools !== null && typeof next.tools !== "boolean")
        throw Error("Invalid tool capability.");
      if (
        switched ||
        next.model !== connection.model ||
        next.baseUrl !== connection.baseUrl
      )
        next = { ...next, tools: null };
      connection = next;
      connections.set(provider, next);
      persist();
      changed();
    },
    setKey(key: string, remember: boolean) {
      if (key && !validKey(key)) throw Error("Enter a valid API key.");
      if (key !== keySlot().key) {
        connection = { ...connection, tools: null };
        connections.set(connection.provider, connection);
      }
      keys.set(connection.provider, { key, remember: !!remember });
      if (remember && key) write(keyStorageKey(connection.provider), key);
      else remove(keyStorageKey(connection.provider));
      changed();
    },
    forgetKey() {
      keys.set(connection.provider, { key: "", remember: false });
      remove(keyStorageKey(connection.provider));
      connection = { ...connection, tools: null };
      connections.set(connection.provider, connection);
      changed();
    },
  };
}
export type SettingsStore = ReturnType<typeof createSettings>;
