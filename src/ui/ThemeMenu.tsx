// The theme choice: Light, Dark or Match system. On a desktop it is an
// icon-only button in the top bar (the icon shows the current choice) that
// opens a three-row menu; on a phone More renders the same rows inline.

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useUi } from "../i18n/LangProvider";
import type { ThemeChoice } from "./theme";
import { useTheme } from "./ThemeProvider";

const CHOICES: ThemeChoice[] = ["light", "dark", "system"];
const ICON = { light: Sun, dark: Moon, system: Monitor } as const;

/** The three menuitemradio rows; `onPick` runs after the choice is set. */
export function ThemeRows({ onPick }: { onPick?(c: ThemeChoice): void }) {
  const { choice, setChoice } = useTheme();
  const t = useUi().topBar;
  return (
    <>
      {CHOICES.map((c) => {
        const Icon = ICON[c];
        return (
          <button
            key={c}
            type="button"
            role="menuitemradio"
            aria-checked={choice === c}
            tabIndex={-1}
            data-theme-choice={c}
            onClick={() => {
              setChoice(c);
              onPick?.(c);
            }}
          >
            <Icon aria-hidden size={16} />
            {t.themeChoices[c]}
            {choice === c && <Check aria-hidden size={16} className="menu-check" data-checked-mark="" />}
          </button>
        );
      })}
    </>
  );
}

/** The top-bar button and its menu (desktop). */
export function ThemeMenu() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const { choice } = useTheme();
  const t = useUi().topBar;
  const label = t.themeButton(t.themeChoices[choice]);
  const Icon = ICON[choice];

  useEffect(() => {
    if (!open) return;
    const rows = root.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]');
    ([...(rows ?? [])].find((r) => r.getAttribute("aria-checked") === "true") ?? rows?.[0])?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    const els = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    const move = (n: number) => {
      e.preventDefault();
      els[(n + els.length) % els.length]?.focus();
    };
    if (e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowUp") move(i < 0 ? els.length - 1 : i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(els.length - 1);
  };

  return (
    <div className="export-menu theme-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="icon-btn"
        aria-label={label}
        title={label}
        data-theme-btn=""
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Icon aria-hidden size={16} />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={t.theme} className="export-list theme-list">
          <ThemeRows onPick={close} />
        </div>
      )}
    </div>
  );
}
