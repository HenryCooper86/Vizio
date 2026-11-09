// Keyboard handling shared by the top-bar menus: Escape closes and refocuses
// the button, Tab closes, and the arrow keys, Home and End move between the
// items.

import type { KeyboardEvent, RefObject } from "react";

/** Returns the root's onKeyDown. `selector` finds the menu's items inside `rootRef`. */
export function useMenuKeys(
  rootRef: RefObject<HTMLElement | null>,
  selector: string,
  close: (refocus: boolean) => void,
  open = true,
) {
  return (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault(); // handled: the diagram leaves a waiting wire alone
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === "Tab") {
      close(false);
      return;
    }
    const els = [...(rootRef.current?.querySelectorAll<HTMLElement>(selector) ?? [])];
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
}
