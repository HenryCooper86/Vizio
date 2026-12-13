// The More menu of the narrow top bar: Designs, Share and Tutorial, then the
// language and the Theme group.

import { Bot, Check, CircleQuestionMark, Ellipsis, Expand, FolderOpen, Image, Languages, Presentation, Redo2, Share2, Shrink, SquareTerminal, Video, Waves, LayoutGrid } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Ref } from "react";
import { useLang, useUi } from "../i18n/LangProvider";
import { readOnlyReason } from "./readOnlyReason";
import { STAGE } from "../i18n/stage";
import { PICTURE } from "../i18n/picture";
import type { Fullscreen } from "./useFullscreen";
import { ThemeRows } from "./ThemeMenu";
import { useMenuKeys } from "./useMenuKeys";

/** The view modes (R174): Present always; Full screen and Record where the browser has them. */
export type StageActions = {
  onPresent(): void;
  fullscreen: Fullscreen;
  record?: { ms: number | null; start(): void; stop(): void };
  /** The Picture view (R182), an item that is on or off. */
  picture?: { on: boolean; set(on: boolean): void };
};

type Props = {
  readOnly: boolean;
  onOpenDesigns(): void;
  onOpenExamples(): void;
  onShare(): void;
  onTutorial(): void;
  /** Opens the assistant panel; the item is left out when absent. */
  onAssistant?(): void;
  /** Opens the console panel; the item is left out when absent. */
  onConsole?(): void;
  /** The menu is opening. */
  onOpen?(): void;
  /** On a phone Redo lives here: given, it is the first item. */
  redo?: { disabled: boolean; run(): void };
  /** The Show flow choice: an item that is on or off. */
  flow?: { on: boolean; set(on: boolean): void };
  stage?: StageActions;
  /** The button that opens it, so focus can return there after a dialog closes. */
  buttonRef?: Ref<HTMLButtonElement>;
};

export function MoreMenu({ readOnly, onOpenDesigns, onOpenExamples, onShare, onTutorial, onAssistant, onConsole, onOpen, redo, flow, stage, buttonRef }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const themeId = useId();
  const { lang, setLang } = useLang();
  const t = useUi().topBar;
  const st = STAGE[lang];

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const items = [
    ...(redo
      ? [{ label: t.redo, icon: <Redo2 aria-hidden size={16} />, run: redo.run, disabled: redo.disabled, reason: undefined }]
      : []),
    { label: t.designs, icon: <FolderOpen aria-hidden size={16} />, run: onOpenDesigns, disabled: false, reason: undefined },
    { label: t.examples, icon: <LayoutGrid aria-hidden size={16} />, run: onOpenExamples, disabled: false, reason: undefined },
    { label: t.share, icon: <Share2 aria-hidden size={16} />, run: onShare, disabled: false, reason: undefined },
    ...(onConsole
      ? [{ label: t.console, icon: <SquareTerminal aria-hidden size={16} />, run: onConsole, disabled: false, reason: undefined }]
      : []),
    ...(onAssistant
      ? [{ label: t.assistant, icon: <Bot aria-hidden size={16} />, run: onAssistant, disabled: false, reason: undefined }]
      : []),
    { label: t.tutorial, icon: <CircleQuestionMark aria-hidden size={16} />, run: onTutorial, disabled: readOnly, reason: readOnlyReason(lang) },
    ...(flow
      ? [{ label: t.showFlow, icon: <Waves aria-hidden size={16} />, run: () => flow.set(!flow.on), disabled: false, reason: undefined, checked: flow.on }]
      : []),
    ...(stage
      ? [
          ...(stage.picture
            ? [
                {
                  label: PICTURE[lang].toggle,
                  icon: <Image aria-hidden size={16} />,
                  run: () => stage.picture!.set(!stage.picture!.on),
                  disabled: false,
                  reason: undefined,
                  checked: stage.picture.on,
                },
              ]
            : []),
          { label: st.present.start, icon: <Presentation aria-hidden size={16} />, run: stage.onPresent, disabled: false, reason: undefined },
          ...(stage.record
            ? [
                stage.record.ms === null
                  ? { label: st.record.start, icon: <Video aria-hidden size={16} />, run: stage.record.start, disabled: false, reason: undefined }
                  : { label: st.record.stopTitle, icon: <Video aria-hidden size={16} />, run: stage.record.stop, disabled: false, reason: undefined },
              ]
            : []),
          ...(stage.fullscreen.supported
            ? [
                stage.fullscreen.active
                  ? { label: st.fullscreen.exit, icon: <Shrink aria-hidden size={16} />, run: stage.fullscreen.toggle, disabled: false, reason: undefined }
                  : { label: st.fullscreen.enter, icon: <Expand aria-hidden size={16} />, run: stage.fullscreen.toggle, disabled: false, reason: undefined },
              ]
            : []),
        ]
      : []),
    // The other language, named in that language.
    lang === "en"
      ? { label: "中文", langAttr: "zh-CN", icon: <Languages aria-hidden size={16} />, run: () => setLang("zh"), disabled: false, reason: undefined }
      : { label: "English", langAttr: "en", icon: <Languages aria-hidden size={16} />, run: () => setLang("en"), disabled: false, reason: undefined },
  ] as {
    label: string;
    langAttr?: string;
    icon: React.ReactNode;
    run(): void;
    disabled: boolean;
    reason: string | undefined;
    checked?: boolean;
  }[];

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  const openIt = () => {
    onOpen?.();
    setOpen(true);
  };

  const onKeyDown = useMenuKeys(root, '[role^="menuitem"]', close, open);
  return (
    <div className="export-menu more-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={(el) => {
          button.current = el;
          if (typeof buttonRef === "function") buttonRef(el);
          else if (buttonRef) (buttonRef as { current: HTMLButtonElement | null }).current = el;
        }}
        type="button"
        className="icon-btn"
        aria-label={t.more}
        title={t.more}
        data-more-btn=""
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? setOpen(false) : openIt())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            openIt();
          }
        }}
      >
        <Ellipsis aria-hidden size={16} />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={t.more} className="export-list">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={it.checked}
              lang={it.langAttr}
              tabIndex={-1}
              aria-disabled={it.disabled || undefined}
              title={it.disabled ? it.reason : undefined}
              onClick={() => {
                if (it.disabled) return;
                close(true);
                it.run();
              }}
            >
              {it.icon}
              {it.label}
              {it.checked && <Check aria-hidden size={16} className="menu-check" data-checked-mark="" />}
            </button>
          ))}
          <div role="group" aria-labelledby={themeId} className="menu-group">
            <div id={themeId} role="presentation" className="menu-heading">
              {t.theme}
            </div>
            <ThemeRows onPick={() => close(true)} />
          </div>
        </div>
      )}
    </div>
  );
}
