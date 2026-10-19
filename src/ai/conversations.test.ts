import { beforeEach, afterEach, expect, it, vi } from "vitest";
import {
  CONVERSATION_LIMITS,
  DEFAULT_CONVERSATION_NAME,
  LEGACY_CONVERSATION_NAME,
  activeConversation,
  clearProjectConversations,
  deleteConversation,
  loadConversations,
  nameFromMessage,
  loadConversationSession,
  renameConversation,
  saveConversations,
  setConversationHistory,
  startConversation,
  type ConversationArchive,
  type ConversationLoad,
} from "./conversations";

const STORE_KEY = "vizio.assistant.chats.v1.project-a";
const LEGACY_KEY = "vizio.assistant.chat.v1.project-a";

function message(content: string, role: "user" | "assistant" = "user") {
  return { role, content } as const;
}

function withHistory(
  archive: ConversationArchive,
  conversationId: string,
  contents: string[],
  meta: { provider: string | null; boundary: number },
) {
  return setConversationHistory(
    archive,
    conversationId,
    contents.map((content) => message(content)),
    meta,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("keeps several chats with distinct transcripts, boundaries, and names", () => {
  const first = startConversation({ conversations: [], activeId: null });
  const second = startConversation(first.archive);
  const renamed = renameConversation(
    withHistory(second.archive, first.record.id, ["Earlier question"], {
      provider: "groq",
      boundary: 0,
    }),
    first.record.id,
    "Mounting options",
  );
  const both = withHistory(renamed, second.record.id, ["Later question"], {
    provider: "openai",
    boundary: 0,
  });
  expect(saveConversations("project-a", both)).toBe(true);
  const reloaded = loadConversations("project-a");
  expect(reloaded.conversations).toHaveLength(2);
  const earlier = reloaded.conversations.find(
    (record) => record.id === first.record.id,
  )!;
  const later = reloaded.conversations.find(
    (record) => record.id === second.record.id,
  )!;
  expect(earlier).toMatchObject({
    name: "Mounting options",
    messages: [message("Earlier question")],
    provider: "groq",
  });
  expect(later).toMatchObject({
    name: DEFAULT_CONVERSATION_NAME,
    messages: [message("Later question")],
    provider: "openai",
  });
  expect(activeConversation(reloaded)!.id).toBe(second.record.id);
});

it("isolates chats per project", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  saveConversations(
    "project-a",
    withHistory(chat.archive, chat.record.id, ["Project A note"], {
      provider: "openai",
      boundary: 0,
    }),
  );
  expect(loadConversations("project-b").conversations).toHaveLength(0);
  expect(
    activeConversation(loadConversations("project-a"))!.messages,
  ).toEqual([message("Project A note")]);
});

it("strips credentials, attachments, and proposal fields from stored messages", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  const archive = setConversationHistory(
    chat.archive,
    chat.record.id,
    [
      {
        role: "user",
        content: "Add a camera",
        apiKey: "secret",
        edits: { operations: [] },
      } as never,
    ],
    { provider: "openai", boundary: 0 },
  );
  expect(saveConversations("project-a", archive)).toBe(true);
  expect(
    activeConversation(loadConversations("project-a"))!.messages,
  ).toEqual([message("Add a camera")]);
  expect(localStorage.getItem(STORE_KEY)).not.toContain("secret");
  expect(localStorage.getItem(STORE_KEY)).not.toContain("operations");
});

it("migrates a legacy v2 record with its transcript and provider boundary", () => {
  const messages = [
    message("Earlier question"),
    message("Earlier answer", "assistant"),
  ];
  localStorage.setItem(
    LEGACY_KEY,
    JSON.stringify({
      version: 2,
      messages: [...messages, { role: "system", content: "dropped" } as never],
      provider: "groq",
      boundary: 3,
      apiKey: "never-archive",
      reasoning: "private",
    }),
  );
  const migrated = loadConversations("project-a");
  expect(migrated.conversations).toHaveLength(1);
  expect(migrated.conversations[0]).toMatchObject({
    name: LEGACY_CONVERSATION_NAME,
    messages,
    provider: "groq",
    boundary: 2,
  });
  expect(activeConversation(migrated)!.id).toBe(migrated.conversations[0].id);
  // Migration only borrows the legacy transcript; saving retires the record.
  expect(saveConversations("project-a", migrated)).toBe(true);
  expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  expect(
    JSON.stringify(localStorage.getItem(STORE_KEY)),
  ).not.toMatch(/never-archive|private/);
});

it("migrates a legacy plain array as provider-neutral history", () => {
  localStorage.setItem(
    LEGACY_KEY,
    JSON.stringify([message("Legacy question")]),
  );
  const migrated = loadConversations("project-a");
  expect(migrated.conversations[0]).toMatchObject({
    name: LEGACY_CONVERSATION_NAME,
    messages: [message("Legacy question")],
    provider: null,
    boundary: 0,
  });
});

it("reports failed saves and never destroys the legacy record", () => {
  localStorage.setItem(LEGACY_KEY, JSON.stringify([message("Keep me")]));
  const migrated = loadConversations("project-a");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("Quota full");
  });
  expect(saveConversations("project-a", migrated)).toBe(false);
  expect(localStorage.getItem(LEGACY_KEY)).toContain("Keep me");
  // The in-memory session survives and still sees the legacy transcript.
  expect(
    activeConversation(loadConversations("project-a"))!.messages,
  ).toEqual([message("Keep me")]);
});

it("returns an empty session when storage reads fail", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error("Blocked");
  });
  expect(loadConversations("project-a")).toEqual({
    conversations: [],
    activeId: null,
  });
});

it("does not resurrect legacy content after a confirmed delete", () => {
  localStorage.setItem(
    LEGACY_KEY,
    JSON.stringify([message("Legacy question")]),
  );
  const migrated = loadConversations("project-a");
  saveConversations("project-a", migrated);
  saveConversations(
    "project-a",
    deleteConversation(migrated, migrated.conversations[0].id),
  );
  expect(loadConversations("project-a").conversations).toHaveLength(0);
  // Even a corrupt archive shadows legacy data instead of resurrecting it.
  localStorage.setItem(STORE_KEY, "{corrupt");
  expect(loadConversations("project-a").conversations).toHaveLength(0);
  localStorage.removeItem(STORE_KEY);
  localStorage.setItem(LEGACY_KEY, JSON.stringify([message("Legacy again")]));
  const remigrated = loadConversations("project-a");
  const removal = vi
    .spyOn(Storage.prototype, "removeItem")
    .mockImplementation((name: string) => {
      if (name === LEGACY_KEY) throw Error("Locked");
    });
  saveConversations(
    "project-a",
    deleteConversation(remigrated, remigrated.conversations[0].id),
  );
  expect(removal).toHaveBeenCalled();
  expect(localStorage.getItem(LEGACY_KEY)).toContain("Legacy again");
  expect(loadConversations("project-a").conversations).toHaveLength(0);
});

it("retains only the most recent messages per chat and shifts the boundary", () => {
  let archive = startConversation({ conversations: [], activeId: null })
    .archive;
  archive = withHistory(
    archive,
    archive.activeId!,
    Array.from({ length: 100 }, (_, index) => `Message ${index}`),
    { provider: "openai", boundary: 30 },
  );
  const record = activeConversation(archive)!;
  expect(record.messages).toHaveLength(CONVERSATION_LIMITS.maxMessages);
  expect(record.messages[0].content).toBe("Message 20");
  expect(record.boundary).toBe(10);
  // Unknown chats and invalid providers never corrupt the archive.
  expect(
    setConversationHistory(archive, "missing", [message("x")], {
      provider: "openai",
      boundary: 0,
    }),
  ).toBe(archive);
  const invalid = setConversationHistory(
    archive,
    archive.activeId!,
    [message("kept")],
    { provider: "not-a-provider", boundary: 99 },
  );
  expect(activeConversation(invalid)).toMatchObject({
    provider: null,
    boundary: 1,
  });
});

it("bounds aggregate storage by trimming the oldest inactive chats first", () => {
  const filler = "x".repeat(10_000);
  let archive = startConversation({ conversations: [], activeId: null })
    .archive;
  const oldest = archive.activeId!;
  archive = setConversationHistory(
    archive,
    oldest,
    Array.from({ length: 10 }, () => message(filler)),
    { provider: "openai", boundary: 10 },
  );
  archive = startConversation(archive).archive;
  const middle = archive.activeId!;
  archive = setConversationHistory(
    archive,
    middle,
    Array.from({ length: 10 }, () => message(filler)),
    { provider: "openai", boundary: 10 },
  );
  archive = startConversation(archive).archive;
  const current = archive.activeId!;
  archive = setConversationHistory(
    archive,
    current,
    Array.from({ length: 3 }, () => message(filler)),
    { provider: "openai", boundary: 3 },
  );
  // 230k stored characters exceed the 200k aggregate budget.
  expect(saveConversations("project-a", archive)).toBe(true);
  const stored = loadConversations("project-a");
  const byName = (id: string) =>
    stored.conversations.find((record) => record.id === id)!;
  expect(byName(current).messages).toHaveLength(3);
  expect(byName(middle).messages).toHaveLength(10);
  const oldestRecord = byName(oldest);
  // The 30k excess comes off the oldest inactive chat; its boundary follows.
  expect(oldestRecord.messages).toHaveLength(7);
  expect(oldestRecord.boundary).toBe(7);
});

it("drops the oldest inactive chats beyond the conversation limit", () => {
  let archive: ConversationArchive = { conversations: [], activeId: null };
  let firstId = "";
  for (let index = 0; index <= CONVERSATION_LIMITS.maxConversations; index++) {
    const started = startConversation(archive, `Chat ${index}`);
    archive = setConversationHistory(
      started.archive,
      started.record.id,
      [message(`Note ${index}`)],
      { provider: "openai", boundary: 1 },
    );
  }
  // startConversation already enforces the cap: the first chat was dropped
  // when the thirteenth was created, and saving keeps the same bound.
  expect(archive.conversations).toHaveLength(
    CONVERSATION_LIMITS.maxConversations,
  );
  expect(saveConversations("project-a", archive)).toBe(true);
  const stored = loadConversations("project-a");
  expect(stored.conversations).toHaveLength(CONVERSATION_LIMITS.maxConversations);
  expect(
    stored.conversations.some((record) => record.id === firstId),
  ).toBe(false);
  // The active chat always survives the cap.
  expect(
    stored.conversations.some((record) => record.id === archive.activeId),
  ).toBe(true);
});

it("selects the most recent remaining chat after deleting the active one", () => {
  const first = startConversation({ conversations: [], activeId: null });
  const second = startConversation(first.archive);
  const third = startConversation(second.archive);
  const afterThird = setConversationHistory(
    third.archive,
    third.record.id,
    [message("Latest work")],
    { provider: "openai", boundary: 1 },
  );
  const afterDelete = deleteConversation(afterThird, third.record.id);
  expect(afterDelete.conversations.map((record) => record.id).sort()).toEqual(
    [first.record.id, second.record.id].sort(),
  );
  expect(afterDelete.activeId).toBe(second.record.id);
  const emptied = deleteConversation(
    deleteConversation(afterDelete, second.record.id),
    first.record.id,
  );
  expect(emptied).toEqual({ conversations: [], activeId: null });
});

it("renames with bounded names and derives names from first messages", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  const renamed = renameConversation(chat.archive, chat.record.id, "  Lidar mounting  ");
  expect(activeConversation(renamed)!.name).toBe("Lidar mounting");
  expect(
    activeConversation(
      renameConversation(renamed, chat.record.id, "   "),
    )!.name,
  ).toBe(DEFAULT_CONVERSATION_NAME);
  expect(
    activeConversation(
      renameConversation(renamed, chat.record.id, "x".repeat(200)),
    )!.name,
  ).toHaveLength(CONVERSATION_LIMITS.maxNameChars);
  expect(nameFromMessage("  Draft three\nscenes please ")).toBe(
    "Draft three scenes please",
  );
  expect(nameFromMessage("x".repeat(50))).toHaveLength(40);
  expect(nameFromMessage("")).toBe(DEFAULT_CONVERSATION_NAME);
});

it("clears a project's chats and rejects late saves from old sessions", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  const withMessage = setConversationHistory(
    chat.archive,
    chat.record.id,
    [message("Do not resurrect me")],
    { provider: "openai", boundary: 1 },
  );
  const { session } = loadConversationSession("project-a");
  expect(saveConversations("project-a", withMessage, session)).toBe(true);
  localStorage.setItem(LEGACY_KEY, JSON.stringify([message("Legacy")]));
  expect(clearProjectConversations("project-a")).toBe(true);
  expect(localStorage.getItem(STORE_KEY)).toBeNull();
  expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  expect(loadConversations("project-a").conversations).toHaveLength(0);
  // A response settling in an unmounting panel cannot write chats back.
  expect(saveConversations("project-a", withMessage, session)).toBe(false);
  expect(localStorage.getItem(STORE_KEY)).toBeNull();
});

it("reports failed project clears without opening a resurrection window", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  saveConversations(
    "project-a",
    setConversationHistory(chat.archive, chat.record.id, [message("Kept")], {
      provider: "openai",
      boundary: 1,
    }),
  );
  localStorage.setItem(LEGACY_KEY, JSON.stringify([message("Legacy")]));
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation((name) => {
    if (name === LEGACY_KEY) throw Error("Locked");
  });
  expect(clearProjectConversations("project-a")).toBe(false);
  // The archive still shadows the legacy record, so nothing duplicates.
  expect(JSON.stringify(loadConversations("project-a"))).not.toContain(
    "Legacy",
  );
  expect(localStorage.getItem(STORE_KEY)).toContain("Kept");
});

it("rejects a stale save from another module instance after a clear", async () => {
  const chat = startConversation({ conversations: [], activeId: null });
  const withMessage = setConversationHistory(
    chat.archive,
    chat.record.id,
    [message("Other tab transcript")],
    { provider: "openai", boundary: 1 },
  );
  expect(saveConversations("project-a", withMessage)).toBe(true);
  // A static import cannot yield a second module instance; a dynamic
  // import after resetModules simulates another tab with shared storage.
  vi.resetModules();
  const otherTab = await import("./conversations");
  const { session } = otherTab.loadConversationSession("project-a");
  expect(
    otherTab.saveConversations("project-a", withMessage, session),
  ).toBe(true);
  // The first tab clears the deleted project's chats.
  expect(clearProjectConversations("project-a")).toBe(true);
  expect(
    otherTab.saveConversations("project-a", withMessage, session),
  ).toBe(false);
  expect(localStorage.getItem(STORE_KEY)).toBeNull();
  expect(otherTab.loadConversations("project-a").conversations).toHaveLength(0);
});

it("refuses session saves when the clear tombstone is corrupt", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  const archive = setConversationHistory(
    chat.archive,
    chat.record.id,
    [message("Held")],
    { provider: "openai", boundary: 1 },
  );
  localStorage.setItem("vizio.assistant.chats.epoch.project-a", "bogus");
  expect(
    saveConversations(
      "project-a",
      archive,
      loadConversationSession("project-a").session,
    ),
  ).toBe(false);
  // An unreadable tombstone never fabricates a successful save.
  expect(localStorage.getItem(STORE_KEY)).toBeNull();
});

it("rejects a writer acquired while project deletion is clearing the archive", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  const archive = withHistory(chat.archive, chat.record.id, ["Private record"], {
    provider: "openai", boundary: 0,
  });
  saveConversations("project-a", archive);
  let acquired: ConversationLoad | undefined;
  const removeItem = Storage.prototype.removeItem;
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key) {
    // Another tab opens its panel after the tombstone write but before removal.
    if (key === LEGACY_KEY) acquired = loadConversationSession("project-a");
    removeItem.call(this, key);
  });
  expect(clearProjectConversations("project-a")).toBe(true);
  if (!acquired) throw Error("The overlapping acquisition did not run");
  expect(saveConversations("project-a", acquired.archive, acquired.session)).toBe(false);
  expect(localStorage.getItem(STORE_KEY)).toBeNull();
});

it("rejects and removes a write overlapping completed project deletion", () => {
  const chat = startConversation({ conversations: [], activeId: null });
  const archive = withHistory(chat.archive, chat.record.id, ["Private record"], {
    provider: "openai", boundary: 0,
  });
  const { session } = loadConversationSession("project-a");
  const setItem = Storage.prototype.setItem;
  let deletionCompleted = false;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    // A second tab deletes after this writer checked the epoch, before its write.
    if (key === STORE_KEY) deletionCompleted = clearProjectConversations("project-a");
    setItem.call(this, key, value);
  });
  expect(saveConversations("project-a", archive, session)).toBe(false);
  expect(deletionCompleted).toBe(true);
  expect(localStorage.getItem(STORE_KEY)).toBeNull();
});
