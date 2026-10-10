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
export function loadConversation(projectId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(key(projectId));
    if (!raw || raw.length > 700_000) return [];
    return normalize(JSON.parse(raw));
  } catch {
    return [];
  }
}
export function saveConversation(
  projectId: string,
  messages: ChatMessage[],
): boolean {
  try {
    localStorage.setItem(key(projectId), JSON.stringify(normalize(messages)));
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
