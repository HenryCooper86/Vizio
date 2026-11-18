// Things on the overview arrive as they are scrolled to, and again each time
// they come back: an element is reset once it is clear of the window by a
// margin, so nothing blinks out at the edge. It is decoration: elements are
// hidden only while `data-reveal-ready` is on <html>, which this sets only
// when it will reveal them, and never with reduced motion.

import { useEffect } from "react";

export function useReveal(): void {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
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
      show.observe(el);
      hide.observe(el);
    }
    root.dataset.revealReady = "";
    return () => {
      show.disconnect();
      hide.disconnect();
      delete root.dataset.revealReady;
      for (const el of targets) el.dataset.reveal = "";
    };
  }, []);
}
