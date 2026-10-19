import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  FileText,
  MessageSquarePlus,
  Paperclip,
  Pencil,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { Project } from "../model/types";
import type { ConceptReview } from "../model/review";
import { Scene } from "../canvas/Scene";
import { contentBounds } from "../editor/geometry";
import { requestAssistant, type ChatMessage } from "../ai/client";
import { buildProposal } from "../ai/operations";
import { taskStarters } from "../ai/starters";
import {
  attachmentBudget,
  attachmentContext,
  attachmentSummary,
  DOCUMENT_LIMITS,
  DocumentError,
  ingestDocument,
  refitAttachment,
  type DocumentAttachment,
} from "../ai/documents";
import {
  DEFAULT_CONVERSATION_NAME,
  activeConversation,
  deleteConversation,
  loadConversationSession,
  nameFromMessage,
  renameConversation,
  saveConversations,
  setConversationHistory,
  startConversation,
  type ConversationArchive,
  type ConversationRecord,
  type ConversationSession,
} from "../ai/conversations";
import "../ai/assistant.css";
import { providerById } from "../../shared/assistant-providers.js";
import { createSettings, type SettingsStore } from "../ai/settings";
import { createId } from "../model/id";
import { AssistantSettings } from "./AssistantSettings";

type Proposal = { base: Project; project: Project; summary: string[] };
type ActiveProposal = Proposal & {
  conversationId: string;
  projectId: string;
};
const starters = [
  {
    label: "Add a compact camera",
    prompt:
      "Add a compact camera to this concept with an appropriate placement.",
  },
  {
    label: "Explain my sensor concept",
    prompt:
      "Explain this sensor concept and suggest what I should consider next.",
  },
  {
    label: "Draft 3 presentation scenes",
    prompt: "Draft 3 presentation scenes that tell the story of this concept.",
  },
];
function redact(text: string, key: string) {
  return key ? text.split(key).join("[API key removed]") : text;
}
function ProposalDetails({ base, project }: Proposal) {
  const previousItems = [
    ...(base.vehicle ? [base.vehicle] : []),
    ...base.items,
  ];
  const nextItems = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items,
  ];
  const itemIds = [
    ...new Set([...previousItems, ...nextItems].map((item) => item.id)),
  ];
  const scenesChanged =
    JSON.stringify(base.presentation) !== JSON.stringify(project.presentation);
  return (
    <details className="assistant-exact-changes">
      <summary>Review exact changes</summary>
      {base.name !== project.name && (
        <p>
          Concept name: {base.name} → {project.name}
        </p>
      )}
      {base.visualStyle !== project.visualStyle && (
        <p>
          Visual style: {base.visualStyle ?? "realistic"} →{" "}
          {project.visualStyle ?? "realistic"}
        </p>
      )}
      {itemIds.map((id) => {
        const before = previousItems.find((item) => item.id === id),
          after = nextItems.find((item) => item.id === id);
        if (JSON.stringify(before) === JSON.stringify(after)) return null;
        const keys = [
          ...new Set([
            ...Object.keys(before ?? {}),
            ...Object.keys(after ?? {}),
          ]),
        ].filter((key) => key !== "id");
        return (
          <section key={id}>
            <h4>
              {after?.label || before?.label || id}
              {!before ? " · Added" : !after ? " · Removed" : ""}
            </h4>
            <dl>
              {keys.map((key) => {
                const oldValue = before
                  ? (before as unknown as Record<string, unknown>)[key]
                  : undefined;
                const newValue = after
                  ? (after as unknown as Record<string, unknown>)[key]
                  : undefined;
                if (JSON.stringify(oldValue) === JSON.stringify(newValue))
                  return null;
                return (
                  <div key={key}>
                    <dt>
                      {key === "pose3d"
                        ? "3D pose (position, rotation, scale)"
                        : key === "groupId"
                          ? "Group"
                          : key}
                    </dt>
                    <dd>
                      <span>
                        {oldValue === undefined
                          ? "—"
                          : JSON.stringify(oldValue)}
                      </span>
                      <span aria-label="changes to"> → </span>
                      <span>
                        {newValue === undefined
                          ? "—"
                          : JSON.stringify(newValue)}
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
      {JSON.stringify(base.connections) !==
        JSON.stringify(project.connections) && (
        <section>
          <h4>Connections</h4>
          <p>Before</p>
          <pre>{JSON.stringify(base.connections, null, 2)}</pre>
          <p>Proposed</p>
          <pre>{JSON.stringify(project.connections, null, 2)}</pre>
        </section>
      )}
      {JSON.stringify(base.groups) !== JSON.stringify(project.groups) && (
        <section>
          <h4>Groups</h4>
          <p>
            {JSON.stringify(base.groups)} → {JSON.stringify(project.groups)}
          </p>
        </section>
      )}
      {scenesChanged && (
        <section>
          <h4>
            Proposed presentation · {project.presentation?.scenes.length ?? 0}{" "}
            scenes
          </h4>
          <p>
            Replaces the previous {base.presentation?.scenes.length ?? 0}{" "}
            scenes.
          </p>
          {project.presentation?.scenes.map((scene, index) => (
            <article key={scene.id}>
              <span>Scene {index + 1}</span>
              <strong>{scene.name}</strong>
              <p>{scene.caption || "No caption"}</p>
              <p>Duration: {scene.duration} seconds</p>
              <p>
                Camera: {scene.camera.position.join(", ")} · Target:{" "}
                {scene.camera.target.join(", ")}
              </p>
              <p>
                Explosion: {scene.explosion.amount} ({scene.explosion.mode}) ·
                Grid: {scene.grid ? "on" : "off"} · Orbit:{" "}
                {scene.orbit ? "on" : "off"}
              </p>
            </article>
          ))}
        </section>
      )}
      {JSON.stringify(base.review) !== JSON.stringify(project.review) && (
        <section>
          <h4>
            Proposed concept review · {project.review?.requirements.length ?? 0}{" "}
            requirements · {project.review?.assumptions.length ?? 0} assumptions
          </h4>
          <ReviewChanges base={base.review} next={project.review} />
          {(base.review?.comments?.length ||
            base.review?.assumptions.some((a) => a.evidenceSnapshot)) && (
            <p className="assistant-preview-note">
              Your evidence snapshots and revision comments stay exactly as you
              recorded them.
            </p>
          )}
        </section>
      )}
    </details>
  );
}
const BRIEF_LABELS: Record<keyof ConceptReview["brief"], string> = {
  targetUser: "Target user",
  problem: "Problem",
  outcome: "Outcome",
  scenario: "Scenario",
  constraints: "Constraints",
  reviewQuestion: "Review question",
};
function ReviewChanges({
  base,
  next,
}: {
  base?: ConceptReview;
  next?: ConceptReview;
}) {
  const briefEntries = (Object.keys(BRIEF_LABELS) as Array<keyof ConceptReview["brief"]>).map(
    (field) => ({ field, before: base?.brief[field], after: next?.brief[field] }),
  );
  const recordIds = (
    key: "requirements" | "assumptions",
  ): string[] => [
    ...new Set([
      ...(base?.[key] ?? []).map((record) => record.id),
      ...(next?.[key] ?? []).map((record) => record.id),
    ]),
  ];
  const linksOf = (record: { itemIds: string[]; connectionIds: string[] }) =>
    `${record.itemIds.length} items · ${record.connectionIds.length} connections`;
  return (
    <div className="assistant-review-changes">
      <dl>
        {briefEntries
        .filter(({ before, after }) => before !== after)
        .map(({ field, before, after }) => (
          <div key={field}>
            <dt>{BRIEF_LABELS[field]}</dt>
            <dd>
              <span>{before || "—"}</span>
              <span aria-label="changes to"> → </span>
              <span>{after || "—"}</span>
            </dd>
          </div>
        ))}
      </dl>
      {recordIds("requirements").map((id) => {
        const before = base?.requirements.find((record) => record.id === id),
          after = next?.requirements.find((record) => record.id === id);
        if (JSON.stringify(before) === JSON.stringify(after)) return null;
        return (
          <article key={id}>
            <span>
              Requirement · {!before ? "Added" : !after ? "Removed" : "Updated"}
            </span>
            <strong>{after?.text || before?.text}</strong>
            {(before?.verification || after?.verification) &&
              before?.verification !== after?.verification && (
                <p>
                  Verification: {before?.verification || "—"} →{" "}
                  {after?.verification || "—"}
                </p>
              )}
            {before && after && linksOf(before) !== linksOf(after) && (
              <p>
                Allocations: {linksOf(before)} → {linksOf(after)}
              </p>
            )}
          </article>
        );
      })}
      {recordIds("assumptions").map((id) => {
        const before = base?.assumptions.find((record) => record.id === id),
          after = next?.assumptions.find((record) => record.id === id);
        if (JSON.stringify(before) === JSON.stringify(after)) return null;
        return (
          <article key={id}>
            <span>
              Assumption · {!before ? "Added" : !after ? "Removed" : "Updated"}
            </span>
            <strong>{after?.text || before?.text}</strong>
            {(before?.status || after?.status) &&
              before?.status !== after?.status && (
                <p>
                  Status: {before?.status || "—"} → {after?.status || "—"}
                </p>
              )}
            {before?.evidence !== after?.evidence && (
              <p>Evidence: {after?.evidence || "—"}</p>
            )}
            {before && after && linksOf(before) !== linksOf(after) && (
              <p>
                Allocations: {linksOf(before)} → {linksOf(after)}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
export function AssistantPanel({
  editor,
  onClose,
  visible = true,
  embedded = false,
  store: suppliedStore,
}: {
  editor: Editor;
  onClose: () => void;
  visible?: boolean;
  embedded?: boolean;
  store?: SettingsStore;
}) {
  const projectId = editor.committedProject.id;
  const [fallbackStore] = useState(() => createSettings(null));
  const store = suppliedStore ?? fallbackStore;
  const connection = useSyncExternalStore(store.subscribe, store.snapshot);
  const settings = { ...connection.connection, apiKey: connection.key };
  const [initialLoad] = useState(() => loadConversationSession(projectId));
  const [archive, setArchive] = useState<ConversationArchive>(
    initialLoad.archive,
  );
  const archiveRef = useRef(archive);
  archiveRef.current = archive;
  const sessionRef = useRef<ConversationSession>(initialLoad.session);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<DocumentAttachment[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<
    { key: string; name: string }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState(false);
  const current = useRef(editor);
  current.current = editor;
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const closed = useRef(false);
  const visibility = useRef(visible);
  visibility.current = visible;
  const closeButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const proposalRef = useRef<ActiveProposal | null>(null);
  const previousProvider = useRef(settings.provider);
  const activeChatIdRef = useRef<string | null>(archive.activeId);
  const active = activeConversation(archive);
  activeChatIdRef.current = active?.id ?? null;
  const messages = active?.messages ?? [];
  const attachmentsRef = useRef<DocumentAttachment[]>([]);
  attachmentsRef.current = attachments;
  const extractions = useRef(new Map<string, AbortController>());
  const extractionGeneration = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const uid = useId();
  const provider = providerById(settings.provider)?.name ?? settings.provider;
  const ready = !!settings.apiKey.trim() && !!settings.model.trim();
  const stale = proposal !== null && proposal.base !== editor.committedProject;
  const bounds = proposal ? contentBounds(proposal.project) : null;
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      request.current?.abort();
      request.current = null;
      stopExtractions();
    };
  }, []);
  useEffect(() => {
    closed.current = !visible;
    if (!visible) {
      request.current?.abort();
      request.current = null;
      // Extraction stops when hidden; finished attachments and drafts survive.
      stopExtractions();
      setBusy(false);
      return;
    }
    const previous = document.activeElement as HTMLElement | null;
    (ready
      ? input.current
      : document.querySelector<HTMLInputElement>(".assistant-settings select")
    )?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, [visible]);
  useEffect(() => {
    request.current?.abort();
    request.current = null;
    // A late extraction must not attach after the connection changed.
    stopExtractions();
    setBusy(false);
    hideProposal();
    setError("");
    const record = activeConversation(archiveRef.current);
    if (record && previousProvider.current !== settings.provider) {
      // Earlier messages stay visible but leave the new provider's history.
      commit((previous) =>
        setConversationHistory(previous, record.id, record.messages, {
          provider: settings.provider,
          boundary: record.messages.length,
        }),
      );
      setNotice(
        "Provider changed. The next request starts a fresh conversation; earlier messages remain visible.",
      );
    }
    previousProvider.current = settings.provider;
  }, [connection]);
  useEffect(() => {
    const load = loadConversationSession(projectId);
    archiveRef.current = load.archive;
    setArchive(load.archive);
    sessionRef.current = load.session;
    previousProvider.current = settings.provider;
    hideProposal();
    setDraft("");
    // Attachments never cross projects; document bytes are not persisted.
    stopExtractions();
    setAttachments([]);
    setPendingAttachments([]);
    setBusy(false);
    setError("");
    setNotice("");
    setStorageError(false);
    setRenamingId(null);
    setPendingDeleteId(null);
    return () => {
      request.current?.abort();
      request.current = null;
      stopExtractions();
    };
  }, [projectId]);
  useEffect(() => {
    if (!messages.length && !busy && !proposal) return;
    messagesEnd.current?.scrollIntoView?.({
      block: "nearest",
      behavior: "smooth",
    });
  }, [messages, busy, proposal]);
  function stop() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setNotice("Response stopped. You can send another message.");
  }
  function stopExtractions() {
    extractionGeneration.current++;
    for (const controller of extractions.current.values()) controller.abort();
    extractions.current.clear();
    setPendingAttachments([]);
  }
  function commit(
    update: (previous: ConversationArchive) => ConversationArchive,
  ) {
    const next = update(archiveRef.current);
    archiveRef.current = next;
    setArchive(next);
    const session = sessionRef.current;
    // Every write carries the session acquired with this archive; a stale
    // or mismatched session never falls back to an unvalidated save.
    setStorageError(
      !(
        session.projectId === projectId &&
        saveConversations(projectId, next, session)
      ),
    );
  }
  function effectiveBoundary(record: ConversationRecord) {
    return record.provider && record.provider !== settings.provider
      ? record.messages.length
      : record.boundary;
  }
  function showProposal(
    built: Proposal,
    conversationId: string,
    ownedProjectId: string,
  ) {
    proposalRef.current = {
      ...built,
      conversationId,
      projectId: ownedProjectId,
    };
    setProposal(built);
  }
  function hideProposal() {
    proposalRef.current = null;
    setProposal(null);
  }
  // Switching away from a chat ends all of its pending work: requests,
  // extractions, previews, and compose state stay owned by their chat.
  function deactivateConversation() {
    request.current?.abort();
    request.current = null;
    stopExtractions();
    setBusy(false);
    hideProposal();
    setDraft("");
    setAttachments([]);
    setError("");
    setNotice("");
    setRenamingId(null);
    setPendingDeleteId(null);
  }
  function createChat() {
    deactivateConversation();
    const started = startConversation(archiveRef.current);
    commit(() => started.archive);
  }
  function selectConversation(conversationId: string) {
    if (conversationId === archiveRef.current.activeId) return;
    deactivateConversation();
    commit((previous) => ({ ...previous, activeId: conversationId }));
  }
  function removeConversation(conversationId: string) {
    if (archiveRef.current.activeId === conversationId)
      deactivateConversation();
    commit((previous) => deleteConversation(previous, conversationId));
  }
  function confirmRename(conversationId: string) {
    const name = renameDraft;
    setRenamingId(null);
    commit((previous) => renameConversation(previous, conversationId, name));
  }
  function removeAttachment(id: string) {
    attachmentsRef.current = attachmentsRef.current.filter(
      (attachment) => attachment.id !== id,
    );
    setAttachments(attachmentsRef.current);
  }
  async function attach(files: FileList) {
    // One selection at a time: pending work reserves its budget, and the
    // picker is disabled while extraction runs.
    if (extractions.current.size > 0) return;
    const startedConnection = store.snapshot();
    const startProjectId = current.current.committedProject.id;
    const startChatId = activeChatIdRef.current;
    const startedGeneration = extractionGeneration.current;
    for (const file of Array.from(files)) {
      if (!mounted.current || closed.current || !visibility.current || store.snapshot() !== startedConnection || current.current.committedProject.id !== startProjectId || activeChatIdRef.current !== startChatId || extractionGeneration.current !== startedGeneration) break;
      // Unique per extraction, so a settled older run can never delete a
      // newer run's ownership of the same file.
      const token = createId();
      const controller = new AbortController();
      extractions.current.set(token, controller);
      setPendingAttachments((list) => [
        ...list,
        { key: token, name: file.name },
      ]);
      const extractionActive = () =>
        mounted.current &&
        !closed.current &&
        visibility.current &&
        store.snapshot() === startedConnection &&
        current.current.committedProject.id === startProjectId &&
        activeChatIdRef.current === startChatId &&
        extractionGeneration.current === startedGeneration &&
        extractions.current.get(token) === controller &&
        !controller.signal.aborted;
      try {
        const attachment = await ingestDocument({
          file,
          signal: controller.signal,
          budget: attachmentBudget(attachmentsRef.current),
        });
        if (!extractionActive()) continue;
        // Revalidate against what actually attached while this ran.
        const now = attachmentBudget(attachmentsRef.current);
        if (
          now.files >= DOCUMENT_LIMITS.maxFiles ||
          now.totalBytes + attachment.sizeBytes > DOCUMENT_LIMITS.maxTotalBytes
        ) {
          setError(
            `"${attachment.name}" no longer fits within the attachment limits. Remove a document and try again.`,
          );
          continue;
        }
        const refit = refitAttachment(
          attachment,
          DOCUMENT_LIMITS.maxTotalTextChars - now.totalTextChars,
        );
        if (!refit) {
          setError(
            "The attachment text budget was used while this document was read. Remove a document and try again.",
          );
          continue;
        }
        attachmentsRef.current = [...attachmentsRef.current, refit];
        setAttachments(attachmentsRef.current);
      } catch (cause) {
        if (extractionActive())
          setError(
            redact(
              cause instanceof Error
                ? cause.message
                : `"${file.name}" could not be read.`,
              settings.apiKey.trim(),
            ).slice(0, 700),
          );
      } finally {
        if (extractions.current.get(token) === controller) {
          extractions.current.delete(token);
          setPendingAttachments((list) => list.filter((pending) => pending.key !== token));
        }
      }
    }
  }
  function close() {
    closed.current = true;
    request.current?.abort();
    request.current = null;
    setBusy(false);
    onClose();
  }
  async function send() {
    if (
      request.current ||
      closed.current ||
      !visibility.current ||
      !ready ||
      !draft.trim() ||
      pendingAttachments.length > 0 ||
      extractions.current.size > 0 ||
      current.current.isGesturing
    )
      return;
    const base = current.current.committedProject;
    const startedConnection = store.snapshot();
    const controller = new AbortController();
    request.current = controller;
    const text = draft.trim();
    // Chat names come from the same redacted text as the stored transcript;
    // an echoed key must never reach storage through the name.
    const autoName = nameFromMessage(redact(text, settings.apiKey.trim()));
    // The first message in an unnamed chat also names that chat.
    let working = archiveRef.current;
    let conversation = activeConversation(working);
    if (!conversation) {
      const started = startConversation(working, autoName);
      working = started.archive;
      conversation = started.record;
    }
    const conversationId = conversation.id;
    const boundaryStart = effectiveBoundary(conversation);
    // Extracted document text reaches the provider only with this explicit
    // send, delimited as untrusted data; the saved chat keeps names only.
    const sending = [...attachmentsRef.current];
    const names = sending.map((attachment) => attachment.name).join(", ");
    const sent = sending.length
      ? `${text}\n\n[${names} — attached document text is included in this message]`
      : text;
    let staged = setConversationHistory(
      working,
      conversationId,
      [
        ...conversation.messages,
        { role: "user", content: redact(sent, settings.apiKey.trim()) },
      ],
      { provider: settings.provider, boundary: boundaryStart },
    );
    if (
      !conversation.messages.length &&
      conversation.name === DEFAULT_CONVERSATION_NAME
    ) {
      staged = renameConversation(staged, conversationId, autoName);
    }
    commit(() => staged);
    const stagedRecord = staged.conversations.find(
      (record) => record.id === conversationId,
    )!;
    setDraft("");
    hideProposal();
    setError("");
    setNotice("");
    setBusy(true);
    setSettingsOpen(false);
    const active = () =>
      mounted.current &&
      !closed.current &&
      visibility.current &&
      store.snapshot() === startedConnection &&
      request.current === controller &&
      !controller.signal.aborted &&
      current.current.committedProject.id === base.id &&
      activeChatIdRef.current === conversationId;
    try {
      const outbound = stagedRecord.messages
        .slice(stagedRecord.boundary)
        .map((message, index, all) =>
          index === all.length - 1 && sending.length
            ? {
                ...message,
                content: redact(
                  `${text}\n\n${attachmentContext(sending)}`,
                  settings.apiKey.trim(),
                ),
              }
            : message,
        );
      const response = await requestAssistant({
        settings: {
          ...settings,
          model: settings.model.trim(),
          apiKey: settings.apiKey.trim(),
        },
        messages: outbound,
        project: base,
        selectedIds: [...current.current.selectedIds],
        signal: controller.signal,
      });
      if (!active()) return;
      const reply = redact(response.text, settings.apiKey.trim());
      if (reply) {
        const currentRecord = archiveRef.current.conversations.find(
          (record) => record.id === conversationId,
        );
        if (currentRecord)
          commit((previous) =>
            setConversationHistory(
              previous,
              conversationId,
              [...currentRecord.messages, { role: "assistant", content: reply }],
              { provider: settings.provider, boundary: currentRecord.boundary },
            ),
          );
      }
      if (response.edits !== undefined) {
        const built = buildProposal(base, response.edits);
        showProposal({ ...built, base }, conversationId, base.id);
      }
      // Attachments are consumed once their text reached the provider.
      if (sending.length) {
        const sentIds = new Set(sending.map((attachment) => attachment.id));
        attachmentsRef.current = attachmentsRef.current.filter(
          (attachment) => !sentIds.has(attachment.id),
        );
        setAttachments(attachmentsRef.current);
      }
    } catch (cause) {
      if (active())
        setError(
          redact(
            cause instanceof Error
              ? cause.message
              : "Could not complete this request. Check your settings and try again.",
            settings.apiKey.trim(),
          ).slice(0, 700),
        );
    } finally {
      if (active()) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  function apply() {
    const pending = proposalRef.current;
    if (!pending || current.current.isGesturing) return;
    // A preview belongs to one chat in one project; it cannot follow a
    // switch into another conversation.
    if (
      pending.conversationId !== activeChatIdRef.current ||
      pending.projectId !== current.current.committedProject.id
    )
      return;
    if (!current.current.restoreRevision(pending.project, pending.base)) {
      setError(
        "Your project changed. Discard this preview and ask again using the current project.",
      );
      return;
    }
    hideProposal();
    setNotice("Changes applied. Undo returns to your previous work.");
  }
  return (
    <aside
      className="assistant-panel"
      hidden={!visible}
      role="dialog"
      aria-modal="false"
      aria-label="AI assistant"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
    >
      {!embedded && (
        <header className="assistant-heading">
          <div className="assistant-title">
            <span className="assistant-mark">
              <Sparkles size={18} />
            </span>
            <div>
              <h2>AI assistant</h2>
              <p>Think it through. Try it on canvas.</p>
            </div>
          </div>
          <button
            ref={closeButton}
            className="icon-button"
            aria-label="Close AI assistant"
            onClick={close}
          >
            <X size={19} />
          </button>
        </header>
      )}
      <div className="assistant-context">
        <span className="assistant-eyebrow">CURRENT CONCEPT</span>
        <strong>{editor.committedProject.name}</strong>
        <span>
          {editor.committedProject.items.length} items ·{" "}
          {editor.committedProject.presentation?.scenes.length ?? 0} scenes ·{" "}
          {editor.selectedIds.length} selected
        </span>
      </div>
      <div className="assistant-toolbar">
        <button
          aria-expanded={settingsOpen}
          aria-controls={`${uid}-settings`}
          onClick={() => setSettingsOpen(!settingsOpen)}
        >
          <Settings2 size={14} /> {provider} <ChevronDown size={13} />
        </button>
        <button aria-label="New chat" onClick={createChat}>
          <MessageSquarePlus size={14} /> New chat
        </button>
      </div>
      {archive.conversations.length > 0 && (
        <nav className="assistant-chats" aria-label="Chats">
          {archive.conversations.map((conversation) => {
            const isActive = conversation.id === archive.activeId;
            if (renamingId === conversation.id) {
              return (
                <div
                  key={conversation.id}
                  className="assistant-chat is-renaming"
                >
                  <label className="sr-only" htmlFor={`${uid}-${conversation.id}-name`}>
                    Chat name
                  </label>
                  <input
                    id={`${uid}-${conversation.id}-name`}
                    autoFocus
                    onFocus={(event) => event.currentTarget.select()}
                    value={renameDraft}
                    maxLength={60}
                    onChange={(event) => setRenameDraft(event.target.value)}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key === "Enter") {
                        event.preventDefault();
                        confirmRename(conversation.id);
                      } else if (event.key === "Escape") {
                        event.preventDefault();
                        setRenamingId(null);
                      }
                    }}
                    onBlur={() => confirmRename(conversation.id)}
                  />
                  <button
                    aria-label={`Save chat name ${conversation.name}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => confirmRename(conversation.id)}
                  >
                    <Check size={13} />
                  </button>
                  <button
                    aria-label="Cancel renaming chat"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setRenamingId(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            }
            if (pendingDeleteId === conversation.id) {
              return (
                <div
                  key={conversation.id}
                  className="assistant-chat is-deleting"
                >
                  <span>Delete this chat?</span>
                  <button
                    aria-label={`Confirm deleting ${conversation.name}`}
                    onClick={() => removeConversation(conversation.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                  <button
                    aria-label={`Keep ${conversation.name}`}
                    onClick={() => setPendingDeleteId(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            }
            return (
              <div
                key={conversation.id}
                className={`assistant-chat${isActive ? " is-active" : ""}`}
              >
                <button
                  className="assistant-chat-select"
                  aria-current={isActive || undefined}
                  title={conversation.name}
                  onClick={() => selectConversation(conversation.id)}
                >
                  {conversation.name}
                </button>
                <button
                  aria-label={`Rename ${conversation.name}`}
                  onClick={() => {
                    setPendingDeleteId(null);
                    setRenamingId(conversation.id);
                    setRenameDraft(conversation.name);
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  aria-label={`Delete ${conversation.name}`}
                  onClick={() => {
                    setRenamingId(null);
                    setPendingDeleteId(conversation.id);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </nav>
      )}
      <div className="assistant-scroll">
        {settingsOpen && (
          <AssistantSettings
            store={store}
            visible={visible}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {messages.length === 0 && (
          <section className="assistant-welcome">
            <Sparkles size={25} />
            <h3>What are you imagining?</h3>
            <p>
              Explore your concept, arrange components, or shape a presentation.
              Preview every proposed edit before applying it.
            </p>
            <div className="assistant-starters">
              {[...taskStarters(editor.committedProject), ...starters].map(
                (starter) => (
                  <button
                    key={starter.label}
                    onClick={() => {
                      setDraft(starter.prompt);
                      input.current?.focus();
                    }}
                  >
                    {starter.label}
                    <ArrowUp size={14} />
                  </button>
              ))}
            </div>
          </section>
        )}
        <div
          className="assistant-messages"
          role="log"
          aria-label="Conversation"
          aria-live="polite"
        >
          {messages.map((message, index) => (
            <article
              key={index}
              className={`assistant-message ${message.role}`}
            >
              <span>{message.role === "user" ? "You" : "Assistant"}</span>
              <p>{message.content}</p>
            </article>
          ))}
          {busy && (
            <p className="assistant-thinking" role="status">
              <span /> Thinking about your concept…
            </p>
          )}
        </div>
        {proposal && bounds && (
          <section className="assistant-proposal" aria-label="Proposed changes">
            <span className="assistant-eyebrow">PREVIEW · NOT APPLIED</span>
            <h3>Proposed changes</h3>
            <svg
              role="img"
              aria-label="Proposed layout preview"
              viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
            >
              <Scene project={proposal.project} idPrefix={`assistant-${uid}`} />
            </svg>
            <ul>
              {proposal.summary.map((summary, index) => (
                <li key={index}>{summary}</li>
              ))}
            </ul>
            <p className="assistant-preview-note">
              2D layout preview. Listed scene and 3D changes apply with the
              proposal.
            </p>
            <ProposalDetails {...proposal} />
            {stale && (
              <p className="assistant-warning" role="status">
                Your project changed since this request. Discard this preview
                and ask again to regenerate it from your current work.
              </p>
            )}
            {editor.isGesturing && (
              <p className="assistant-warning">
                Finish the current edit before applying changes.
              </p>
            )}
            <div className="assistant-proposal-actions">
              <button
                className="primary-button"
                disabled={stale || editor.isGesturing}
                onClick={apply}
              >
                <Check size={14} /> Apply changes
              </button>
              <button
                className="assistant-secondary"
                onClick={() => {
                  hideProposal();
                  setNotice("Proposal discarded. Your project is unchanged.");
                }}
              >
                Discard
              </button>
            </div>
          </section>
        )}
        {error && (
          <p className="assistant-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="assistant-notice" role="status">
            {notice}
          </p>
        )}
        {storageError && (
          <p className="assistant-warning">
            Your chats could not be saved in this browser. You can keep
            working while the panel is open.
          </p>
        )}
        <div ref={messagesEnd} />
      </div>
      <form
        className="assistant-compose"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {!ready && (
          <p className="assistant-setup-hint">
            Add a model and API key to send a message.
          </p>
        )}
        {editor.isGesturing && (
          <p className="assistant-setup-hint">
            Finish the current edit before sending.
          </p>
        )}
        {pendingAttachments.length > 0 && (
          <p className="assistant-setup-hint" role="status">
            Waiting for attached documents to finish extracting.
          </p>
        )}
        {(attachments.length > 0 || pendingAttachments.length > 0) && (
          <ul className="assistant-attachments" aria-label="Attached documents">
            {pendingAttachments.map((pending) => (
              <li
                key={pending.key}
                className="assistant-attachment is-pending"
              >
                <FileText size={15} />
                <div className="assistant-attachment-body">
                  <span className="assistant-attachment-name">
                    {pending.name}
                  </span>
                  <span className="assistant-attachment-meta">
                    Extracting text…
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`Cancel attaching ${pending.name}`}
                  onClick={() => {
                    extractions.current.get(pending.key)?.abort();
                  }}
                >
                  <X size={13} />
                </button>
              </li>
            ))}
            {attachments.map((attachment) => (
              <li key={attachment.id} className="assistant-attachment">
                <FileText size={15} />
                <div className="assistant-attachment-body">
                  <span className="assistant-attachment-name">
                    {attachment.name}
                  </span>
                  <span className="assistant-attachment-meta">
                    {attachmentSummary(attachment)}
                  </span>
                  {(attachment.truncated || attachment.partial) && (
                    <span className="assistant-attachment-flag">
                      {[
                        ...(attachment.truncated ? ["truncated"] : []),
                        ...(attachment.partial ? ["partial extraction"] : []),
                      ].join(" · ")}
                    </span>
                  )}
                  {attachment.notes.map((note) => (
                    <span key={note} className="assistant-attachment-note">
                      {note}
                    </span>
                  ))}
                  <details className="assistant-attachment-preview">
                    <summary>Preview extracted text</summary>
                    <pre>{attachment.text}</pre>
                  </details>
                </div>
                <button
                  type="button"
                  aria-label={`Remove attachment ${attachment.name}`}
                  onClick={() => removeAttachment(attachment.id)}
                >
                  <X size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="sr-only" htmlFor={`${uid}-message`}>
          Message
        </label>
        <div className="assistant-input">
          <textarea
            maxLength={12000}
            id={`${uid}-message`}
            ref={input}
            rows={3}
            value={draft}
            placeholder="Ask about your concept…"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="button"
            className="assistant-attach"
            aria-label="Attach documents"
            disabled={busy || pendingAttachments.length > 0}
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip size={15} />
          </button>
          {busy ? (
            <button
              type="button"
              className="assistant-stop"
              aria-label="Stop response"
              onClick={stop}
            >
              <Square size={15} />
            </button>
          ) : (
            <button
              type="submit"
              className="assistant-send"
              aria-label="Send message"
              disabled={
                !ready ||
                !draft.trim() ||
                editor.isGesturing ||
                pendingAttachments.length > 0
              }
            >
              <ArrowUp size={19} />
            </button>
          )}
        </div>
        <p className="assistant-disclosure">
          Sending shares this project, selection, any attached document text,
          and chat with {provider}. Chat text is saved in this browser;
          attachments are read on this device and sent only with your message.
        </p>
        <input
          ref={fileInput}
          className="assistant-file-input"
          type="file"
          multiple
          hidden
          accept=".txt,.text,.md,.markdown,.pdf,.docx"
          onChange={(event) => {
            const files = event.target.files;
            if (files?.length) void attach(files);
            event.target.value = "";
          }}
        />
      </form>
    </aside>
  );
}
