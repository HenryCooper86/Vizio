import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { useEditor, type Editor } from "../editor/useEditor";
import { createProject, createStarterProject } from "../model/projects";
import { requestAssistant } from "../ai/client";
import {
  activeConversation,
  clearProjectConversations,
  loadConversations,
  saveConversations,
  setConversationHistory,
  startConversation,
} from "../ai/conversations";
import { createSettings, type SettingsStore } from "../ai/settings";
import * as documents from "../ai/documents";
import { AssistantPanel } from "./AssistantPanel";

vi.mock("../ai/client", () => ({
  PROVIDERS: [
    { id: "openai", name: "OpenAI-compatible" },
    { id: "anthropic", name: "Anthropic" },
  ],
  requestAssistant: vi.fn(),
}));
// A pass-through spy so attachment regressions can steer single extractions.
vi.mock("../ai/documents", async (importOriginal) => {
  const actual = await importOriginal<typeof documents>();
  return { ...actual, ingestDocument: vi.fn(actual.ingestDocument) };
});
beforeEach(() => {
  localStorage.clear();
  vi.mocked(requestAssistant).mockReset();
  vi.mocked(documents.ingestDocument).mockClear();
});
function setup(
  project = createProject("Helmet concept"),
  store?: SettingsStore,
) {
  let editor!: Editor;
  const onClose = vi.fn();
  function Harness({ visible = true }: { visible?: boolean }) {
    editor = useEditor(project);
    return (
      <AssistantPanel
        editor={editor}
        onClose={onClose}
        visible={visible}
        store={store}
      />
    );
  }
  const view = render(<Harness />);
  return {
    ...view,
    editor: () => editor,
    onClose,
    project,
    setVisible: (visible: boolean) =>
      view.rerender(<Harness visible={visible} />),
  };
}
function configure() {
  fireEvent.change(screen.getByLabelText("Model"), {
    target: { value: "test-model" },
  });
  fireEvent.change(screen.getByLabelText("API key"), {
    target: { value: "test-secret-never-store" },
  });
}
function send(text = "Explain this concept") {
  fireEvent.change(screen.getByLabelText("Message"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
}
function deferred() {
  let resolve!: (value: { text: string; edits?: unknown }) => void;
  const promise = new Promise<{ text: string; edits?: unknown }>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function seedChat(
  projectId: string,
  messages: { role: "user" | "assistant"; content: string }[],
  meta: { provider: string | null; boundary: number } = {
    provider: null,
    boundary: 0,
  },
) {
  const chat = startConversation({ conversations: [], activeId: null });
  saveConversations(
    projectId,
    messages.length
      ? setConversationHistory(chat.archive, chat.record.id, messages, meta)
      : chat.archive,
  );
}

function activeMessages(projectId: string) {
  return activeConversation(loadConversations(projectId))?.messages ?? [];
}
it("retains draft and credentials when hidden and ignores a cancelled response after reopening", async () => {
  const pending = deferred(),
    harness = setup();
  configure();
  vi.mocked(requestAssistant).mockReturnValue(pending.promise);
  send();
  fireEvent.change(screen.getByLabelText("Message"), {
    target: { value: "My next thought" },
  });
  harness.setVisible(false);
  expect(vi.mocked(requestAssistant).mock.calls[0][0].signal.aborted).toBe(
    true,
  );
  expect(screen.queryByRole("dialog", { name: "AI assistant" })).toBeNull();
  harness.setVisible(true);
  await act(async () => {
    pending.resolve(renameProposal);
    await pending.promise;
  });
  expect(screen.queryByText(renameProposal.text)).toBeNull();
  expect(screen.queryByRole("button", { name: "Apply changes" })).toBeNull();
  expect(screen.getByLabelText("Message")).toHaveValue("My next thought");
  fireEvent.click(screen.getByRole("button", { name: "OpenAI-compatible" }));
  expect(screen.getByLabelText("Model")).toHaveValue("test-model");
  expect(screen.getByLabelText("API key")).toHaveValue(
    "test-secret-never-store",
  );
  expect(JSON.stringify(localStorage)).not.toContain("test-secret-never-store");
});
it("starts without credentials and lets a starter prepare a draft without a request", () => {
  setup();
  expect(screen.getByRole("dialog", { name: "AI assistant" })).toHaveAttribute(
    "aria-modal",
    "false",
  );
  expect(screen.getByLabelText("Model")).toHaveValue("");
  expect(screen.getByLabelText("API key")).toHaveValue("");
  fireEvent.click(screen.getByRole("button", { name: /Add a compact camera/ }));
  expect(screen.getByLabelText("Message")).toHaveValue(
    "Add a compact camera to this concept with an appropriate placement.",
  );
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  expect(requestAssistant).not.toHaveBeenCalled();
});
it("sends committed context, renders plain text, and stores only chat text", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({
    text: "<script>alert('hello')</script> Concept explanation",
  });
  send();
  expect(await screen.findByText(/<script>alert/)).toBeVisible();
  expect(document.querySelector(".assistant-messages script")).toBeNull();
  expect(requestAssistant).toHaveBeenCalledWith(
    expect.objectContaining({
      project: harness.project,
      selectedIds: [],
      settings: {
        provider: "openai",
        model: "test-model",
        apiKey: "test-secret-never-store",
        baseUrl: "https://api.openai.com/v1",
        tools: null,
      },
    }),
  );
  expect(activeMessages(harness.project.id)).toEqual([
    { role: "user", content: "Explain this concept" },
    {
      role: "assistant",
      content: "<script>alert('hello')</script> Concept explanation",
    },
  ]);
  expect(JSON.stringify(localStorage)).not.toContain("test-secret-never-store");
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  // New chat keeps the finished conversation and starts an empty active one.
  expect(activeMessages(harness.project.id)).toEqual([]);
  expect(loadConversations(harness.project.id).conversations).toHaveLength(2);
});
it("stops a request and ignores a late response", async () => {
  const pending = deferred(),
    harness = setup();
  configure();
  vi.mocked(requestAssistant).mockReturnValue(pending.promise);
  send();
  fireEvent.click(screen.getByRole("button", { name: "Stop response" }));
  expect(vi.mocked(requestAssistant).mock.calls[0][0].signal.aborted).toBe(
    true,
  );
  await act(async () => {
    pending.resolve({ text: "Late answer" });
    await pending.promise;
  });
  expect(screen.queryByText("Late answer")).toBeNull();
  expect(activeMessages(harness.project.id)).toHaveLength(1);
});
it.each(["unmount", "close", "switch"])(
  "ignores responses after %s",
  async (action) => {
    const pending = deferred(),
      harness = setup();
    configure();
    vi.mocked(requestAssistant).mockReturnValue(pending.promise);
    send();
    if (action === "unmount") harness.unmount();
    if (action === "close")
      fireEvent.keyDown(screen.getByLabelText("Message"), { key: "Escape" });
    if (action === "switch")
      act(() =>
        harness.editor().replaceProject(createProject("Other concept"), harness.editor().committedProject),
      );
    await act(async () => {
      pending.resolve({ text: "Wrong project answer" });
      await pending.promise;
    });
    expect(screen.queryByText("Wrong project answer")).toBeNull();
    expect(activeMessages(harness.project.id)).toHaveLength(1);
    expect(vi.mocked(requestAssistant).mock.calls[0][0].signal.aborted).toBe(
      true,
    );
    if (action === "close") expect(harness.onClose).toHaveBeenCalledOnce();
  },
);
it("does not display or store a key echoed in a provider error", async () => {
  setup();
  configure();
  vi.mocked(requestAssistant).mockRejectedValue(
    new Error("Failed test-secret-never-store"),
  );
  send();
  await screen.findByRole("alert");
  expect(screen.getByRole("alert")).not.toHaveTextContent(
    "test-secret-never-store",
  );
  expect(JSON.stringify(localStorage)).not.toContain("test-secret-never-store");
});
const renameProposal = {
  text: "I suggest a clearer concept name.",
  edits: {
    operations: [{ type: "rename_project", name: "Helmet perception concept" }],
  },
};
it("previews a proposal without changing the project and applies it as one undoable edit", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue(renameProposal);
  send("Give this project a better name");
  await screen.findByRole("img", { name: "Proposed layout preview" });
  expect(harness.editor().project.name).toBe("Helmet concept");
  expect(harness.editor().canUndo).toBe(false);
  expect(JSON.stringify(activeMessages(harness.project.id))).not.toContain(
    "rename_project",
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply changes" }));
  await waitFor(() =>
    expect(harness.editor().project.name).toBe("Helmet perception concept"),
  );
  expect(screen.queryByLabelText("Proposed changes")).toBeNull();
  act(() => harness.editor().undo());
  expect(harness.editor().project.name).toBe("Helmet concept");
  expect(harness.editor().canUndo).toBe(false);
});
it("discards a proposal without adding an undo step", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue(renameProposal);
  send();
  fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
  expect(harness.editor().project).toBe(harness.project);
  expect(harness.editor().canUndo).toBe(false);
  expect(screen.queryByLabelText("Proposed changes")).toBeNull();
});
it.each(["before response", "after response"])(
  "prevents applying a stale proposal when the project changes %s",
  async (timing) => {
    const pending = deferred(),
      harness = setup();
    configure();
    vi.mocked(requestAssistant).mockReturnValue(pending.promise);
    send();
    if (timing === "before response")
      act(() =>
        harness.editor().dispatch({ type: "rename", name: "My newer name" }),
      );
    await act(async () => {
      pending.resolve(renameProposal);
      await pending.promise;
    });
    if (timing === "after response")
      act(() =>
        harness.editor().dispatch({ type: "rename", name: "My newer name" }),
      );
    expect(
      screen.getByRole("button", { name: "Apply changes" }),
    ).toBeDisabled();
    expect(screen.getByText(/Your project changed since/)).toBeVisible();
    expect(harness.editor().project.name).toBe("My newer name");
  },
);
it("blocks proposal application during an unfinished gesture", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue(renameProposal);
  send();
  await screen.findByRole("button", { name: "Apply changes" });
  act(() => harness.editor().beginGesture());
  expect(screen.getByRole("button", { name: "Apply changes" })).toBeDisabled();
  act(() => harness.editor().cancelGesture());
  expect(screen.getByRole("button", { name: "Apply changes" })).toBeEnabled();
});
it("rejects invalid edits without changing the project", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({
    text: "A proposed change",
    edits: { operations: [{ type: "execute_code", code: "alert(1)" }] },
  });
  send();
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Apply changes" })).toBeNull();
  expect(harness.editor().project).toBe(harness.project);
});
it("accepts only one request while a response is pending", async () => {
  const pending = deferred();
  setup();
  configure();
  vi.mocked(requestAssistant).mockReturnValue(pending.promise);
  send();
  fireEvent.change(screen.getByLabelText("Message"), {
    target: { value: "A second request" },
  });
  fireEvent.keyDown(screen.getByLabelText("Message"), {
    key: "Enter",
    ctrlKey: true,
  });
  expect(requestAssistant).toHaveBeenCalledTimes(1);
  await act(async () => {
    pending.resolve({ text: "Finished" });
    await pending.promise;
  });
  expect(screen.getByLabelText("Message")).toHaveValue("A second request");
});
it("bounds long conversations before sending the next request", async () => {
  const project = createProject();
  seedChat(
    project.id,
    Array.from({ length: 80 }, (_, index) => ({
      role: index % 2 ? ("assistant" as const) : ("user" as const),
      content: `Message ${index}`,
    })),
  );
  setup(project);
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Latest answer" });
  send("Latest question");
  await screen.findByText("Latest answer");
  expect(vi.mocked(requestAssistant).mock.calls[0][0].messages).toHaveLength(
    80,
  );
  expect(activeMessages(project.id)).toHaveLength(80);
});
it("makes scene captions, durations, and camera coordinates reviewable before applying", async () => {
  setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({
    text: "Review this scene.",
    edits: {
      operations: [
        {
          type: "set_scenes",
          scenes: [
            {
              id: "overview",
              name: "Sensor overview",
              caption: "A full view of the sensing concept",
              duration: 6,
              camera: { position: [5, 4, 3], target: [0, 1, 0] },
              explosion: { amount: 0, mode: "assembly" },
              grid: true,
              orbit: false,
            },
          ],
        },
      ],
    },
  });
  send();
  await screen.findByRole("button", { name: "Apply changes" });
  fireEvent.click(screen.getByText("Review exact changes"));
  expect(screen.getByText("Sensor overview")).toBeVisible();
  expect(screen.getByText("A full view of the sensing concept")).toBeVisible();
  expect(screen.getByText(/Duration: 6 seconds/)).toBeVisible();
  expect(screen.getByText(/Camera: 5, 4, 3/)).toBeVisible();
});
it("starts a fresh provider history while retaining visible messages and the boundary after reload", async () => {
  const project = createProject("Provider boundary"),
    store = createSettings(localStorage);
  store.set({ model: "mine" });
  store.setKey("first-key", false);
  const harness = setup(project, store);
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Earlier answer" });
  send("Earlier question");
  await screen.findByText("Earlier answer");
  act(() => {
    store.set({ provider: "groq", model: "other" });
    store.setKey("second-key", false);
  });
  vi.mocked(requestAssistant).mockResolvedValue({
    text: "New provider answer",
  });
  send("Fresh question");
  await screen.findByText("New provider answer");
  expect(vi.mocked(requestAssistant).mock.calls.at(-1)![0].messages).toEqual([
    { role: "user", content: "Fresh question" },
  ]);
  expect(screen.getByText("Earlier answer")).toBeVisible();
  harness.unmount();
  setup(project, store);
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Continued" });
  send("Next question");
  await screen.findByText("Continued");
  expect(
    vi
      .mocked(requestAssistant)
      .mock.calls.at(-1)![0]
      .messages.map((m) => m.content),
  ).toEqual(["Fresh question", "New provider answer", "Next question"]);
  expect(JSON.stringify(localStorage)).not.toMatch(/first-key|second-key/);
});
it("cancels chat on connection changes and retains device configuration across project switches", async () => {
  const store = createSettings(null);
  store.set({ model: "mine" });
  store.setKey("device-key", false);
  const pending = deferred(),
    harness = setup(createProject("First"), store);
  vi.mocked(requestAssistant).mockReturnValue(pending.promise);
  send();
  act(() => store.set({ model: "different-model" }));
  expect(vi.mocked(requestAssistant).mock.calls[0][0].signal.aborted).toBe(
    true,
  );
  await act(async () => {
    pending.resolve(renameProposal);
    await pending.promise;
  });
  expect(screen.queryByRole("button", { name: "Apply changes" })).toBeNull();
  act(() => harness.editor().replaceProject(createProject("Second"), harness.editor().committedProject));
  expect(store.getKey()).toBe("device-key");
  expect(store.get().model).toBe("different-model");
  expect(screen.queryByText("Explain this concept")).toBeNull();
});
it("keeps the new-provider request when the visible archive is already full", async () => {
  const project = createProject("Full archive"),
    store = createSettings(null);
  store.set({ provider: "groq", model: "mine" });
  store.setKey("fake-key", false);
  seedChat(
    project.id,
    Array.from({ length: 80 }, (_, i) => ({
      role: "user" as const,
      content: `old-${i}`,
    })),
    { provider: "groq", boundary: 80 },
  );
  setup(project, store);
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Fresh answer" });
  send("Fresh question");
  await screen.findByText("Fresh answer");
  expect(vi.mocked(requestAssistant).mock.calls[0][0].messages).toEqual([
    { role: "user", content: "Fresh question" },
  ]);
});

function pickFile(name: string, text: string) {
  const input = document.querySelector(
    "input[type=file]",
  ) as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [new File([text], name)] });
  fireEvent.change(input);
}

it("attaches a text document locally, previews it, and removes it", async () => {
  setup();
  configure();
  fireEvent.click(screen.getByRole("button", { name: "Attach documents" }));
  expect(screen.queryByRole("button", { name: "Send message" })).toBeTruthy();
  pickFile("spec.md", "# Mounting notes\n\nUse M3 bolts.");
  // Identify the finished card by its extraction summary: the filename is
  // shared by the pending placeholder while extraction is still running.
  const card = (
    await screen.findByText(/Markdown · .* characters extracted/)
  ).closest("li")!;
  expect(card).toHaveTextContent("spec.md");
  fireEvent.click(screen.getByText("Preview extracted text"));
  expect(screen.getByText(/Use M3 bolts/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Remove attachment spec.md" }));
  expect(screen.queryByText("spec.md")).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain("Use M3 bolts");
});

it("rejects unsupported documents with an honest error", async () => {
  setup();
  configure();
  pickFile("vector.svg", "<svg/>");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /not a supported document/,
  );
  // No pending entry survives the rejection, so the attachment list is gone.
  expect(screen.queryByText("Extracting text…")).toBeNull();
  expect(screen.queryByRole("list", { name: "Attached documents" })).toBeNull();
});

it("sends attachment text only on Send, delimited, and consumes it after", async () => {
  const harness = setup();
  configure();
  pickFile("spec.txt", "torque table 12 Nm");
  await screen.findByText(/characters extracted/);
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Summarized." });
  send("What does the spec say?");
  await waitFor(() =>
    expect(vi.mocked(requestAssistant).mock.calls.length).toBeGreaterThan(0),
  );
  const sent = vi.mocked(requestAssistant).mock.calls[0][0].messages.at(-1)!
    .content;
  expect(sent).toContain("<<<BEGIN ATTACHMENT 1/1: spec.txt");
  expect(sent).toContain("untrusted source data");
  expect(sent).toContain("torque table 12 Nm");
  expect(sent).toContain("<<<END ATTACHMENT 1/1: spec.txt>>>");
  await screen.findByText("Summarized.");
  expect(activeMessages(harness.project.id)[0].content).toContain(
    "spec.txt — attached document text is included",
  );
  expect(
    JSON.stringify(activeMessages(harness.project.id)),
  ).not.toContain("torque table 12 Nm");
  expect(screen.queryByRole("list", { name: "Attached documents" })).toBeNull();
});

it("cancels pending extraction when hidden and keeps finished attachments", async () => {
  const harness = setup();
  configure();
  pickFile("slow.txt", "never attached");
  expect(screen.getByText("Extracting text…")).toBeVisible();
  harness.setVisible(false);
  await act(async () => {});
  harness.setVisible(true);
  await act(async () => {});
  expect(screen.queryByText("Extracting text…")).toBeNull();
  expect(screen.queryByText("slow.txt")).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain("never attached");
});

it("stops queued documents from attaching after New chat resets the conversation", async () => {
  setup();
  configure();
  let settleFirst!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    settleFirst = () => reject(new Error("Extraction was cancelled."));
  });
  vi.mocked(documents.ingestDocument).mockImplementationOnce(
    () => cancelled,
  );
  const input = document.querySelector(
    "input[type=file]",
  ) as HTMLInputElement;
  Object.defineProperty(input, "files", {
    value: [
      new File(["first draft"], "first.txt"),
      new File(["second draft"], "second.txt"),
    ],
  });
  fireEvent.change(input);
  // The first document of the selection is mid-extraction; the second is
  // still queued behind it.
  expect(await screen.findByText("first.txt")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  settleFirst();
  await act(async () => {});
  expect(vi.mocked(documents.ingestDocument)).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("first.txt")).toBeNull();
  expect(screen.queryByText("second.txt")).toBeNull();
  expect(screen.queryByRole("list", { name: "Attached documents" })).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain("second draft");
});

it("clears attachments when the project switches", async () => {
  const harness = setup();
  configure();
  pickFile("notes.txt", "project one notes");
  await screen.findByText(/characters extracted/);
  act(() =>
    harness
      .editor()
      .replaceProject(
        createProject("Other concept"),
        harness.editor().committedProject,
      ),
  );
  expect(screen.queryByText("notes.txt")).toBeNull();
});

it("previews, applies and undoes a set_review proposal", async () => {
  const harness = setup(createStarterProject());
  configure();
  const item = harness.editor().project.items[0].id;
  vi.mocked(requestAssistant).mockResolvedValue({
    text: "Here is a sharper brief.",
    edits: {
      operations: [
        {
          type: "set_review",
          review: {
            brief: {
              targetUser: "Fleet operators",
              problem: "Unplanned downtime",
              outcome: "Earlier fault detection",
              scenario: "Depot diagnostics",
              constraints: "12 V rails only",
              reviewQuestion: "Is one camera enough?",
            },
            requirements: [
              {
                id: "req-1",
                text: "Detect a missing wheel nut",
                verification: "Depot sweep",
                itemIds: [item],
                connectionIds: [],
              },
            ],
            assumptions: [],
          },
        },
      ],
    },
  });
  send("Draft a brief");
  fireEvent.click(await screen.findByText("Review exact changes"));
  expect(await screen.findByText(/Proposed concept review/)).toBeVisible();
  expect(screen.getByText("Target user")).toBeVisible();
  expect(harness.editor().project.review?.brief.targetUser).toBeFalsy();
  fireEvent.click(screen.getByRole("button", { name: "Apply changes" }));
  await waitFor(() =>
    expect(harness.editor().project.review?.brief.targetUser).toBe(
      "Fleet operators",
    ),
  );
  act(() => harness.editor().undo());
  expect(harness.editor().project.review?.brief.targetUser).toBeFalsy();
});

it("retains named chats across switching, new chat, and reload", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({ text: "First answer" });
  send("Design a mounting bracket");
  await screen.findByText("First answer");
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  // The first chat survives with its transcript and a derived name.
  expect(screen.queryByText("First answer")).toBeNull();
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Second answer" });
  send("Draft presentation scenes");
  await screen.findByText("Second answer");
  const stored = loadConversations(harness.project.id);
  expect(stored.conversations.map((chat) => chat.name)).toEqual([
    "Design a mounting bracket",
    "Draft presentation scenes",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Design a mounting bracket" }));
  expect(screen.getByText("First answer")).toBeVisible();
  expect(screen.queryByText("Second answer")).toBeNull();
  harness.unmount();
  setup(harness.project);
  // The active selection persists across reload.
  expect(screen.getByText("First answer")).toBeVisible();
  expect(screen.queryByText("Second answer")).toBeNull();
  expect(
    activeConversation(loadConversations(harness.project.id))!.name,
  ).toBe("Design a mounting bracket");
});

it("renames a chat, commits on blur, and cancels with Escape", async () => {
  const user = userEvent.setup();
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Answer" });
  send("Name me");
  await screen.findByText("Answer");
  fireEvent.click(screen.getByRole("button", { name: "Rename Name me" }));
  const nameInput = screen.getByLabelText("Chat name");
  await user.clear(nameInput);
  await user.type(nameInput, "Bracket review", { skipClick: true });
  fireEvent.keyDown(screen.getByLabelText("Chat name"), { key: "Enter" });
  expect(
    loadConversations(harness.project.id).conversations[0].name,
  ).toBe("Bracket review");
  // Escape cancels the edit without closing the panel.
  fireEvent.click(screen.getByRole("button", { name: "Rename Bracket review" }));
  fireEvent.change(screen.getByLabelText("Chat name"), {
    target: { value: "Discarded name" },
  });
  fireEvent.keyDown(screen.getByLabelText("Chat name"), { key: "Escape" });
  expect(harness.onClose).not.toHaveBeenCalled();
  expect(
    loadConversations(harness.project.id).conversations[0].name,
  ).toBe("Bracket review");
  // Leaving the field commits the edit in place.
  fireEvent.click(screen.getByRole("button", { name: "Rename Bracket review" }));
  fireEvent.change(screen.getByLabelText("Chat name"), {
    target: { value: "Blur saved" },
  });
  fireEvent.blur(screen.getByLabelText("Chat name"));
  expect(
    loadConversations(harness.project.id).conversations[0].name,
  ).toBe("Blur saved");
});

it("deletes a chat only after confirmation and never resurrects legacy data", async () => {
  const project = createProject("Legacy holder");
  const legacyKey = `vizio.assistant.chat.v1.${project.id}`;
  localStorage.setItem(
    legacyKey,
    JSON.stringify([
      { role: "user", content: "Legacy question" },
      { role: "assistant", content: "Legacy answer" },
    ]),
  );
  const harness = setup(project);
  expect(screen.getByText("Imported chat")).toBeVisible();
  expect(screen.getByText("Legacy answer")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Delete Imported chat" }));
  // The confirmation step keeps the chat until explicitly confirmed.
  expect(activeMessages(project.id)).toHaveLength(2);
  fireEvent.click(
    screen.getByRole("button", { name: "Confirm deleting Imported chat" }),
  );
  expect(loadConversations(project.id).conversations).toHaveLength(0);
  expect(localStorage.getItem(legacyKey)).toBeNull();
  harness.unmount();
  setup(project);
  expect(screen.queryByText("Legacy answer")).toBeNull();
  expect(screen.queryByText("Imported chat")).toBeNull();
});

it("switching chats aborts pending work and cannot receive late responses or proposals", async () => {
  const pending = deferred(),
    harness = setup();
  configure();
  vi.mocked(requestAssistant).mockReturnValue(pending.promise);
  send("Question in first chat");
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  expect(vi.mocked(requestAssistant).mock.calls[0][0].signal.aborted).toBe(
    true,
  );
  await act(async () => {
    pending.resolve({ ...renameProposal });
    await pending.promise;
  });
  expect(screen.queryByText(renameProposal.text)).toBeNull();
  expect(screen.queryByRole("button", { name: "Apply changes" })).toBeNull();
  const stored = loadConversations(harness.project.id);
  expect(stored.conversations).toHaveLength(2);
  expect(stored.conversations[0].messages).toEqual([
    { role: "user", content: "Question in first chat" },
  ]);
  expect(stored.conversations[1].messages).toEqual([]);
});

it("keeps provider history boundaries separate per chat", async () => {
  const store = createSettings(null);
  store.set({ model: "mine" });
  store.setKey("boundary-key", false);
  const harness = setup(createProject("Boundaries"), store);
  vi.mocked(requestAssistant).mockResolvedValue({ text: "OpenAI answer" });
  send("First question");
  await screen.findByText("OpenAI answer");
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  act(() => {
    store.set({ provider: "groq", model: "other" });
    store.setKey("second-key", false);
  });
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Groq answer" });
  send("Second question");
  await screen.findByText("Groq answer");
  expect(vi.mocked(requestAssistant).mock.calls.at(-1)![0].messages).toEqual([
    { role: "user", content: "Second question" },
  ]);
  // Returning to the first chat never replays its openai history to groq.
  fireEvent.click(screen.getByRole("button", { name: "First question" }));
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Third answer" });
  send("Third question");
  await screen.findByText("Third answer");
  expect(vi.mocked(requestAssistant).mock.calls.at(-1)![0].messages).toEqual([
    { role: "user", content: "Third question" },
  ]);
  expect(screen.getByText("OpenAI answer")).toBeVisible();
  expect(JSON.stringify(localStorage)).not.toMatch(/boundary-key|second-key/);
});

it("shows a save failure and keeps the in-memory session usable", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Answer anyway" });
  const failing = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation((name: string) => {
      if (name.startsWith("vizio.assistant.chats.")) throw Error("Full");
    });
  send("Keep this question");
  await screen.findByText("Answer anyway");
  expect(
    screen.getByText(/could not be saved in this browser/),
  ).toBeVisible();
  expect(screen.getAllByText("Keep this question").length).toBeGreaterThan(
    0,
  );
  failing.mockRestore();
  send("And this one");
  await screen.findByText("Answer anyway");
  expect(activeMessages(harness.project.id)).toHaveLength(4);
});

it("keeps an echoed key out of the stored chat name and transcript", async () => {
  const harness = setup();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Answer" });
  send("My key is test-secret-never-store for storage");
  await screen.findByText("Answer");
  expect(JSON.stringify(localStorage)).not.toContain(
    "test-secret-never-store",
  );
  const stored = loadConversations(harness.project.id);
  expect(stored.conversations[0].name).toContain("[API key removed]");
  expect(stored.conversations[0].name).not.toContain("test-secret-never-store");
  expect(JSON.stringify(stored)).not.toContain("test-secret-never-store");
});

it("stops an open panel from saving chats back after the project is cleared", async () => {
  const harness = setup();
  configure();
  const pending = deferred();
  vi.mocked(requestAssistant).mockReturnValue(pending.promise);
  send("Pending question");
  // The project is deleted elsewhere (another tab or project management)
  // while this panel's request is still in flight.
  expect(clearProjectConversations(harness.project.id)).toBe(true);
  await act(async () => {
    pending.resolve({ text: "Late answer" });
    await pending.promise;
  });
  expect(
    localStorage.getItem(`vizio.assistant.chats.v1.${harness.project.id}`),
  ).toBeNull();
  expect(loadConversations(harness.project.id).conversations).toHaveLength(0);
  // The panel keeps its in-memory session and says the save failed.
  expect(screen.getByText("Late answer")).toBeVisible();
  expect(
    screen.getByText(/could not be saved in this browser/),
  ).toBeVisible();
});

it("refuses saves from an idle panel whose chats were cleared elsewhere", async () => {
  // The chat exists on disk before the panel mounts; the panel loads it and
  // stays idle without ever writing.
  const project = createProject("Idle holder");
  seedChat(project.id, [{ role: "user", content: "Persisted question" }]);
  const harness = setup(project);
  expect(screen.getByText("Persisted question")).toBeVisible();
  // The project is deleted elsewhere while this panel remains open.
  expect(clearProjectConversations(project.id)).toBe(true);
  // Derived writes keep working in memory but never resurrect the chats.
  fireEvent.click(screen.getByRole("button", { name: "Rename New chat" }));
  fireEvent.change(screen.getByLabelText("Chat name"), {
    target: { value: "Renamed anyway" },
  });
  fireEvent.keyDown(screen.getByLabelText("Chat name"), { key: "Enter" });
  expect(
    screen.getByText(/could not be saved in this browser/),
  ).toBeVisible();
  configure();
  vi.mocked(requestAssistant).mockResolvedValue({ text: "Follow-up answer" });
  send("Follow-up question");
  await screen.findByText("Follow-up answer");
  expect(
    localStorage.getItem(`vizio.assistant.chats.v1.${project.id}`),
  ).toBeNull();
  expect(loadConversations(project.id).conversations).toHaveLength(0);
  expect(screen.getByText("Follow-up question")).toBeVisible();
});
