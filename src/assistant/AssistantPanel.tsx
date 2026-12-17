// The assistant's floating card (ruling R213, after Schematica's panel): the
// header (badge, title, history, new thread, settings, fold, close) that is
// also its handle, the provider status line, then the body (the intro and the
// action cards on an empty thread, the thread, or the settings sheet or the
// saved conversations over it) and the foot (options and sources, the
// composer, the usage line). Below 760 px it is a full-screen overlay.
//
// Mounted on first open and kept for the session: closing only hides it (and
// stops a request), so the thread and an unremembered key live on.

import {
  ArrowUp, BookOpen, Cable, ChevronDown, ChevronUp, ClipboardCheck, CodeXml, FileText, History, LayoutDashboard,
  MessageSquarePlus, SlidersHorizontal, Sparkles, Square, Wrench, X, Zap, type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { runChecks, type Warning } from "../checks";
import { useWarningsHidden } from "../challenges/hiding";
import type { Design } from "../design/types";
import { PANEL } from "../i18n/assistant";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import type { Lang } from "../i18n/lang";
import { getPart } from "../parts/catalog";
import type { CustomPartSpec } from "../parts/custom";
import { NARROW, useMedia } from "../ui/useMedia";
import { DocumentsPicker } from "./documents/DocumentsPicker";
import { HistoryList } from "./HistoryList";
import { PreviewDialog } from "./PreviewDialog";
import { SettingsSheet } from "./SettingsSheet";
import { SKILL_IDS, type SkillId } from "./skills";
import { Thread } from "./Thread";
import { useAssistant, providerName } from "./useAssistant";
import { useFloating } from "./useFloating";
import { estimateCost } from "./usage";

/** The eight cards, in Schematica's two columns. */
const CARDS: { id: SkillId; icon: LucideIcon }[] = [
  { id: "build", icon: LayoutDashboard },
  { id: "fix", icon: Wrench },
  { id: "review", icon: ClipboardCheck },
  { id: "wire", icon: Cable },
  { id: "power", icon: Zap },
  { id: "part", icon: FileText },
  { id: "code", icon: CodeXml },
  { id: "explain", icon: BookOpen },
];

/** A message raised elsewhere in the app: a warning's "Ask the assistant" or "Fix"; `n` changes with each one. */
export type AssistantRequest = { text: string; targets?: Warning[]; n: number };

type Props = {
  design: Design;
  lang: Lang;
  open?: boolean;
  onClose: () => void;
  /** The open design is a shared copy: the assistant reads it and answers, never changes it. */
  readOnly?: boolean;
  /** The selected part's id. */
  selected?: string | null;
  /** The design's warnings, as the app has them (the Fix card's targets). */
  warnings?: Warning[];
  request?: AssistantRequest | null;
  onApply?: (next: Design) => void;
  onUndo?: () => void;
  onHighlight?: (h: { parts: string[]; wires: string[] } | null, on?: Design) => void;
  onSaveOwnParts?: (specs: CustomPartSpec[]) => string[] | void;
  /** A request is running: the app keeps the design still meanwhile. */
  onBusy?: (busy: boolean) => void;
};

export default function AssistantPanel({ design, lang, open = true, onClose, readOnly = false, selected = null, warnings: given, request, onApply, onUndo, onHighlight, onSaveOwnParts, onBusy }: Props) {
  const m = PANEL[lang];
  const t = ASSISTANT_PANEL[lang];
  const a = useAssistant(design, lang, { readOnly, selected, onApply, onUndo, onHighlight, onSaveOwnParts, onBusy });
  const paused = useWarningsHidden();
  const narrow = useMedia(NARROW);
  const root = useRef<HTMLElement>(null);
  const floating = useFloating(root, { open, enabled: !narrow });
  const composer = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  // Focus was inside the card when a request began: the composer is disabled while it runs, so focus falls to the page, and comes back when it ends.
  const focusInside = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  const [optionsOpen, setOptionsOpen] = useState(true);
  const empty = a.items.length === 0;
  const focused = !empty || a.composer.trim() !== "" || a.busy;

  // The options fold away once a conversation starts, as Schematica's do; the maker can open them again.
  const wasEmpty = useRef(empty);
  useEffect(() => {
    if (wasEmpty.current && !empty) setOptionsOpen(false);
    wasEmpty.current = empty;
  }, [empty]);

  const provider = providerName(a.settings, lang);
  const meta = `${provider} · ${a.settings.model || t.noModel}`;

  useEffect(() => {
    if (open && a.view === "chat" && !floating.folded) composer.current?.focus();
  }, [a.view, open, floating.folded]);
  // A request ended: put focus back in the composer, but only if it was in the card and nothing else has taken it since.
  const wasBusy = useRef(false);
  useEffect(() => {
    const ended = wasBusy.current && !a.busy;
    wasBusy.current = a.busy;
    if (!ended || !open || !focusInside.current || a.view !== "chat" || floating.folded) return;
    const at = document.activeElement;
    // A control that went disabled under focus (the Send button) keeps it in some engines and not in others.
    if (!at || at === document.body || at === composer.current || (at as HTMLButtonElement).disabled) composer.current?.focus();
  }, [a.busy, a.view, open, floating.folded]);
  const { stop } = a;
  useEffect(() => {
    if (!open) stop("closed");
  }, [open, stop]);
  useLayoutEffect(() => {
    const el = body.current;
    if (el && a.view === "chat") el.scrollTop = el.scrollHeight;
  }, [a.items, a.view]);
  // The composer grows with its text up to a few lines, then scrolls.
  useLayoutEffect(() => {
    const el = composer.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight || 0, focused ? 220 : 132)}px`;
  }, [a.composer, focused]);

  // A message from elsewhere in the app: sent at once when ready, else left in the box.
  const handled = useRef(0);
  const { send, queue, busy, pending } = a;
  useEffect(() => {
    if (!request || request.n === handled.current) return;
    handled.current = request.n;
    if (paused) return;
    if (busy || pending) {
      if (request.targets?.length) queue(request.text, request.targets);
      else a.setComposer(request.text);
      return;
    }
    void send(request.text, { targets: request.targets, skill: request.targets?.length ? "fix" : undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, paused, busy, pending, send, queue]);

  const warnings = useMemo(() => given ?? (open ? runChecks(design, lang) : []), [given, design, lang, open]);
  // A card's word when it has nothing to do (Fix with no warnings); gone with the next change of the box.
  const [cardNote, setCardNote] = useState("");
  useEffect(() => setCardNote(""), [a.composer, a.items.length]);

  const submit = (text: string) => {
    if (!text.trim() || a.busy || a.pending || paused) return;
    void a.send(text);
  };
  const card = (id: SkillId) => {
    const p = t.prompts;
    switch (id) {
      case "build":
        a.fill(p.build, "build");
        return composer.current?.focus();
      case "part":
        a.fill(p.part, "part");
        setOptionsOpen(true);
        return composer.current?.focus();
      case "wire": {
        const part = selected ? design.parts.find((x) => x.id === selected) : undefined;
        if (part && getPart(part.type)?.category !== "Boards") return void a.send(p.wire(part.name), { skill: "wire" });
        a.fill(p.wireAsk, "wire");
        return composer.current?.focus();
      }
      case "fix":
        if (!warnings.length) return setCardNote(t.noWarnings);
        return void a.send(p.fix, { targets: warnings, skill: "fix" });
      default:
        return void a.send(p[id], { skill: id });
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    // Escape inside a dialog (the document preview, the changes preview) belongs to that dialog.
    if ((e.target as HTMLElement | null)?.closest?.("dialog")) return;
    onClose();
    // The diagram listens on the window: don't let it also cancel a waiting wire.
    e.preventDefault();
    e.stopPropagation();
  };

  const usageLine = (() => {
    const last = a.lastUsage;
    if (!last) return "";
    const priced = a.settings.kind === "anthropic";
    const totals = a.totals;
    const thread = t.usage(totals.input, totals.output, totals.cacheRead, last.usage && priced ? last.threadCost : priced ? estimateCost(a.settings.model, totals) : null);
    if (!last.usage) return t.usageThread(thread);
    return t.usageLast(t.usage(last.usage.input, last.usage.output, last.usage.cacheRead, last.lastCost), thread);
  })();

  const sources = a.docs.contextInfo.entries.length;
  const headButtons = !floating.folded;

  return (
    <>
      <section
        ref={root}
        className={`assistant-panel${floating.folded ? " is-folded" : ""}${focused ? " is-focused" : ""}${a.view !== "chat" ? " is-sheet" : ""}${floating.moved ? " is-moved" : ""}`}
        role="region"
        aria-label={m.title}
        hidden={!open}
        style={floating.style}
        onKeyDown={onKeyDown}
        onFocusCapture={() => {
          focusInside.current = true;
        }}
        onBlurCapture={(e) => {
          const to = e.relatedTarget as Node | null;
          // A control going disabled under focus is not the maker leaving.
          if (!to && (e.target as HTMLInputElement).disabled) return;
          focusInside.current = !!to && !!root.current?.contains(to);
        }}
        data-assistant-panel=""
        data-busy={a.busy ? "" : undefined}
      >
        <div
          className={`assistant-head${floating.dragging ? " is-dragging" : ""}`}
          tabIndex={narrow ? undefined : 0}
          role={narrow ? undefined : "group"}
          aria-label={narrow ? undefined : t.move}
          aria-roledescription={narrow ? undefined : t.moveRole}
          aria-describedby={narrow ? undefined : `${hintId}`}
          onPointerDown={floating.onPointerDown}
          onKeyDown={floating.onKeyDown}
          data-assistant-handle=""
        >
          {!narrow && (
            <span id={hintId} className="sr-only">
              {t.moveHint}
            </span>
          )}
          <span className="assistant-badge" aria-hidden>
            <Sparkles size={14} />
          </span>
          <h2>{m.title}</h2>
          {headButtons && (
            <span className="assistant-tools">
              <button
                type="button"
                className={`assistant-icon-btn${a.view === "history" ? " is-active" : ""}`}
                aria-label={t.history}
                title={t.history}
                aria-expanded={a.view === "history"}
                disabled={a.busy || !!a.pending}
                onClick={() => a.openHistory(a.view !== "history")}
              >
                <History aria-hidden size={15} />
              </button>
              <button
                type="button"
                className="assistant-icon-btn"
                aria-label={t.newThread}
                title={t.newThread}
                disabled={a.busy || !!a.pending}
                onClick={() => {
                  a.reset();
                  composer.current?.focus();
                }}
              >
                <MessageSquarePlus aria-hidden size={15} />
              </button>
              <button
                type="button"
                className={`assistant-icon-btn${a.view === "setup" ? " is-active" : ""}`}
                aria-label={m.settings}
                title={m.settings}
                aria-expanded={a.view === "setup"}
                onClick={() => a.setView(a.view === "setup" ? "chat" : "setup")}
              >
                <SlidersHorizontal aria-hidden size={15} />
              </button>
            </span>
          )}
          {!narrow && (
            <button
              type="button"
              className="assistant-icon-btn"
              aria-label={floating.folded ? t.unfold : t.fold}
              title={floating.folded ? t.unfold : t.fold}
              aria-expanded={!floating.folded}
              onClick={() => floating.setFolded(!floating.folded)}
            >
              {floating.folded ? <ChevronUp aria-hidden size={15} /> : <ChevronDown aria-hidden size={15} />}
            </button>
          )}
          <button type="button" className="assistant-icon-btn" aria-label={m.close} title={t.closeTitle} onClick={onClose}>
            <X aria-hidden size={15} />
          </button>
        </div>
        {!floating.folded && (
          <>
            <button
              type="button"
              className="assistant-meta"
              data-state={a.connection}
              data-assistant-status=""
              title={t.statusTitle(meta, t.states[a.connection])}
              onClick={() => a.setView("setup")}
            >
              <i className="assistant-dot" aria-hidden />
              <span>
                {provider} · <code>{a.settings.model || t.noModel}</code>
              </span>
              <em>{t.states[a.connection]}</em>
            </button>
            {a.historyFailed && a.view !== "history" && (
              <p className="assistant-note is-warn assistant-banner" role="status">
                {t.historyFailed}
              </p>
            )}
            <div className="assistant-body" ref={body}>
              {a.view === "setup" ? (
                <SettingsSheet
                  lang={lang}
                  settings={a.settings}
                  keyValue={a.key}
                  onSave={a.saveSetup}
                  onProbe={a.recordProbe}
                  onForget={a.forgetKey}
                  notice={a.setupNote}
                />
              ) : a.view === "history" ? (
                <HistoryList
                  lang={lang}
                  list={a.conversations()}
                  current={a.sessionId()}
                  failed={a.historyFailed}
                  onOpen={a.openConversation}
                  onDelete={a.deleteConversation}
                  onBack={() => a.openHistory(false)}
                />
              ) : (
                <>
                  {/* While a challenge hides the warnings the assistant waits: it reads the checks, and would name the fault. */}
                  {paused && (
                    <p className="assistant-note" data-assistant-paused="">
                      {CHALLENGE_LEAD[lang].assistantOff}
                    </p>
                  )}
                  {!focused && !paused && (
                    <div className="assistant-cards">
                      <p className="assistant-intro">{t.intro}</p>
                      {CARDS.map(({ id, icon: Icon }) =>
                        readOnly && (id === "build" || id === "fix" || id === "wire" || id === "part") ? null : (
                          <button key={id} type="button" data-assistant-action={id} aria-label={t.skillName[id]} title={t.skillDesc[id]} onClick={() => card(id)}>
                            <Icon aria-hidden size={13} />
                            <span>
                              <b>{t.skillName[id]}</b>
                              <small>{t.skillDesc[id]}</small>
                            </span>
                          </button>
                        ),
                      )}
                      {cardNote && (
                        <p className="assistant-card-note" role="status">
                          {cardNote}
                        </p>
                      )}
                    </div>
                  )}
                  {a.resumed && <p className="assistant-note assistant-banner">{t.reopened}</p>}
                  <div className="assistant-thread" role="log" aria-busy={a.busy}>
                    <Thread items={a.items} busy={a.busy} design={design} lang={lang} onUndo={a.undoReply} onShow={a.showChanges} />
                  </div>
                </>
              )}
            </div>
            {a.view === "chat" && !paused && (
              <div className="assistant-foot">
                <details className="assistant-options" open={optionsOpen} onToggle={(e) => setOptionsOpen((e.currentTarget as HTMLDetailsElement).open)}>
                  <summary>
                    {t.options}
                    {sources > 0 && t.sourceCount(sources)}
                  </summary>
                  <div className="assistant-options-body">
                    {!readOnly && (
                      <label className="assistant-row">
                        <input type="checkbox" checked={a.preview} onChange={(e) => a.setPreview(e.target.checked)} data-assistant-preview-switch="" />
                        <span>{t.previewSwitch}</span>
                      </label>
                    )}
                    <DocumentsPicker docs={a.docs} />
                    <label className="assistant-row assistant-skill">
                      <span>{t.skill}</span>
                      <select value={a.skill} disabled={a.busy} onChange={(e) => a.setSkill(e.target.value as SkillId | "auto")}>
                        <option value="auto">{t.automatic}</option>
                        {SKILL_IDS.map((id) => (
                          <option key={id} value={id}>
                            {t.skillName[id]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </details>
                <form
                  className={`assistant-composer${a.composer.trim() ? " has-text" : ""}`}
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit(a.composer);
                  }}
                >
                  <textarea
                    ref={composer}
                    rows={1}
                    aria-label={t.composer}
                    placeholder={t.placeholder}
                    value={a.composer}
                    disabled={a.busy}
                    onChange={(e) => a.setComposer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        submit(a.composer);
                      }
                    }}
                  />
                  <div className="assistant-composer-row">
                    <span className="assistant-hint">
                      <kbd>Enter</kbd> {t.hintSend} · <kbd>Shift</kbd>+<kbd>Enter</kbd> {t.hintBreak}
                    </span>
                    {a.busy ? (
                      <button type="button" className="assistant-stop" aria-label={m.stop} title={t.stopTitle} onClick={() => a.stop("user")}>
                        <Square aria-hidden size={11} />
                      </button>
                    ) : (
                      <button type="submit" className="assistant-send" aria-label={m.send} title={t.sendTitle} disabled={!a.composer.trim() || !!a.pending || !!a.docs.importing}>
                        <ArrowUp aria-hidden size={15} />
                      </button>
                    )}
                  </div>
                </form>
                {usageLine && (
                  <div className="assistant-usage" data-assistant-usage="" title={usageLine}>
                    {usageLine}
                  </div>
                )}
              </div>
            )}
          </>
        )}
        <div className="sr-only" aria-live="polite">
          {open ? a.announce : ""}
        </div>
      </section>
      {a.pending && <PreviewDialog proposal={a.pending.proposal} design={design} readOnly={readOnly} lang={lang} onSettle={a.settle} />}
    </>
  );
}
