import { providerById } from "../../shared/assistant-providers.js";
import { createId } from "../model/id";
import type { ChatMessage } from "./client";

// Multi-conversation archive per project. Only visible chat text and the
// provider history boundary are persisted. Model credentials, project
// snapshots and executable proposals are deliberately excluded, including
// when loading older or corrupt data.
const STORE_PREFIX = "vizio.assistant.chats.v1.";
const LEGACY_PREFIX = "vizio.assistant.chat.v1.";
const MAX_RAW_CHARS = 700_000;

export const CONVERSATION_LIMITS = {
  maxConversations: 12,
  maxMessages: 80,
  maxNameChars: 60,
  maxConversationChars: 100_000,
  maxTotalChars: 200_000,
} as const;

export const DEFAULT_CONVERSATION_NAME = "New chat";
export const LEGACY_CONVERSATION_NAME = "Imported chat";

export type ConversationRecord = {
  id: string;
  name: string;
  messages: ChatMessage[];
  /** Provider used for the history after `boundary`; null when never sent. */
  provider: string | null;
  /** Messages before this index came from other providers and are not sent. */
  boundary: number;
  updatedAt: number;
};

export type ConversationArchive = {
  conversations: ConversationRecord[];
  activeId: string | null;
};

export type ConversationHistoryMeta = {
  provider: string | null;
  boundary: number;
};

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

/**
 * Binds a panel writer to its project and deletion state. Nonzero generations
 * permanently mark deleted project IDs; creating/importing a concept uses a
 * fresh ID rather than reopening a deleted archive.
 */
export type ConversationSession = { projectId: string; epoch: number };

const EPOCH_PREFIX = "vizio.assistant.chats.epoch.";

/** Reads the persisted clear-generation; null when storage is unreadable. */
function readClearEpoch(projectId: string): number | null {
  try {
    const raw = localStorage.getItem(EPOCH_PREFIX + encodeURIComponent(projectId));
    if (raw === null) return 0;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

/** An archive together with the writer session bound to its acquisition. */
export type ConversationLoad = {
  archive: ConversationArchive;
  session: ConversationSession;
};

/**
 * Binds the writer before reading its archive. Reads and writes both reject
 * deleted IDs, including panels acquired while deletion is still in progress.
 */
export function loadConversationSession(
  projectId: string,
): ConversationLoad {
  const epoch = readClearEpoch(projectId) ?? 0;
  return {
    archive: loadConversations(projectId),
    session: { projectId, epoch },
  };
}


function emptyArchive(): ConversationArchive {
  return { conversations: [], activeId: null };
}

function normalizeMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: ChatMessage[] = [];
  let remaining = CONVERSATION_LIMITS.maxConversationChars;
  const recent = value.slice(-CONVERSATION_LIMITS.maxMessages);
  for (let index = recent.length - 1; index >= 0; index--) {
    const item = recent[index];
    if (!isJsonObject(item)) continue;
    if (
      (item.role !== "user" && item.role !== "assistant") ||
      typeof item.content !== "string" ||
      !item.content.trim()
    )
      continue;
    if (item.content.length > remaining) break;
    messages.unshift({ role: item.role, content: item.content });
    remaining -= item.content.length;
  }
  return messages;
}

function sanitizeProvider(value: unknown): string | null {
  return typeof value === "string" && providerById(value) ? value : null;
}

function cleanName(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_CONVERSATION_NAME;
  const name = value.trim().slice(0, CONVERSATION_LIMITS.maxNameChars);
  return name || DEFAULT_CONVERSATION_NAME;
}

/** Keeps the boundary aligned when normalization drops the oldest messages. */
function clampBoundary(
  boundary: unknown,
  rawLength: number,
  messages: ChatMessage[],
): number {
  if (typeof boundary !== "number" || !Number.isInteger(boundary))
    return messages.length;
  const shifted = boundary - (rawLength - messages.length);
  return Math.max(0, Math.min(messages.length, shifted));
}

function sanitizeRecord(value: unknown): ConversationRecord | null {
  if (!isJsonObject(value)) return null;
  if (typeof value.id !== "string" || !value.id.trim()) return null;
  const raw = Array.isArray(value.messages) ? value.messages : [];
  const messages = normalizeMessages(raw);
  return {
    id: value.id,
    name: cleanName(value.name),
    messages,
    provider: sanitizeProvider(value.provider),
    boundary: clampBoundary(value.boundary, raw.length, messages),
    updatedAt:
      typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : 0,
  };
}

function mostRecent(conversations: ConversationRecord[]) {
  let candidate: ConversationRecord | null = null;
  for (const conversation of conversations) {
    if (!candidate || conversation.updatedAt >= candidate.updatedAt)
      candidate = conversation;
  }
  return candidate;
}

function sanitizeArchive(value: unknown): ConversationArchive {
  if (!isJsonObject(value) || value.version !== 1) return emptyArchive();
  const listed = value.conversations;
  if (!Array.isArray(listed)) return emptyArchive();
  const conversations: ConversationRecord[] = [];
  const seen = new Set<string>();
  for (const entry of listed) {
    const record = sanitizeRecord(entry);
    if (!record || seen.has(record.id)) continue;
    seen.add(record.id);
    conversations.push(record);
  }
  if (!conversations.length) return emptyArchive();
  const activeId =
    typeof value.activeId === "string" &&
    conversations.some((conversation) => conversation.id === value.activeId)
      ? value.activeId
      : (mostRecent(conversations)?.id ?? null);
  return { conversations, activeId };
}

function oldestFirst(conversations: ConversationRecord[], keepId: string) {
  return conversations
    .map((conversation, index) => ({ conversation, index }))
    .filter(({ conversation }) => conversation.id !== keepId)
    .sort(
      (a, b) =>
        a.conversation.updatedAt - b.conversation.updatedAt ||
        a.index - b.index,
    )
    .map(({ conversation }) => conversation);
}

/**
 * Bounds aggregate storage: at most `maxConversations` chats, and at most
 * `maxTotalChars` of visible text across all chats. The active conversation
 * is never trimmed; the oldest-updated inactive chats give up their oldest
 * messages first, and chats beyond the count limit are dropped oldest-first.
 */
function boundArchive(archive: ConversationArchive): ConversationArchive {
  const activeId = archive.activeId ?? "";
  let conversations = [...archive.conversations];
  if (conversations.length > CONVERSATION_LIMITS.maxConversations) {
    const drop = new Set(
      oldestFirst(conversations, activeId)
        .slice(0, conversations.length - CONVERSATION_LIMITS.maxConversations)
        .map((conversation) => conversation.id),
    );
    conversations = conversations.filter(
      (conversation) => !drop.has(conversation.id),
    );
  }
  let total = conversations.reduce(
    (sum, conversation) =>
      sum +
      conversation.messages.reduce(
        (chars, message) => chars + message.content.length,
        0,
      ),
    0,
  );
  if (total > CONVERSATION_LIMITS.maxTotalChars) {
    const byId = new Map(
      conversations.map((conversation) => [
        conversation.id,
        { ...conversation },
      ]),
    );
    for (const conversation of oldestFirst(conversations, activeId)) {
      if (total <= CONVERSATION_LIMITS.maxTotalChars) break;
      const record = byId.get(conversation.id)!;
      while (
        total > CONVERSATION_LIMITS.maxTotalChars &&
        record.messages.length
      ) {
        total -= record.messages[0].content.length;
        record.messages = record.messages.slice(1);
        record.boundary = Math.max(0, record.boundary - 1);
      }
    }
    conversations = conversations.map(
      (conversation) => byId.get(conversation.id) ?? conversation,
    );
  }
  return { conversations, activeId: archive.activeId };
}

/** Reads the legacy single-chat record exactly once, for migration. */
function readLegacy(projectId: string): ConversationArchive {
  try {
    const raw = localStorage.getItem(
      LEGACY_PREFIX + encodeURIComponent(projectId),
    );
    if (!raw || raw.length > MAX_RAW_CHARS) return emptyArchive();
    const data: unknown = JSON.parse(raw);
    let messages: ChatMessage[];
    let provider: string | null = null;
    let boundary = 0;
    if (Array.isArray(data)) {
      messages = normalizeMessages(data);
      boundary = 0;
    } else if (isJsonObject(data) && data.version === 2) {
      const legacyMessages = data.messages;
      if (!Array.isArray(legacyMessages)) return emptyArchive();
      messages = normalizeMessages(legacyMessages);
      provider = sanitizeProvider(data.provider);
      boundary = clampBoundary(data.boundary, legacyMessages.length, messages);
    } else return emptyArchive();
    if (!messages.length) return emptyArchive();
    const record: ConversationRecord = {
      id: createId(),
      name: LEGACY_CONVERSATION_NAME,
      messages,
      provider,
      boundary,
      updatedAt: Date.now(),
    };
    return { conversations: [record], activeId: record.id };
  } catch {
    return emptyArchive();
  }
}

/**
 * Loads the project's chats. A legacy single-chat record migrates into one
 * named conversation, preserving its visible transcript and provider
 * boundary. The legacy record is only rewritten on the next successful save,
 * so a failed save never destroys it.
 */
export function loadConversations(projectId: string): ConversationArchive {
  const store = STORE_PREFIX + encodeURIComponent(projectId);
  try {
    if (readClearEpoch(projectId) !== 0) return emptyArchive();
    const raw = localStorage.getItem(store);
    if (raw !== null) {
      // A present (even unreadable) archive shadows legacy data: migration
      // already happened, so deleted chats must not resurrect it.
      if (!raw || raw.length > MAX_RAW_CHARS) return emptyArchive();
      return sanitizeArchive(JSON.parse(raw));
    }
  } catch {
    return emptyArchive();
  }
  return readLegacy(projectId);
}

export function saveConversations(
  projectId: string,
  archive: ConversationArchive,
  session?: ConversationSession,
): boolean {
  const store = STORE_PREFIX + encodeURIComponent(projectId);
  const legacy = LEGACY_PREFIX + encodeURIComponent(projectId);
  if (
    readClearEpoch(projectId) !== 0 ||
    (session && (session.projectId !== projectId || session.epoch !== 0))
  ) {
    // A freshly acquired session cannot reopen an ID being deleted elsewhere.
    return false;
  }
  try {
    const bounded = boundArchive(
      sanitizeArchive({
        version: 1,
        activeId: archive.activeId,
        conversations: archive.conversations,
      }),
    );
    localStorage.setItem(
      store,
      JSON.stringify({
        version: 1,
        activeId: bounded.activeId,
        conversations: bounded.conversations,
      }),
    );
    // Deletion can complete in another tab between the check and this write.
    // No writer is valid for a deleted ID, so remove any overlapping payload.
    if (readClearEpoch(projectId) !== 0) {
      localStorage.removeItem(store);
      return false;
    }
    // The archive now owns this project's chats; retire the legacy record.
    try {
      localStorage.removeItem(legacy);
    } catch {
      /* The saved archive already shadows it. */
    }
    return true;
  } catch {
    return false;
  }
}

export function activeConversation(
  archive: ConversationArchive,
): ConversationRecord | null {
  if (!archive.activeId) return null;
  return (
    archive.conversations.find(
      (conversation) => conversation.id === archive.activeId,
    ) ?? null
  );
}

/** Creates a chat, makes it active, and retains every existing chat. */
export function startConversation(
  archive: ConversationArchive,
  name?: string,
): { archive: ConversationArchive; record: ConversationRecord } {
  const record: ConversationRecord = {
    id: createId(),
    name: cleanName(name),
    messages: [],
    provider: null,
    boundary: 0,
    updatedAt: Date.now(),
  };
  const next = boundArchive({
    conversations: [...archive.conversations, record],
    activeId: record.id,
  });
  const stored =
    next.conversations.find(
      (conversation) => conversation.id === record.id,
    ) ?? record;
  return { archive: next, record: stored };
}

export function renameConversation(
  archive: ConversationArchive,
  conversationId: string,
  name: string,
): ConversationArchive {
  return {
    ...archive,
    conversations: archive.conversations.map((conversation) =>
      conversation.id === conversationId
        ? { ...conversation, name: cleanName(name) }
        : conversation,
    ),
  };
}

/** Removes a chat for good; the most recent remaining chat becomes active. */
export function deleteConversation(
  archive: ConversationArchive,
  conversationId: string,
): ConversationArchive {
  const conversations = archive.conversations.filter(
    (conversation) => conversation.id !== conversationId,
  );
  const activeId =
    archive.activeId === conversationId
      ? (mostRecent(conversations)?.id ?? null)
      : archive.activeId;
  return { conversations, activeId };
}

/** Replaces one chat's transcript, keeping its boundary aligned and bounded. */
export function setConversationHistory(
  archive: ConversationArchive,
  conversationId: string,
  messages: ChatMessage[],
  meta: ConversationHistoryMeta,
): ConversationArchive {
  if (!archive.conversations.some((c) => c.id === conversationId)) {
    return archive;
  }
  return {
    ...archive,
    conversations: archive.conversations.map((conversation) => {
      if (conversation.id !== conversationId) return conversation;
      const bounded = normalizeMessages(messages);
      return {
        ...conversation,
        messages: bounded,
        provider: sanitizeProvider(meta.provider),
        boundary: clampBoundary(meta.boundary, messages.length, bounded),
        updatedAt: Date.now(),
      };
    }),
  };
}

/** Derives a short chat name from the first message of a conversation. */
export function nameFromMessage(text: string): string {
  const line = text.trim().replace(/\s+/g, " ");
  if (!line) return DEFAULT_CONVERSATION_NAME;
  return line.length > 40 ? `${line.slice(0, 39)}…` : line;
}

/**
 * Marks a deleted project ID before removing current and legacy chat records.
 * The tombstone is permanent: new concepts/imports receive fresh IDs. Failed
 * cleanup remains explicit, and readers/writers cannot reopen the deleted ID.
 */
export function clearProjectConversations(projectId: string): boolean {
  const epoch = EPOCH_PREFIX + encodeURIComponent(projectId);
  const legacy = LEGACY_PREFIX + encodeURIComponent(projectId);
  const store = STORE_PREFIX + encodeURIComponent(projectId);
  const current = readClearEpoch(projectId);
  if (current === null) return false;
  try {
    localStorage.setItem(epoch, String(current + 1));
  } catch {
    return false;
  }
  try {
    localStorage.removeItem(legacy);
  } catch {
    return false;
  }
  try {
    localStorage.removeItem(store);
  } catch {
    return false;
  }
  return true;
}
