import { Bot, Check, CircleQuestionMark, CloudAlert, FolderOpen, Languages, LayoutGrid, Lock, Maximize, PanelLeft, Redo2, RefreshCw, Share2, SquareTerminal, Waves, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLang, useUi } from "../i18n/LangProvider";
import { errorText } from "../i18n/errors";
import type { ErrorCode } from "../design/errors";
import { NAME_MAX } from "../design/types";
import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import type { Shop } from "../parts/shops";
import { ExportMenu, type ExportNotice } from "./ExportMenu";
import type { ZoomSource } from "./Diagram";
import { MoreMenu } from "./MoreMenu";
import { readOnlyReason } from "./readOnlyReason";
import { ThemeMenu } from "./ThemeMenu";
import { NARROW, PHONE, useMedia } from "./useMedia";
import type { Conflict, SaveState } from "./useDesign";

type Props = {
  /** Show which way power and one-way signals run. */
  showFlow?: boolean;
  onShowFlow?(on: boolean): void;
  design: Design;
  currency: Currency;
  shop?: Shop;
  onNotice(n: ExportNotice): void;
  name: string;
  onRename(name: string): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  saveState: SaveState;
  saveMessage: string | null;
  /** Localizes saveMessage. */
  saveCode?: ErrorCode | null;
  /** Another tab changed or deleted this design: offer the ways out. */
  conflict?: Conflict | null;
  onLoadTheirs?(): void;
  onKeepCopy?(): void;
  onOpenLibrary(): void;
  readOnly?: boolean;
  onOpenDesigns(): void;
  onOpenExamples(): void;
  /** The Export menu is opening. */
  onOpenExport?(): void;
  onShare(): void;
  onTutorial(): void;
  /** Opens the assistant panel. */
  onAssistant?(): void;
  assistantOpen?: boolean;
  /** Opens the console panel. */
  onConsole?(): void;
  consoleOpen?: boolean;
  designsRef?: React.Ref<HTMLButtonElement>;
  partsRef?: React.Ref<HTMLButtonElement>;
  /** The diagram's zoom level (1 = 100%), what changed it, and the controls that change it. */
  zoom: number;
  zoomSource?: ZoomSource;
  onZoomIn(): void;
  onZoomOut(): void;
  onZoomReset(): void;
  onFit(): void;
};

/** How long the wheel must rest before its zoom level is announced. */
export const ZOOM_NEWS_DELAY_MS = 500;


export function TopBar(p: Props) {
  const { lang, setLang } = useLang();
  const t = useUi().topBar;
  const reason = readOnlyReason(lang);
  const narrow = useMedia(NARROW);
  const phone = useMedia(PHONE);
  // On a phone Redo moves into More to leave room for the design name.
  const redoInMore = narrow && phone;
  const [draft, setDraft] = useState(p.name);
  // A new name from outside (another design opened) replaces the draft in the
  // same render, so the field never shows the old name next to the new design.
  const [shownName, setShownName] = useState(p.name);
  if (p.name !== shownName) {
    setShownName(p.name);
    setDraft(p.name);
  }
  const percent = Math.round(p.zoom * 100);
  // Say a new zoom level politely. The fit a design opens with is just where
  // the view starts, and wheel steps are said once they settle.
  const [zoomNews, setZoomNews] = useState("");
  const source = p.zoomSource ?? "control";
  const said = useRef(percent);
  useEffect(() => {
    if (source === "load") {
      said.current = percent;
      return;
    }
    if (percent === said.current) return;
    const say = () => {
      said.current = percent;
      setZoomNews(t.zoomNews(percent));
    };
    if (source !== "wheel") return say();
    const timer = setTimeout(say, ZOOM_NEWS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [percent, source, t]);
  const commitName = () => {
    if (draft.trim() && draft !== p.name) p.onRename(draft);
    else setDraft(p.name);
  };

  return (
    <header className="topbar">
      <button type="button" className="icon-btn parts-toggle" data-tour="parts" ref={p.partsRef} onClick={p.onOpenLibrary}>
        <PanelLeft aria-hidden size={16} />
        <span>{t.parts}</span>
      </button>
      <h1 className="brand">Vizio</h1>
      <input
        className="design-name"
        aria-label={t.designName}
        value={draft}
        maxLength={NAME_MAX}
        readOnly={p.readOnly}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setDraft(p.name);
        }}
      />
      <div className="topbar-group" role="group" aria-label={t.history}>
        <button type="button" className="icon-btn" aria-label={t.undo} title={t.undoTitle} disabled={!p.canUndo} onClick={p.onUndo}>
          <Undo2 aria-hidden size={16} />
        </button>
        {!redoInMore && (
          <button type="button" className="icon-btn" aria-label={t.redo} title={t.redoTitle} disabled={!p.canRedo} onClick={p.onRedo}>
            <Redo2 aria-hidden size={16} />
          </button>
        )}
      </div>
      <div className="topbar-group" role="group" aria-label={t.zoom}>
        {!narrow && (
          <>
            <button type="button" className="icon-btn" aria-label={t.zoomOut} title={t.zoomOut} onClick={p.onZoomOut}>
              <ZoomOut aria-hidden size={16} />
            </button>
            <button type="button" className="icon-btn zoom-level" aria-label={t.zoomLevel(percent)} title={t.resetZoomTitle} onClick={p.onZoomReset}>
              {percent}%
            </button>
            <button type="button" className="icon-btn" aria-label={t.zoomIn} title={t.zoomIn} onClick={p.onZoomIn}>
              <ZoomIn aria-hidden size={16} />
            </button>
          </>
        )}
        {!narrow && (
          <button type="button" className="icon-btn flow-btn" aria-label={t.showFlow} title={t.showFlowTitle} aria-pressed={!!p.showFlow} onClick={() => p.onShowFlow?.(!p.showFlow)}>
            <Waves aria-hidden size={16} />
            <span>{t.showFlow}</span>
          </button>
        )}
        <button type="button" className="icon-btn" aria-label={t.fit} title={t.fitTitle} onClick={p.onFit}>
          <Maximize aria-hidden size={16} />
        </button>
      </div>
      <span className="sr-only" aria-live="polite" data-zoom-announce="">
        {zoomNews}
      </span>
      <SaveStatus compact={narrow} readOnly={p.readOnly} saveState={p.saveState} saveMessage={p.saveMessage} saveCode={p.saveCode} />
      <div className="topbar-group topbar-actions">
        {narrow ? (
          <>
            <ExportMenu design={p.design} currency={p.currency} shop={p.shop} onNotice={p.onNotice} onOpen={p.onOpenExport} iconOnly />
            <MoreMenu
              readOnly={!!p.readOnly}
              onOpenDesigns={p.onOpenDesigns}
              onOpenExamples={p.onOpenExamples}
              onShare={p.onShare}
              onTutorial={p.onTutorial}
              onAssistant={p.onAssistant}
              onConsole={p.onConsole}
              onOpen={p.onOpenExport}
              flow={{ on: !!p.showFlow, set: (on) => p.onShowFlow?.(on) }}
              redo={redoInMore ? { disabled: !p.canRedo, run: p.onRedo } : undefined}
              buttonRef={p.designsRef}
            />
          </>
        ) : (
          <>
            <button type="button" className="icon-btn label-step" ref={p.designsRef} aria-label={t.designs} title={t.designsTitle} onClick={p.onOpenDesigns}>
              <FolderOpen aria-hidden size={16} />
              <span>{t.designs}</span>
            </button>
            <button type="button" className="icon-btn examples-btn" data-examples-btn="" aria-label={t.examples} title={t.examplesTitle} onClick={p.onOpenExamples}>
              <LayoutGrid aria-hidden size={16} />
              <span>{t.examples}</span>
            </button>
            <button type="button" className="icon-btn label-step" aria-label={t.share} title={t.shareTitle} onClick={p.onShare}>
              <Share2 aria-hidden size={16} />
              <span>{t.share}</span>
            </button>
            <span className="topbar-sep" aria-hidden="true" />
            {p.onConsole && (
              <button
                type="button"
                className="icon-btn console-btn"
                data-console-btn=""
                aria-label={t.console}
                aria-pressed={!!p.consoleOpen}
                title={t.consoleTitle}
                onClick={p.onConsole}
              >
                <SquareTerminal aria-hidden size={16} />
                <span>{t.console}</span>
              </button>
            )}
            {p.onAssistant && (
              <button
                type="button"
                className="icon-btn assistant-btn"
                data-assistant-btn=""
                aria-label={t.assistant}
                aria-pressed={!!p.assistantOpen}
                title={t.assistantTitle}
                onClick={p.onAssistant}
              >
                <Bot aria-hidden size={16} />
                <span>{t.assistant}</span>
              </button>
            )}
            <span className="topbar-sep" aria-hidden="true" />
            <button
              type="button"
              className="icon-btn"
              aria-label={t.tutorial}
              data-help-btn=""
              title={p.readOnly ? reason : t.chooseTutorial}
              disabled={p.readOnly}
              onClick={p.onTutorial}
            >
              <CircleQuestionMark aria-hidden size={16} />
            </button>
            <ThemeMenu />
            {/* One press switches language. The button is named in the language it
                switches to, so someone who can't read this one can still find it. */}
            <button
              type="button"
              className="icon-btn lang-btn"
              data-lang-btn=""
              lang={lang === "en" ? "zh-CN" : "en"}
              title={t.language}
              onClick={() => setLang(lang === "en" ? "zh" : "en")}
            >
              <Languages aria-hidden size={16} />
              <span>{lang === "en" ? "中文" : "EN"}</span>
            </button>
            <ExportMenu design={p.design} currency={p.currency} shop={p.shop} onNotice={p.onNotice} onOpen={p.onOpenExport} />
          </>
        )}
      </div>
      {!p.readOnly && p.conflict && (
        <ConflictActions conflict={p.conflict} onLoadTheirs={p.onLoadTheirs} onKeepCopy={p.onKeepCopy} />
      )}
    </header>
  );
}

/** "✓ Saved" when all is well (read in full by screen readers); anything else in full. */
function SaveStatus(p: { compact?: boolean; readOnly?: boolean; saveState: SaveState; saveMessage: string | null; saveCode?: ErrorCode | null }) {
  const { lang } = useLang();
  const t = useUi().topBar;
  const saveText: Record<SaveState, string> = { saved: t.savedFull, saving: t.saving, error: t.saveError };
  const reason = readOnlyReason(lang);
  const note = p.saveMessage ? errorText(lang, p.saveCode ?? undefined, undefined, p.saveMessage) : "";
  const state = p.readOnly ? "readonly" : p.saveState;
  if (p.compact) {
    // One small icon; the full words stay in the tooltip and for screen readers.
    const full = p.readOnly
      ? reason
      : `${saveText[p.saveState]}${p.saveState === "error" && note ? ` ${note}` : ""}`;
    const Icon = p.readOnly ? Lock : p.saveState === "saved" ? Check : p.saveState === "saving" ? RefreshCw : CloudAlert;
    return (
      <p role="status" className={`save-state save-${state} save-compact`} title={full}>
        <Icon aria-hidden size={16} />
        <span className="sr-only">{full}</span>
      </p>
    );
  }
  return (
    // A shared link's note may be cut short with an ellipsis from 760 px (CSS only):
    // its text stays whole, and the title carries it to the tooltip and the accessible name.
    <p role="status" className={`save-state save-${state}`} title={state === "saved" ? saveText.saved : p.readOnly ? reason : undefined}>
      {state === "saved" ? (
        <>
          <Check aria-hidden size={14} />
          {t.saved}<span className="sr-only">{t.savedSr}</span>
        </>
      ) : p.readOnly ? (
        reason
      ) : (
        saveText[p.saveState]
      )}
      {!p.readOnly && p.saveState === "error" && note ? ` ${note}` : ""}
    </p>
  );
}

function ConflictActions(p: { conflict: Conflict; onLoadTheirs?(): void; onKeepCopy?(): void }) {
  const t = useUi().conflict;
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const loadRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  const canLoad = p.conflict === "changed" && !!p.onLoadTheirs;
  // Keep focus on the choice: Cancel while asking, back on the button after.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (asked.current) loadRef.current?.focus();
    asked.current = confirming;
  }, [confirming]);
  if (confirming && canLoad) {
    const cancel = () => setConfirming(false);
    return (
      <div className="conflict-actions" role="group" aria-label={t.loadGroup}>
        <span>{t.discardPrompt}</span>
        <button type="button" className="icon-btn" onClick={() => p.onLoadTheirs?.()}>
          {t.discardAndLoad}
        </button>
        <button type="button" className="icon-btn" ref={cancelRef} onClick={cancel}>
          {t.cancel}
        </button>
      </div>
    );
  }
  return (
    <div className="conflict-actions">
      {canLoad && (
        <button type="button" className="icon-btn" ref={loadRef} onClick={() => setConfirming(true)}>
          {t.load}
        </button>
      )}
      {p.onKeepCopy && (
        <button type="button" className="icon-btn" onClick={() => p.onKeepCopy?.()}>
          {t.keepCopy}
        </button>
      )}
    </div>
  );
}
