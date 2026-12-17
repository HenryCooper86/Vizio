// The saved conversations, a port of Schematica's archive. One key a
// conversation (`vizio-maker-v1:ai-chat:<id>`) so another tab's thread is
// never overwritten, and `vizio-maker-v1:ai-chat-active` for the open one.
// Only what the maker saw is kept: no provider payloads, keys, documents or
// design snapshots, so reopening a conversation never changes the design.
// A quota failure keeps the record in memory and `failed()` says so.

import type { ChatMessage } from "./providers";
import { emptyUsage, type Usage } from "./usage";

export const CHAT_PREFIX = "vizio-maker-v1:ai-chat:";
export const ACTIVE_KEY = "vizio-maker-v1:ai-chat-active";
export const MAX_CONVERSATIONS = 50;
export const MAX_VISIBLE = 200;
export const MAX_TEXT = 20_000;
const MAX_CONTEXT = 40;

export type VisibleRole = "user" | "assistant" | "status" | "error";
export type VisibleMessage = { role: VisibleRole; text: string };
export type Conversation = {
  version: 1;
  id: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  designId: string;
  designName: string;
  draft: string;
  visible: VisibleMessage[];
  totals: Usage;
};
/** What a caller gives to `save`: id, times and title are filled in. */
export type ConversationInput = Partial<Pick<Conversation, "id" | "designId" | "designName" | "draft">> & { visible: VisibleMessage[]; totals?: Partial<Usage> };

const ROLES: readonly VisibleRole[] = ["user", "assistant", "status", "error"];
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9-]{1,100}$/.test(id);
const time = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 8.64e15 ? v : 0);
const counter = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
const newId = () => `c-${(globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).slice(0, 36)}`;

function normalize(v: any): Conversation | null {
  if (
    !v || typeof v !== "object" || v.version !== 1 || !validId(v.id) || !Array.isArray(v.visible) ||
    !v.visible.every((m: any) => m && ROLES.includes(m.role) && typeof m.text === "string")
  )
    return null;
  const visible: VisibleMessage[] = v.visible.slice(-MAX_VISIBLE).map(({ role, text }: VisibleMessage) => ({ role, text: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text }));
  const draft = typeof v.draft === "string" ? v.draft : "";
  const title = (visible.find((m) => m.role === "user")?.text || draft).replace(/\s+/g, " ").trim().slice(0, 100);
  const t = v.totals ?? {};
  return {
    version: 1, id: v.id, createdAt: time(v.createdAt), updatedAt: time(v.updatedAt), title,
    designId: typeof v.designId === "string" ? v.designId.slice(0, 200) : "",
    designName: typeof v.designName === "string" ? v.designName.slice(0, 300) : "",
    draft, visible,
    totals: { input: counter(t.input), output: counter(t.output), cacheRead: counter(t.cacheRead), cacheWrite: counter(t.cacheWrite) },
  };
}

export function createConversationStore(storage: Storage | null) {
  // `memory` is the index: refreshed from storage on list/current, not on each save (a reply streaming saves often).
  let memory = new Map<string, Conversation>();
  let active: string | null = null;
  let readFailed = false;
  let metadataFailed = false;
  const unsaved = new Set<string>();

  function refresh() {
    if (!storage) return;
    try {
      const disk = new Map<string, Conversation>();
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(CHAT_PREFIX)) continue;
        try {
          const c = normalize(JSON.parse(storage.getItem(key) ?? "null"));
          if (c && key === CHAT_PREFIX + c.id) disk.set(c.id, c);
        } catch {
          /* skip only the malformed record */
        }
      }
      for (const id of unsaved) if (memory.has(id)) disk.set(id, memory.get(id)!);
      memory = disk;
      readFailed = false;
    } catch {
      readFailed = true;
    }
  }
  const get = (id: string): Conversation | null => {
    const c = memory.get(id);
    return c ? structuredClone(c) : null;
  };
  // Beyond the cap the least recently updated records go, never the one just saved.
  function evict(keep: string) {
    if (memory.size <= MAX_CONVERSATIONS) return;
    const stale = [...memory.values()]
      .filter((c) => c.id !== keep)
      .sort((a, b) => a.updatedAt - b.updatedAt || a.id.localeCompare(b.id))
      .slice(0, memory.size - MAX_CONVERSATIONS);
    for (const old of stale) {
      try {
        storage?.removeItem(CHAT_PREFIX + old.id);
      } catch {
        metadataFailed = true;
        continue;
      }
      memory.delete(old.id);
      unsaved.delete(old.id);
    }
  }
  function activate(id: string | null) {
    active = id;
    try {
      if (!storage) throw new Error("no storage");
      if (id) storage.setItem(ACTIVE_KEY, id);
      else storage.removeItem(ACTIVE_KEY);
      metadataFailed = false;
    } catch {
      metadataFailed = true;
    }
  }
  function save(value: ConversationInput): Conversation | null {
    if (!value.visible?.length && !value.draft?.trim()) return null;
    const previous = validId(value.id) ? get(value.id) : null;
    const now = Date.now();
    const rec = normalize({
      ...value, totals: { ...emptyUsage(), ...value.totals }, version: 1,
      id: previous?.id ?? (validId(value.id) ? value.id : newId()),
      createdAt: previous?.createdAt || now, updatedAt: now,
    });
    if (!rec) return null;
    memory.set(rec.id, rec);
    try {
      if (!storage) throw new Error("no storage");
      storage.setItem(CHAT_PREFIX + rec.id, JSON.stringify(rec));
      unsaved.delete(rec.id);
    } catch {
      unsaved.add(rec.id);
    }
    evict(rec.id);
    activate(rec.id);
    return structuredClone(rec);
  }

  refresh();
  try {
    active = storage?.getItem(ACTIVE_KEY) || null;
  } catch {
    readFailed = true;
  }

  return {
    get, save, activate,
    current: (): Conversation | null => {
      refresh();
      return active ? get(active) : null;
    },
    clearActive: () => activate(null),
    list(): Conversation[] {
      refresh();
      return [...memory.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)).map((c) => structuredClone(c));
    },
    /** Something could not be read or written: the archive may be incomplete or only in this tab. */
    failed: () => readFailed || metadataFailed || unsaved.size > 0,
    remove(id: string): boolean {
      if (!validId(id)) return false;
      try {
        storage?.removeItem(CHAT_PREFIX + id);
      } catch {
        metadataFailed = true;
        return false;
      }
      memory.delete(id);
      unsaved.delete(id);
      if (active === id) activate(null);
      return true;
    },
  };
}

export type ConversationStore = ReturnType<typeof createConversationStore>;

/** The plain user/assistant turns to resume from: no stale tool calls or provider blocks cross a session. */
export function conversationContext(visible: readonly VisibleMessage[]): ChatMessage[] {
  const turns = visible
    .filter((m): m is VisibleMessage & { role: "user" | "assistant" } => (m.role === "user" || m.role === "assistant") && m.text.trim() !== "")
    .map(({ role, text }) => ({ role, content: text }));
  const first = turns.findIndex((m) => m.role === "user");
  if (first < 0) return [];
  let out = turns.slice(first);
  if (out.length > MAX_CONTEXT) {
    out = out.slice(-MAX_CONTEXT);
    // Start on a user turn.
    const u = out.findIndex((m) => m.role === "user");
    out = u < 0 ? [] : out.slice(u);
  }
  return out;
}
