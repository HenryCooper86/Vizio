import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { Design } from "../design/types";
import { useWarningsHidden } from "../challenges/hiding";
import { ASSISTANT, PANEL } from "../i18n/assistant";
import { ASSISTANT_EDIT, type AssistantEditMessages } from "../i18n/assistantEdit";
import { CHANGES_SHOWN, type Proposal } from "./changes";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import type { Lang } from "../i18n/lang";
import Answer from "./Answer";
import { PRESETS, checkBaseUrl, type PresetId } from "./providers";
import { hostOf, presetSettings, setupReady, useAssistant, type Failure, type Msg } from "./useAssistant";

const MODELS: Partial<Record<PresetId, string[]>> = {
  claude: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5", "claude-fable-5-1"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  "qwen-cn": ["qwen-plus", "qwen-max", "qwen-turbo"],
  "qwen-intl": ["qwen-plus", "qwen-max", "qwen-turbo"],
  openai: ["gpt-4o", "gpt-4o-mini"],
};

/** The panel's top: just below the top bar's real bottom (it can grow), with the same 8 px gutter as its other edges. */
function useBarBottom(open: boolean): number | null {
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const bar = document.querySelector(".topbar");
    if (!bar) return;
    const measure = () => setTop(Math.round(bar.getBoundingClientRect().bottom) + 8);
    measure();
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(bar);
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [open]);
  return top;
}

/**
 * Mounted on first open and kept for the session: closing only hides it, so the
 * chat and an un-remembered key survive until another design opens or the page reloads.
 */
export default function AssistantPanel({
  design,
  lang,
  open = true,
  onClose,
  readOnly = false,
  onApply,
  ask,
}: {
  design: Design;
  lang: Lang;
  open?: boolean;
  onClose: () => void;
  /** The open design is a shared copy: the assistant can read it and answer, never change it. */
  readOnly?: boolean;
  /** Puts an applied proposal into the open design, as one undo step. */
  onApply?: (next: Design) => void;
  /** A question raised elsewhere in the app (a warning's "Ask the assistant"); `n` changes with each one. */
  ask?: { text: string; n: number } | null;
}) {
  const m = PANEL[lang];
  const e = ASSISTANT_EDIT[lang];
  const a = useAssistant(design, lang, { readOnly, onApply });
  const paused = useWarningsHidden();
  const [draft, setDraft] = useState("");
  const composer = useRef<HTMLTextAreaElement>(null);
  const keyField = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);

  const label = (id: PresetId) => m.preset[id] ?? PRESETS[id].label;
  const provider = (() => {
    if (a.settings.preset !== "custom") return label(a.settings.preset);
    try {
      return new URL(a.settings.baseUrl.trim()).host || m.customName;
    } catch {
      return m.customName;
    }
  })();

  const top = useBarBottom(open);
  useEffect(() => {
    if (open) (a.view === "chat" ? composer.current : keyField.current)?.focus();
  }, [a.view, open]);
  const { stop } = a;
  useEffect(() => {
    if (!open) stop("closed");
  }, [open, stop]);
  useEffect(() => {
    log.current?.scrollTo?.({ top: log.current.scrollHeight });
  }, [a.messages]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    onClose();
    // The diagram listens on the window: don't let it also cancel a waiting wire.
    e.preventDefault();
    e.stopPropagation();
  };
  const submit = (text: string) => {
    if (!text.trim() || a.streaming || paused) return;
    setDraft("");
    void a.send(text);
  };
  // A question from a warning: sent at once when the chat is ready, else left in the box for after setup.
  const asked = useRef(0);
  const { view, streaming, send } = a;
  useEffect(() => {
    if (!ask || ask.n === asked.current) return;
    asked.current = ask.n;
    if (view === "chat" && !streaming) void send(ask.text);
    else setDraft(ask.text);
  }, [ask, view, streaming, send]);
  const noteText = (n: NonNullable<Msg["note"]>) => (n === "toolless" ? e.toolless : n === "refusal" ? e.refusal : e.rounds(n.rounds));
  const failText = (f: Failure) =>
    f.kind === "unreachable" ? m.unreachable(provider)
    : f.kind === "key" ? m.keyRejected(provider)
    : f.kind === "rate" ? m.rate(provider)
    : f.kind === "stream" ? m.streamError(f.detail)
    : m.other(f.status, f.detail ?? "");

  const urlBad = a.settings.kind === "openai" && a.settings.baseUrl.trim() !== "" && checkBaseUrl(a.settings.baseUrl) !== "ok";
  const privacy = <p className="assistant-note">{m.privacy(provider)}</p>;

  return (
    <section
      className="assistant-panel"
      role="region"
      aria-label={m.title}
      hidden={!open}
      style={top === null ? undefined : ({ "--assistant-top": `${top}px` } as CSSProperties)}
      onKeyDown={onKeyDown}
    >
      <header className="assistant-head">
        <h2>{m.title}</h2>
        <div className="assistant-actions">
          {a.view === "chat" && (
            <>
              <button type="button" className="icon-btn" onClick={() => { a.reset(); setDraft(""); composer.current?.focus(); }}>{m.newChat}</button>
              <button type="button" className="icon-btn" aria-label={m.settings} title={m.settings} onClick={() => { a.stop(); a.setView("setup"); }}>⚙</button>
            </>
          )}
          <button type="button" className="icon-btn" aria-label={m.close} title={m.close} onClick={onClose}>×</button>
        </div>
      </header>

      {a.view === "setup" ? (
        <form className="assistant-setup" onSubmit={(e) => { e.preventDefault(); a.start(); }}>
          <label>{m.provider}
            <select value={a.settings.preset} onChange={(e) => {
                const next = presetSettings(e.target.value as PresetId);
                if (hostOf(next) !== hostOf(a.settings)) a.setKey("");
                a.setSettings(next);
              }}>
              {(Object.keys(PRESETS) as PresetId[]).map((id) => <option key={id} value={id}>{label(id)}</option>)}
            </select>
          </label>
          {a.settings.kind === "openai" && (
            <label>{m.baseUrl}
              <input type="text" value={a.settings.baseUrl} spellCheck={false} onChange={(e) => {
                  const next = { ...a.settings, baseUrl: e.target.value };
                  // A key typed for one host never follows the address to another.
                  if (hostOf(next) !== hostOf(a.settings)) a.setKey("");
                  a.setSettings(next);
                }} />
              {urlBad && <span className="field-error">{m.baseUrlBad}</span>}
            </label>
          )}
          {a.settings.preset === "ollama" && <p className="assistant-note">{m.ollamaNote}</p>}
          <label>{m.model}
            <input type="text" list="assistant-models" value={a.settings.model} spellCheck={false} onChange={(e) => a.setSettings({ ...a.settings, model: e.target.value })} />
            <datalist id="assistant-models">{(MODELS[a.settings.preset] ?? []).map((x) => <option key={x} value={x} />)}</datalist>
          </label>
          <label>{m.key}
            <input ref={keyField} type="password" autoComplete="off" spellCheck={false} value={a.key} onChange={(e) => a.setKey(e.target.value)} />
          </label>
          <label className="assistant-check">
            <input type="checkbox" checked={a.remember} onChange={(e) => a.setRemember(e.target.checked)} />
            <span>{m.remember}</span>
          </label>
          <p className="assistant-hint">{m.rememberHint}</p>
          {privacy}
          <div className="assistant-actions">
            <button type="submit" className="icon-btn primary" disabled={!setupReady(a.settings, a.key)}>{m.start}</button>
            <button type="button" className="icon-btn danger" onClick={a.forgetKey}>{m.forgetKey}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="assistant-log" ref={log}>
            {a.messages.length === 0 && (
              <>
                {privacy}
                <div className="assistant-starters">
                  {m.starters.map((s) => <button key={s} type="button" className="icon-btn" disabled={paused} onClick={() => submit(s)}>{s}</button>)}
                  {a.canEdit && !readOnly && e.actions.map((x) => (
                    <button
                      key={x.label}
                      type="button"
                      className="icon-btn assistant-action"
                      data-assistant-action=""
                      onClick={() => {
                        if (x.send) return submit(x.prompt);
                        setDraft(x.prompt);
                        composer.current?.focus();
                      }}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
              </>
            )}
            {a.messages.map((msg, i) => {
              const last = i === a.messages.length - 1;
              return (
                <div key={i} className={`assistant-msg ${msg.role}`}>
                  <span className="assistant-who">{msg.role === "user" ? m.you : m.assistant}</span>
                  {!!msg.steps?.length && (
                    <details className="assistant-steps" data-assistant-steps="" open={a.streaming && last}>
                      <summary>{e.steps} ({msg.steps.length})</summary>
                      <ol>{msg.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
                    </details>
                  )}
                  {msg.role === "user" ? (
                    <p className="assistant-user">{msg.content}</p>
                  ) : msg.content ? (
                    <Answer text={msg.content} />
                  ) : a.streaming && last ? (
                    <p className="assistant-thinking">{m.thinking}</p>
                  ) : null}
                  {msg.note && <p className="assistant-note" data-assistant-note="">{noteText(msg.note)}</p>}
                  {msg.proposal && (
                    <ProposalCard
                      proposal={msg.proposal}
                      text={e.proposal}
                      lang={lang}
                      stale={msg.proposal.base !== design || readOnly}
                      onApply={() => a.settle(i, "apply")}
                      onDiscard={() => a.settle(i, "discard")}
                    />
                  )}
                  {msg.cutOff && <p className="assistant-note">{ASSISTANT[lang].cutShort}</p>}
                  {msg.stopped && <p className="assistant-note">{ASSISTANT[lang].stoppedOnClose}</p>}
                </div>
              );
            })}
            {a.failure && <p className="dialog-error" role="alert">{failText(a.failure)}</p>}
          </div>
          {/* While a challenge hides the warnings the assistant waits: it reads the checks, and would name the fault. */}
          {paused && <p className="assistant-note" data-assistant-paused="">{CHALLENGE_LEAD[lang].assistantOff}</p>}
          {!readOnly && !paused && (
            <label className="assistant-check assistant-edit-toggle" title={e.canEditHint}>
              <input type="checkbox" checked={a.canEdit} disabled={a.streaming} onChange={(ev) => a.setCanEdit(ev.target.checked)} />
              <span>{e.canEdit}</span>
            </label>
          )}
          {!paused && <form className="assistant-composer" onSubmit={(e) => { e.preventDefault(); submit(draft); }}>
            <textarea
              ref={composer}
              rows={2}
              aria-label={m.composer}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit(draft);
                }
              }}
            />
            {a.streaming ? (
              <button type="button" className="icon-btn" onClick={() => a.stop()}>{m.stop}</button>
            ) : (
              <button type="submit" className="icon-btn primary" disabled={!draft.trim()}>{m.send}</button>
            )}
          </form>}
        </>
      )}
      <div className="sr-only" aria-live="polite">{a.announce}</div>
    </section>
  );
}

/**
 * What the assistant proposes: the changes in words, the checks before and
 * after, the diagram with the changes on request, and the two buttons. The
 * design is untouched until Apply, and Apply is refused once the design has
 * moved on from the one the proposal was made from.
 */
function ProposalCard({
  proposal: p,
  text: t,
  lang,
  stale,
  onApply,
  onDiscard,
}: {
  proposal: Proposal;
  text: AssistantEditMessages["proposal"];
  lang: Lang;
  stale: boolean;
  onApply(): void;
  onDiscard(): void;
}) {
  const [picture, setPicture] = useState<string | null>(null);
  const shown = p.changes.slice(0, CHANGES_SHOWN);
  const worse = p.after.problems > p.before.problems;
  const pending = p.status === "pending";
  const showPicture = () => {
    // The export's drawing of the draft, shown as an image: an image runs no script, whatever a part is named.
    void import("../export/diagramSvg").then(({ diagramSvg }) => setPicture(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(diagramSvg(p.draft, lang))}`));
  };
  return (
    <section className={`assistant-proposal is-${p.status}`} data-proposal={p.status} aria-label={t.title}>
      <h3>{t.title}</h3>
      <ul>
        {shown.map((c, i) => <li key={i}>{c}</li>)}
        {p.changes.length > shown.length && <li className="assistant-more">{t.more(p.changes.length - shown.length)}</li>}
      </ul>
      <p className={`assistant-checks${worse ? " is-worse" : ""}`} data-proposal-checks="">
        {t.checks(p.before.problems, p.before.todos, p.after.problems, p.after.todos)}
      </p>
      {picture ? (
        <img className="assistant-preview" src={picture} alt={t.previewAlt} />
      ) : (
        <button type="button" className="icon-btn assistant-preview-btn" data-proposal-preview="" onClick={showPicture}>{t.preview}</button>
      )}
      {pending && !stale && (
        <>
          <div className="assistant-actions">
            <button type="button" className="icon-btn primary" data-proposal-apply="" onClick={onApply}>{t.apply}</button>
            <button type="button" className="icon-btn" data-proposal-discard="" onClick={onDiscard}>{t.discard}</button>
          </div>
          <p className="assistant-hint">{t.pendingHint}</p>
        </>
      )}
      {pending && stale && <p className="assistant-note" role="status">{t.stale}</p>}
      {p.status === "applied" && <p className="assistant-note is-ok">{t.applied}</p>}
      {p.status === "discarded" && <p className="assistant-note">{t.discarded}</p>}
      {p.status === "stale" && <p className="assistant-note">{t.stale}</p>}
    </section>
  );
}
