import { providerById } from "../../shared/assistant-providers.js";
import type { ChatMessage } from "./client";
const PREFIX = "vizio.assistant.chat.v1.";
const MAX_MESSAGES = 80;
const MAX_CHARS = 100_000;
// Persist only visible chat text. Model credentials, project snapshots and executable
// proposals are deliberately excluded, including when loading older/corrupt data.
function normalize(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: ChatMessage[] = [];
  let remaining = MAX_CHARS;
  for (const item of value.slice(-MAX_MESSAGES).reverse()) {
    if (
      !item ||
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
function key(projectId: string) {
  return PREFIX + encodeURIComponent(projectId);
}
export type ConversationMeta = { provider: string | null; boundary: number };
export function loadConversationState(
  projectId: string,
): { messages: ChatMessage[] } & ConversationMeta {
  const empty = { messages: [] as ChatMessage[], provider: null, boundary: 0 };
  try {
    const raw = localStorage.getItem(key(projectId));
    if (!raw || raw.length > 700_000) return empty;
    const data = JSON.parse(raw);
    if (Array.isArray(data)) return { ...empty, messages: normalize(data) };
    if (data?.version !== 2 || !Array.isArray(data.messages)) return empty;
    const messages = normalize(data.messages);
    const provider = providerById(data.provider) ? data.provider : null;
    const boundary = Number.isInteger(data.boundary)
      ? Math.max(
          0,
          Math.min(
            messages.length,
            data.boundary - (data.messages.length - messages.length),
          ),
        )
      : messages.length;
    return { messages, provider, boundary };
  } catch {
    return empty;
  }
}
export function loadConversation(projectId: string): ChatMessage[] {
  return loadConversationState(projectId).messages;
}
export function saveConversation(
  projectId: string,
  messages: ChatMessage[],
  meta?: ConversationMeta,
): boolean {
  try {
    const safe = normalize(messages);
    const provider =
      meta && providerById(meta.provider ?? "") ? meta.provider : null;
    const boundary =
      meta && Number.isInteger(meta.boundary)
        ? Math.max(
            0,
            Math.min(
              safe.length,
              meta.boundary - (messages.length - safe.length),
            ),
          )
        : 0;
    localStorage.setItem(
      key(projectId),
      JSON.stringify(
        meta ? { version: 2, messages: safe, provider, boundary } : safe,
      ),
    );
    return true;
  } catch {
    return false;
  }
}
export function clearConversation(projectId: string): boolean {
  try {
    localStorage.removeItem(key(projectId));
    return true;
  } catch {
    return false;
  }
}
