// The assistant's state (ruling R213, after Schematica's assistant-ui): the
// provider settings (the key in memory, on this device only when remembered),
// the thread, the request in flight and its draft, the preview waiting for
// the maker, the attached documents, the token counts, and the saved
// conversations. Nothing is fetched until send().
//
// One reply is one undo step: the model's tools work on a draft of the design;
// when the reply ends, the draft opens in the preview dialog, or (with
// previews off and nothing that must be seen first) goes into the design at
// once through onApply. A reply that failed, was stopped or refused leaves the
// design alone.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Warning } from "../checks";
import type { Design } from "../design/types";
import { ASSISTANT, PANEL } from "../i18n/assistant";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import type { Lang } from "../i18n/lang";
import { getPart } from "../parts/catalog";
import type { CustomPartSpec } from "../parts/custom";
import { isAssistantPart, libraryCustomParts } from "../parts/customRegistry";
import { runRequest, runSingleShot, type ToolCall } from "./agent";
import { makeProposal, mustPreview, type Proposal } from "./changes";
import { trimHistory } from "./context";
import { createConversationStore, type Conversation, type VisibleRole } from "./conversations";
import { useDocuments } from "./documents/useDocuments";
import { dynamicSystem, stableSystem } from "./prompt";
import { PRESETS, checkBaseUrl, keyOptional, type ChatMessage, type PresetId, type ProviderSettings } from "./providers";
import {
  defaultSettings,
  forgetKey as forgetStoredKey,
  hostOf,
  loadKey,
  loadSettings,
  saveKey,
  saveSettings,
  type StoredSettings,
} from "./settings";
import { SKILLS, type SkillId } from "./skills";
import { ChatFailure, type ChatError } from "./stream";
import { TOOLS, createExecutor } from "./tools";
import { addUsage, emptyUsage, estimateCost, type Usage } from "./usage";

export { hostOf };

/** One row of the thread. Only `role` and `text` (with `note`) are kept in the saved conversation. */
export type ThreadItem = {
  id: number;
  role: VisibleRole;
  text: string;
  /** A user message as the model reads it (the visible text adds the attached sources). */
  prompt?: string;
  /** Said under a reply: cut short, stopped, no tools, the round cap. */
  note?: string;
  /** The design this reply put in: "Undo this" is live only while the open design is exactly it. */
  applied?: Design;
  /** What the reply's draft added or changed, for "Show changes". */
  touched?: { parts: string[]; wires: string[] };
  /** What became of the reply's draft; the model is told next time. */
  outcome?: "applied" | "discarded" | "stale";
};
export type Failure = ChatError | { kind: "stream"; detail: string } | { kind: "not-json" };
export type View = "chat" | "setup" | "history";
export type Pending = { proposal: Proposal; reply: number };
export type LastUsage = { usage: Usage | null; lastCost: number | null; threadCost: number | null };
export type Connection = "unset" | "untested" | "ready" | "single";

export function presetSettings(preset: PresetId): ProviderSettings {
  const p = PRESETS[preset];
  return { preset, kind: p.kind, baseUrl: p.baseUrl, model: p.model, effort: "medium" };
}

/** True when the settings and key are complete enough to send. */
export function setupReady(s: ProviderSettings, key: string): boolean {
  if ((!key.trim() && !keyOptional(s)) || !s.model.trim()) return false;
  return s.kind === "anthropic" || checkBaseUrl(s.baseUrl) === "ok";
}

export const sameConnection = (a: ProviderSettings, b: ProviderSettings) =>
  a.preset === b.preset && a.kind === b.kind && a.baseUrl.trim() === b.baseUrl.trim() && a.model.trim() === b.model.trim() && a.effort === b.effort;

export function connectionOf(s: StoredSettings, key: string): Connection {
  if (!setupReady(s, key)) return "unset";
  if (s.tools === false) return "single";
  return s.connected || s.tools === true ? "ready" : "untested";
}

/**
 * The turns the model is given: the maker's and the assistant's words,
 * alternating, with what became of each draft, so a discarded edit is never
 * taken for done. An earlier unanswered message gives way to the next.
 */
export function requestHistory(items: readonly Pick<ThreadItem, "role" | "text" | "prompt" | "outcome">[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const it of items) {
    if (it.role !== "user" && it.role !== "assistant") continue;
    const said = it.role === "user" ? (it.prompt ?? it.text) : it.text;
    const outcome = it.outcome ? ASSISTANT_EDIT.en.outcome[it.outcome] : "";
    const content = outcome ? `${said.trim() || "(proposed changes)"}\n\n${outcome}` : said;
    if (!content.trim()) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === it.role) {
      if (it.role === "user") out.pop();
      else {
        prev.content += `\n\n${content}`;
        continue;
      }
    }
    out.push({ role: it.role, content });
  }
  return out;
}

/** The status line of one tool call, in the maker's language. */
export function stepText(call: ToolCall, lang: Lang, d?: Design): string {
  const t = ASSISTANT_EDIT[lang].status;
  const input = (call.input && typeof call.input === "object" ? call.input : {}) as Record<string, unknown>;
  const raw = (k: string) => String(input[k] ?? "").slice(0, 60);
  switch (call.name) {
    case "search_parts":
      return t.search(raw("query"));
    case "get_part":
      return t.part(getPart(String(input.type ?? ""))?.name ?? raw("type"));
    case "get_design":
      return t.design;
    case "run_checks":
      return t.checks;
    case "apply_edits":
      return t.edits(Array.isArray(input.ops) ? input.ops.length : 0);
    case "pin_setup_code":
      return t.code;
    case "read_skill": {
      const skill = SKILLS.find((s) => s.id === input.skill);
      return t.skill(skill ? ASSISTANT_PANEL[lang].skillName[skill.id] : raw("skill"));
    }
    case "connect_for_me": {
      const part = d?.parts.find((p) => p.id === input.part);
      return t.connect(part?.name ?? raw("part"));
    }
    case "starter_program":
      return t.program;
    default:
      return t.other(call.name.slice(0, 40));
  }
}

const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** What is kept of a thread: the words, each reply's note after it. */
const visibleOf = (items: readonly ThreadItem[]) => items.map((i) => ({ role: i.role, text: i.note ? `${i.text}${i.text ? "\n\n" : ""}${i.note}` : i.text }));

export type AssistantOptions = {
  readOnly?: boolean;
  /** The selected part, if any: "this part" in the maker's words. */
  selected?: string | null;
  /** Puts a draft into the open design, as one undo step. */
  onApply?(next: Design): void;
  /** Takes the open design one step back (a reply's "Undo this"). */
  onUndo?(): void;
  /** Marks what a reply changed on the diagram, while the design is `on`. */
  onHighlight?(h: { parts: string[]; wires: string[] } | null, on?: Design): void;
  /** Own parts an applied draft brought in that this device's library doesn't hold. */
  onSaveOwnParts?(specs: CustomPartSpec[]): string[] | void;
  onBusy?(busy: boolean): void;
};

export function useAssistant(design: Design, lang: Lang, o: AssistantOptions = {}) {
  const initial = useRef<{ settings: StoredSettings; key: string } | null>(null);
  if (!initial.current) {
    const s = loadSettings();
    initial.current = { settings: s, key: s.remember ? loadKey(hostOf(s)) : "" };
  }
  const [settings, setSettings] = useState<StoredSettings>(initial.current.settings);
  const [key, setKey] = useState(initial.current.key);
  const connection = connectionOf(settings, key);
  const [view, setView] = useState<View>(() => (connection === "unset" ? "setup" : "chat"));
  const [items, setItems] = useState<ThreadItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [announce, setAnnounce] = useState("");
  const [composer, setComposer] = useState("");
  const [skill, setSkill] = useState<SkillId | "auto">("auto");
  // On for every session: a reload always comes back to previewing first.
  const [preview, setPreview] = useState(true);
  const [totals, setTotals] = useState<Usage>(emptyUsage);
  const [lastUsage, setLastUsage] = useState<LastUsage | null>(null);
  const [resumed, setResumed] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  // Moves on with every change to the saved conversations, so an open list shows it.
  const [, setArchiveTick] = useState(0);
  // Why the settings opened by themselves (a rejected key): said at the top of the sheet.
  const [setupNote, setSetupNote] = useState("");
  const docs = useDocuments();

  const opts = useRef(o);
  opts.current = o;
  const latest = useRef({ design, lang, settings, key, items, composer, skill, preview, totals, docs, pending });
  latest.current = { design, lang, settings, key, items, composer, skill, preview, totals, docs, pending };
  const abort = useRef<AbortController | null>(null);
  const stopReason = useRef<"user" | "closed" | "design" | null>(null);
  const whyStopped = () => stopReason.current;
  const nextId = useRef(1);
  const id = () => nextId.current++;
  // A request belongs to the thread it started in: a new thread or design moves this on.
  const generation = useRef(0);
  // A Fix's warnings, kept with the box's text until it is sent (a Fix before setup lands there).
  const queued = useRef<{ text: string; targets: Warning[] } | null>(null);

  // ---- The archive ----
  const archive = useMemo(() => createConversationStore(storage()), []);
  const session = useRef<{ id: string | null; designId: string; designName: string }>({ id: null, designId: design.id, designName: design.name });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveThread = useCallback(() => {
    if (saveTimer.current !== null) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const cur = latest.current;
    const s = session.current;
    if (!cur.items.length && !cur.composer.trim()) {
      if (s.id && archive.remove(s.id)) s.id = null;
    } else {
      const rec = archive.save({ id: s.id ?? undefined, designId: s.designId, designName: s.designName, draft: cur.composer, visible: visibleOf(cur.items), totals: cur.totals });
      if (rec) s.id = rec.id;
    }
    setHistoryFailed(archive.failed());
  }, [archive]);
  const scheduleSave = useCallback(() => {
    if (saveTimer.current !== null) return;
    saveTimer.current = setTimeout(saveThread, 400);
  }, [saveThread]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return;
    scheduleSave();
  }, [items, composer, totals, scheduleSave]);
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") saveThread();
    };
    window.addEventListener("pagehide", saveThread);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", saveThread);
      document.removeEventListener("visibilitychange", hidden);
      saveThread();
    };
  }, [saveThread]);

  const restore = useCallback((rec: Conversation) => {
    session.current = { id: rec.id, designId: rec.designId, designName: rec.designName };
    setItems(rec.visible.map((m) => ({ id: id(), role: m.role, text: m.text })));
    setComposer(rec.draft);
    setTotals(rec.totals);
    setLastUsage(Object.values(rec.totals).some(Boolean) ? { usage: null, lastCost: null, threadCost: null } : null);
    setResumed(true);
  }, []);
  // The open design's last thread comes back with the panel.
  useEffect(() => {
    first.current = false;
    const rec = archive.current();
    if (rec && rec.designId === design.id) restore(rec);
    setHistoryFailed(archive.failed());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearThread = useCallback(
    (keep: boolean) => {
      if (keep) saveThread();
      if (saveTimer.current !== null) clearTimeout(saveTimer.current);
      saveTimer.current = null;
      generation.current++;
      archive.clearActive();
      const d = latest.current.design;
      session.current = { id: null, designId: d.id, designName: d.name };
      latest.current.docs.clear();
      queued.current = null;
      setItems([]);
      setComposer("");
      setTotals(emptyUsage());
      setLastUsage(null);
      setResumed(false);
      setPending(null);
      setAnnounce("");
      opts.current.onHighlight?.(null);
    },
    [archive, saveThread],
  );

  // ---- Requests ----
  const stop = useCallback((reason: "user" | "closed" | "design" = "user") => {
    if (!abort.current) return;
    stopReason.current = reason;
    abort.current.abort();
  }, []);

  // Another design: what was said about the old one is archived, and a request on it ends.
  const designId = design.id;
  const seenDesign = useRef(designId);
  useEffect(() => {
    if (seenDesign.current === designId) return;
    seenDesign.current = designId;
    if (abort.current) {
      stopReason.current = "design";
      abort.current.abort();
      abort.current = null;
      setBusy(false);
    }
    clearThread(true);
  }, [designId, clearThread]);
  // The design changed under a running request (another tab, a load): the request ends, its draft is dropped.
  const requestBase = useRef<Design | null>(null);
  useEffect(() => {
    if (abort.current && requestBase.current && design !== requestBase.current) stop("design");
  }, [design, stop]);
  useEffect(() => () => abort.current?.abort(), []);

  useEffect(() => {
    docs.setBusy(busy);
    opts.current.onBusy?.(busy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  useEffect(() => () => opts.current.onBusy?.(false), []);

  const patch = (itemId: number, f: (m: ThreadItem) => ThreadItem) => setItems((xs) => xs.map((x) => (x.id === itemId ? f(x) : x)));
  const push = (...add: Omit<ThreadItem, "id">[]) => setItems((xs) => [...xs, ...add.map((a) => ({ ...a, id: id() }))]);

  /** Puts a draft into the design as one undo step, and keeps its own parts on this device. */
  const applyDraft = (p: Proposal, reply: number): boolean => {
    const cur = latest.current;
    if (cur.design !== p.base || opts.current.readOnly || !opts.current.onApply) {
      patch(reply, (m) => ({ ...m, outcome: "stale" }));
      push({ role: "status", text: ASSISTANT_PANEL[cur.lang].stale });
      return false;
    }
    opts.current.onApply(p.draft);
    // Only parts this reply made: not ones the design already carried, nor a library part the assistant placed.
    const library = new Set(libraryCustomParts().map((s) => s.id));
    const had = new Set((p.base.customParts ?? []).map((s) => s.id));
    const own = (p.draft.customParts ?? []).filter((s) => !had.has(s.id) && isAssistantPart(s.id) && !library.has(s.id));
    const lost = own.length ? opts.current.onSaveOwnParts?.(own) : undefined;
    if (lost?.length) push({ role: "error", text: ASSISTANT_PANEL[cur.lang].ownNotKept(lost.join(", ")) });
    patch(reply, (m) => ({ ...m, applied: p.draft, touched: p.touched, outcome: "applied" }));
    opts.current.onHighlight?.(p.touched, p.draft);
    return true;
  };

  const send = useCallback(async (text: string, o2: { targets?: readonly Warning[]; skill?: SkillId } = {}) => {
    const q = text.trim();
    const cur = latest.current;
    if (!q || abort.current || cur.pending || cur.docs.importing) return;
    const t = ASSISTANT_PANEL[cur.lang];
    if (!setupReady(cur.settings, cur.key)) {
      // Nothing set up: the message waits in the box while the settings open.
      if (o2.targets?.length) queued.current = { text: q, targets: [...o2.targets] };
      setComposer(q);
      setView("setup");
      setAnnounce(t.setUpFirst);
      return;
    }
    const targets = o2.targets ?? (queued.current?.text === q ? queued.current.targets : []);
    queued.current = null;
    const gen = generation.current;
    const lang = cur.lang;
    const base = cur.design;
    const readOnly = !!opts.current.readOnly;
    const settings = cur.settings;
    const key = cur.key;
    const singleShot = settings.tools === false;
    let draft = base;
    const run = createExecutor({ getDraft: () => draft, setDraft: (d) => (draft = d), lang, canEdit: !readOnly });
    const ctx = cur.docs.context();
    const shown = ctx.entries.length ? `${q}\n\n${t.sources(ctx.entries.map((e) => t.source(e.name, e.used, e.total, e.partial)).join("; "))}` : q;
    // A draft still waiting is dropped by a new message: one draft at a time (the dialog is modal, so this is a guard).
    const history = trimHistory(requestHistory([...cur.items, { role: "user", text: shown, prompt: q }]));
    const reply = id();
    setItems((xs) => [...xs, { id: id(), role: "user", text: shown, prompt: q }, { id: reply, role: "assistant", text: "" }]);
    setComposer("");
    setView("chat");
    setResumed(false);
    setAnnounce("");
    opts.current.onHighlight?.(null);
    const ac = new AbortController();
    abort.current = ac;
    stopReason.current = null;
    requestBase.current = base;
    setBusy(true);
    const live = () => generation.current === gen;
    const options = (system: { stable: string; dynamic: string }) => ({
      settings,
      key,
      system,
      history,
      attachment: ctx.text || undefined,
      run,
      signal: ac.signal,
      onText: (full: string) => {
        if (live()) patch(reply, (m) => ({ ...m, text: full }));
      },
      onTool: (call: ToolCall) => {
        if (!live()) return;
        const line = stepText(call, lang, draft);
        // Each step goes in before the reply's words, so the activity reads first.
        setItems((xs) => {
          const at = xs.findIndex((x) => x.id === reply);
          const step: ThreadItem = { id: id(), role: "status", text: line };
          return at < 0 ? [...xs, step] : [...xs.slice(0, at), step, ...xs.slice(at)];
        });
      },
    });
    let failure: Failure | null = null;
    let r: Awaited<ReturnType<typeof runRequest>> | null = null;
    let spent = emptyUsage();
    try {
      // Built here, not before busy is set: a throw while writing the prompt ends the request like any failure.
      const system = {
        stable: stableSystem(),
        dynamic: dynamicSystem(base, lang, { skill: o2.skill ?? cur.skill, userText: q, readOnly, singleShot, selected: opts.current.selected ?? undefined }),
      };
      r = singleShot ? await runSingleShot(options(system)) : await runRequest({ ...options(system), tools: TOOLS });
      if (!ac.signal.aborted && r.error) failure = r.error === "not-json" ? { kind: "not-json" } : { kind: "stream", detail: r.error };
    } catch (e) {
      if (e instanceof ChatFailure && e.usage) spent = e.usage;
      if (!ac.signal.aborted) failure = e instanceof ChatFailure ? e.chat : { kind: "unreachable" };
    }
    if (abort.current === ac) abort.current = null;
    requestBase.current = null;
    if (!live()) return;
    setBusy(false);
    // Read through a function: the ref is set by stop() while this request awaited.
    const stopped = ac.signal.aborted ? (whyStopped() ?? "user") : null;
    const usage = r?.usage ?? spent;
    const priced = settings.kind === "anthropic";
    const nextTotals = addUsage(latest.current.totals, usage);
    setTotals(nextTotals);
    setLastUsage({ usage, lastCost: priced ? estimateCost(settings.model, usage) : null, threadCost: priced ? estimateCost(settings.model, nextTotals) : null });
    // A request on exactly these settings answered: the status line says Ready.
    if (!failure && !stopped) {
      setSettings((s) => {
        if (s.connected || !sameConnection(s, settings) || latest.current.key !== key) return s;
        const next = { ...s, connected: true };
        saveSettings(next);
        return next;
      });
    }
    const e = ASSISTANT_EDIT[lang];
    const notes: string[] = [];
    if (r && !stopped && r.stop === "max_tokens") notes.push(ASSISTANT[lang].cutShort);
    if (r && !stopped && r.stop === "rounds") notes.push(e.rounds(r.rounds));
    if (r && !stopped && r.toolless) notes.push(e.toolless);
    if (r && !stopped && r.rejected !== undefined) notes.push(e.rejected);
    if (stopped === "closed") notes.push(ASSISTANT[lang].stoppedOnClose);
    else if (stopped) notes.push(t.stopped);
    const incomplete = r?.stop === "max_tokens" || r?.stop === "rounds";
    const refused = !!r && !stopped && r.stop === "refusal";
    const proposal = makeProposal(base, draft, lang, targets);
    setItems((xs) => {
      const out = xs.flatMap((x) => {
        if (x.id !== reply) return [x];
        const note = notes.join(" ") || undefined;
        // An empty bubble is dropped, unless the reply made a draft (its chips hang on it) or there is nothing else to show.
        if (!x.text && !note && !proposal) return failure || refused || stopped ? [] : [{ ...x, text: t.noReply }];
        return [{ ...x, note }];
      });
      if (failure) out.push({ id: id(), role: "error", text: failText(failure, lang, settings) });
      if (refused) out.push({ id: id(), role: "error", text: e.refusal });
      return out;
    });
    if (failure && (failure.kind === "key" || (failure.kind === "other" && failure.status === 404))) {
      setSetupNote(failText(failure, lang, settings));
      setView("setup");
    }
    if (proposal) {
      if (stopped === "design" || (!failure && !stopped && !refused && latest.current.design !== base)) {
        patch(reply, (m) => ({ ...m, outcome: "stale" }));
        push({ role: "status", text: t.stale });
      } else if (failure || stopped || refused) {
        patch(reply, (m) => ({ ...m, outcome: "discarded" }));
        push({ role: "status", text: t.discarded });
      } else if (latest.current.preview || targets.length || incomplete || mustPreview(proposal)) {
        // A reply that stopped partway may have left its draft half made: it is always shown first.
        setPending({ proposal, reply });
      } else applyDraft(proposal, reply);
    }
    if (!failure && !stopped) setAnnounce(PANEL[lang].answerDone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The preview dialog's answer. Apply is refused once the design has moved on from the draft's base. */
  const settle = useCallback((how: "apply" | "discard") => {
    const cur = latest.current;
    const p = cur.pending;
    if (!p) return;
    setPending(null);
    const t = ASSISTANT_PANEL[cur.lang];
    if (how === "apply") {
      if (applyDraft(p.proposal, p.reply)) push({ role: "status", text: t.applied });
    } else {
      patch(p.reply, (m) => ({ ...m, outcome: "discarded" }));
      push({ role: "status", text: t.discarded });
    }
    setAnnounce(how === "apply" ? t.applied : t.discarded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** "Undo this": only while the open design is exactly the one the reply made. */
  const undoReply = useCallback((itemId: number) => {
    const cur = latest.current;
    const m = cur.items.find((x) => x.id === itemId);
    if (!m?.applied || abort.current || m.applied !== cur.design) return;
    opts.current.onUndo?.();
    opts.current.onHighlight?.(null);
  }, []);
  const showChanges = useCallback((itemId: number) => {
    const m = latest.current.items.find((x) => x.id === itemId);
    // Marks belong to the design the reply made; on any other they would point at the wrong places.
    if (m?.touched && m.applied === latest.current.design) opts.current.onHighlight?.(m.touched, latest.current.design);
  }, []);

  const reset = useCallback(() => {
    if (abort.current || latest.current.pending) return;
    clearThread(true);
    setView("chat");
  }, [clearThread]);

  // ---- Saved conversations ----
  const conversations = useCallback((): Conversation[] => archive.list(), [archive]);
  const openConversation = useCallback(
    (cid: string) => {
      if (abort.current || latest.current.pending) return;
      if (cid !== session.current.id) {
        saveThread();
        const rec = archive.get(cid);
        if (!rec) return;
        archive.activate(cid);
        latest.current.docs.clear();
        generation.current++;
        restore(rec);
        opts.current.onHighlight?.(null);
      }
      setView("chat");
    },
    [archive, restore, saveThread],
  );
  const deleteConversation = useCallback(
    (cid: string) => {
      if (abort.current || latest.current.pending) return;
      if (archive.remove(cid) && cid === session.current.id) clearThread(false);
      setHistoryFailed(archive.failed());
      setArchiveTick((n) => n + 1);
    },
    [archive, clearThread],
  );
  const openHistory = useCallback(
    (on: boolean) => {
      if (on) saveThread();
      setView(on ? "history" : "chat");
    },
    [saveThread],
  );

  // ---- Settings ----
  /** Saves the sheet. `tested`: the last probe's answer, kept when it was made on exactly these values. */
  const saveSetup = useCallback((form: ProviderSettings, k: string, remember: boolean, tested: boolean | null): boolean => {
    const prev = latest.current.settings;
    const prevKey = latest.current.key;
    const kept = sameConnection(prev, form) && k === prevKey;
    const next: StoredSettings = {
      ...form,
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
      remember,
      tools: tested !== null ? tested : kept ? prev.tools : null,
      connected: kept ? prev.connected : false,
    };
    saveSettings(next);
    if (remember && k) saveKey(hostOf(next), k);
    else forgetStoredKey();
    setSettings(next);
    setKey(k);
    const ok = setupReady(next, k);
    setSetupNote("");
    if (ok) setView("chat");
    return ok;
  }, []);
  /** A probe on the saved values: the status line says what it found at once. */
  const recordProbe = useCallback((form: ProviderSettings, k: string, tools: boolean) => {
    setSettings((s) => {
      if (!sameConnection(s, form) || latest.current.key !== k) return s;
      const next = { ...s, tools };
      saveSettings(next);
      return next;
    });
  }, []);
  const forgetKey = useCallback(() => {
    forgetStoredKey();
    setKey("");
    setSettings((s) => {
      const next = { ...s, remember: false, connected: false };
      saveSettings(next);
      return next;
    });
  }, []);

  const fill = useCallback((text: string, chosen?: SkillId | "auto") => {
    if (chosen) setSkill(chosen);
    setComposer(text);
  }, []);
  const queue = useCallback((text: string, targets: readonly Warning[]) => {
    queued.current = { text, targets: [...targets] };
    setComposer(text);
  }, []);

  return {
    settings, key, connection, view, setView, items, setupNote, busy, pending, announce, composer, setComposer, fill, queue,
    skill, setSkill, preview, setPreview, totals, lastUsage, resumed, historyFailed, docs,
    send, stop, settle, undoReply, showChanges, reset,
    conversations, openConversation, deleteConversation, openHistory, sessionId: () => session.current.id,
    saveSetup, recordProbe, forgetKey,
  };
}

export type AssistantApi = ReturnType<typeof useAssistant>;

/** A failure in the maker's words. */
export function failText(f: Failure, lang: Lang, s: ProviderSettings): string {
  const m = PANEL[lang];
  const provider = providerName(s, lang);
  if (f.kind === "not-json") return ASSISTANT_PANEL[lang].notJson;
  if (f.kind === "unreachable") return m.unreachable(provider);
  if (f.kind === "key") return m.keyRejected(provider) + m.said(f.detail ?? "");
  if (f.kind === "rate") return m.rate(provider) + m.said(f.detail ?? "");
  if (f.kind === "stream") return m.streamError(f.detail);
  return m.other(f.status, f.detail ?? "");
}

/** The provider's name as the panel says it: a custom server by its host. */
export function providerName(s: Pick<ProviderSettings, "preset" | "baseUrl">, lang: Lang): string {
  const m = PANEL[lang];
  if (s.preset !== "custom") return m.preset[s.preset] ?? PRESETS[s.preset].label;
  try {
    return new URL(s.baseUrl.trim()).host || m.customName;
  } catch {
    return m.customName;
  }
}

export { defaultSettings };
