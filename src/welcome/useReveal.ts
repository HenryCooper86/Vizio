// Things on the overview arrive as they are scrolled to, and again each time
// they come back: an element is reset once it is clear of the window by a
// margin, so nothing blinks out at the edge. It is decoration: the markup
// carries no mark of it, this hook marks the elements itself, and they are
// hidden only while `data-reveal-ready` is on <html>, which is set only when
// they will be revealed, and never with reduced motion. The headline and the
// live demonstration are left alone: they are there from the first paint.

import { useEffect } from "react";

/** What arrives, in the overview's own class names. */
export const REVEAL_TARGETS = [
  ".welcome-band > h2",
  ".welcome-band-lede",
  ".welcome-band-more",
  ".welcome-stats dl > div",
  ".welcome-case-text",
  ".welcome-clip",
  ".welcome-checks > li",
  ".welcome-shelf",
  ".welcome-route > li",
  ".welcome-cards > li",
  ".welcome-limits li",
  ".welcome-close .welcome-actions",
].join(", ");

/** `rerun` is anything that redraws the page's lists (the language), so new rows are watched too. */
export function useReveal(rerun?: unknown): void {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const targets = Array.from(document.querySelectorAll<HTMLElement>(REVEAL_TARGETS));
    const show = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) (e.target as HTMLElement).dataset.reveal = "in";
      },
      { rootMargin: "0px 0px -6% 0px" },
    );
    const hide = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (!e.isIntersecting) (e.target as HTMLElement).dataset.reveal = "";
      },
      { rootMargin: "12% 0px 12% 0px" },
    );
    for (const el of targets) {
      // One that has already arrived stays arrived across a redraw.
      if (el.dataset.reveal === undefined) el.dataset.reveal = "";
      const place = el.parentElement ? Array.from(el.parentElement.children).indexOf(el) : 0;
      el.style.setProperty("--reveal-i", String(Math.min(place, 5)));
      show.observe(el);
      hide.observe(el);
    }
    root.dataset.revealReady = "";
    return () => {
      show.disconnect();
      hide.disconnect();
      delete root.dataset.revealReady;
    };
  }, [rerun]);
}
