import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { Design } from "../design/types";
import { ASSISTANT, PANEL } from "../i18n/assistant";
import type { Lang } from "../i18n/lang";
import Answer from "./Answer";
import { PRESETS, checkBaseUrl, type PresetId } from "./providers";
import { hostOf, presetSettings, setupReady, useAssistant, type Failure } from "./useAssistant";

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
}: {
  design: Design;
  lang: Lang;
  open?: boolean;
  onClose: () => void;
}) {
  const m = PANEL[lang];
  const a = useAssistant(design, lang);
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
    if (!text.trim() || a.streaming) return;
    setDraft("");
    void a.send(text);
  };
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
                  {m.starters.map((s) => <button key={s} type="button" className="icon-btn" onClick={() => submit(s)}>{s}</button>)}
                </div>
              </>
            )}
            {a.messages.map((msg, i) => {
              const last = i === a.messages.length - 1;
              return (
                <div key={i} className={`assistant-msg ${msg.role}`}>
                  <span className="assistant-who">{msg.role === "user" ? m.you : m.assistant}</span>
                  {msg.role === "user" ? (
                    <p className="assistant-user">{msg.content}</p>
                  ) : msg.content ? (
                    <Answer text={msg.content} />
                  ) : a.streaming && last ? (
                    <p className="assistant-thinking">{m.thinking}</p>
                  ) : null}
                  {msg.cutOff && <p className="assistant-note">{ASSISTANT[lang].cutShort}</p>}
                  {msg.stopped && <p className="assistant-note">{ASSISTANT[lang].stoppedOnClose}</p>}
                </div>
              );
            })}
            {a.failure && <p className="dialog-error" role="alert">{failText(a.failure)}</p>}
          </div>
          <form className="assistant-composer" onSubmit={(e) => { e.preventDefault(); submit(draft); }}>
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
          </form>
        </>
      )}
      <div className="sr-only" aria-live="polite">{a.announce}</div>
    </section>
  );
}
