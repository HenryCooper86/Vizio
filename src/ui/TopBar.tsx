import { Check, CircleQuestionMark, CloudAlert, FolderOpen, Lock, Maximize, PanelLeft, Redo2, RefreshCw, Share2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLang } from "../i18n/LangProvider";
import { errorText } from "../i18n/errors";
import type { ErrorCode } from "../design/errors";
import { NAME_MAX } from "../design/types";
import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import { ExportMenu, type ExportNotice } from "./ExportMenu";
import type { ZoomSource } from "./Diagram";
import { MoreMenu } from "./MoreMenu";
import { READ_ONLY_REASON } from "./readOnlyReason";
import { NARROW, PHONE, useMedia } from "./useMedia";
import type { Conflict, SaveState } from "./useDesign";

type Props = {
  design: Design;
  currency: Currency;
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
  /** The Export menu is opening. */
  onOpenExport?(): void;
  onShare(): void;
  onTutorial(): void;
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

export { READ_ONLY_REASON };

const SAVE_TEXT: Record<SaveState, string> = {
  saved: "Saved on this device",
  saving: "Saving…",
  error: "Couldn't save",
};

export function TopBar(p: Props) {
  const { lang, setLang } = useLang();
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
      setZoomNews(`Zoom ${percent}%`);
    };
    if (source !== "wheel") return say();
    const t = setTimeout(say, ZOOM_NEWS_DELAY_MS);
    return () => clearTimeout(t);
  }, [percent, source]);
  const commitName = () => {
    if (draft.trim() && draft !== p.name) p.onRename(draft);
    else setDraft(p.name);
  };

  return (
    <header className="topbar">
      <button type="button" className="icon-btn parts-toggle" data-tour="parts" ref={p.partsRef} onClick={p.onOpenLibrary}>
        <PanelLeft aria-hidden size={16} />
        <span>Parts</span>
      </button>
      <h1 className="brand">Vizio</h1>
      <input
        className="design-name"
        aria-label="Design name"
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
      <div className="topbar-group" role="group" aria-label="History">
        <button type="button" className="icon-btn" aria-label="Undo" title="Undo (Ctrl/⌘ Z)" disabled={!p.canUndo} onClick={p.onUndo}>
          <Undo2 aria-hidden size={16} />
        </button>
        {!redoInMore && (
          <button type="button" className="icon-btn" aria-label="Redo" title="Redo (Shift Ctrl/⌘ Z)" disabled={!p.canRedo} onClick={p.onRedo}>
            <Redo2 aria-hidden size={16} />
          </button>
        )}
      </div>
      <div className="topbar-group" role="group" aria-label="Zoom">
        {!narrow && (
          <>
            <button type="button" className="icon-btn" aria-label="Zoom out" title="Zoom out" onClick={p.onZoomOut}>
              <ZoomOut aria-hidden size={16} />
            </button>
            <button type="button" className="icon-btn zoom-level" aria-label={`Zoom ${percent}%, reset to 100%`} title="Reset zoom to 100%" onClick={p.onZoomReset}>
              {percent}%
            </button>
            <button type="button" className="icon-btn" aria-label="Zoom in" title="Zoom in" onClick={p.onZoomIn}>
              <ZoomIn aria-hidden size={16} />
            </button>
          </>
        )}
        <button type="button" className="icon-btn" aria-label="Fit to content" title="Fit the whole design" onClick={p.onFit}>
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
            <ExportMenu design={p.design} currency={p.currency} onNotice={p.onNotice} onOpen={p.onOpenExport} iconOnly />
            <MoreMenu
              readOnly={!!p.readOnly}
              onOpenDesigns={p.onOpenDesigns}
              onShare={p.onShare}
              onTutorial={p.onTutorial}
              onOpen={p.onOpenExport}
              redo={redoInMore ? { disabled: !p.canRedo, run: p.onRedo } : undefined}
              buttonRef={p.designsRef}
            />
          </>
        ) : (
          <>
            <button type="button" className="icon-btn" ref={p.designsRef} title="Your designs" onClick={p.onOpenDesigns}>
              <FolderOpen aria-hidden size={16} />
              <span>Designs</span>
            </button>
            <button type="button" className="icon-btn" title="Share a link" onClick={p.onShare}>
              <Share2 aria-hidden size={16} />
              <span>Share</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Tutorial"
              title={p.readOnly ? READ_ONLY_REASON : "Start the tutorial"}
              disabled={p.readOnly}
              onClick={p.onTutorial}
            >
              <CircleQuestionMark aria-hidden size={16} />
            </button>
            <div className="topbar-group lang-switch" role="group" aria-label="Language / 语言">
              <button type="button" className="icon-btn" lang="zh-CN" aria-pressed={lang === "zh"} onClick={() => setLang("zh")}>
                中文
              </button>
              <button type="button" className="icon-btn" lang="en" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
                EN
              </button>
            </div>
            <ExportMenu design={p.design} currency={p.currency} onNotice={p.onNotice} onOpen={p.onOpenExport} />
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
  const note = p.saveMessage ? errorText(lang, p.saveCode ?? undefined, undefined, p.saveMessage) : "";
  const state = p.readOnly ? "readonly" : p.saveState;
  if (p.compact) {
    // One small icon; the full words stay in the tooltip and for screen readers.
    const full = p.readOnly
      ? READ_ONLY_REASON
      : `${SAVE_TEXT[p.saveState]}${p.saveState === "error" && note ? ` ${note}` : ""}`;
    const Icon = p.readOnly ? Lock : p.saveState === "saved" ? Check : p.saveState === "saving" ? RefreshCw : CloudAlert;
    return (
      <p role="status" className={`save-state save-${state} save-compact`} title={full}>
        <Icon aria-hidden size={16} />
        <span className="sr-only">{full}</span>
      </p>
    );
  }
  return (
    <p role="status" className={`save-state save-${state}`} title={state === "saved" ? SAVE_TEXT.saved : undefined}>
      {state === "saved" ? (
        <>
          <Check aria-hidden size={14} />
          Saved<span className="sr-only"> on this device</span>
        </>
      ) : p.readOnly ? (
        READ_ONLY_REASON
      ) : (
        SAVE_TEXT[p.saveState]
      )}
      {!p.readOnly && p.saveState === "error" && note ? ` ${note}` : ""}
    </p>
  );
}

function ConflictActions(p: { conflict: Conflict; onLoadTheirs?(): void; onKeepCopy?(): void }) {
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
      <div className="conflict-actions" role="group" aria-label="Load the other tab's version">
        <span>Discard your edits here and load the other tab's version?</span>
        <button type="button" className="icon-btn" onClick={() => p.onLoadTheirs?.()}>
          Discard and load
        </button>
        <button type="button" className="icon-btn" ref={cancelRef} onClick={cancel}>
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div className="conflict-actions">
      {canLoad && (
        <button type="button" className="icon-btn" ref={loadRef} onClick={() => setConfirming(true)}>
          Load the other tab's version
        </button>
      )}
      {p.onKeepCopy && (
        <button type="button" className="icon-btn" onClick={() => p.onKeepCopy?.()}>
          Keep mine as a copy
        </button>
      )}
    </div>
  );
}
