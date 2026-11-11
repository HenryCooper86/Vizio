// Aiming at a section drawn by script. The sections of a reference page are
// drawn after the browser looked for the link's #section, so go there once they
// exist. Things that arrive later move what follows them (a list loaded on
// demand, the web font), so the section asked for (by the link, or from the
// "On this page" list) is aimed at again as each arrives, unless the reader
// has scrolled since. Arriving by a link jumps (the page's smooth scrolling is for
// the list's own clicks), so a link far down a long page lands at once; a
// re-aim takes the page's own scrolling, which stays in step with a click's.

import { useCallback, useEffect, useMemo, useRef } from "react";

export type Aim = {
  /** Aim at this section again (call it when something above it has just appeared). */
  reaim(): void;
  /** The reader chose this section from the list: aim at it as things arrive. */
  go(id: string): void;
};

export function useAim(): Aim {
  const aim = useRef<string | null>(null);
  const reaim = useCallback(() => {
    if (aim.current) document.getElementById(aim.current)?.scrollIntoView();
  }, []);
  const go = useCallback((id: string) => {
    aim.current = id;
  }, []);
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) {
      aim.current = id;
      document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
    }
    const fonts = typeof document.fonts?.addEventListener === "function" ? document.fonts : null;
    fonts?.addEventListener("loadingdone", reaim);
    const moved = () => {
      aim.current = null;
    };
    const events = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    for (const e of events) window.addEventListener(e, moved, { passive: true });
    return () => {
      fonts?.removeEventListener("loadingdone", reaim);
      for (const e of events) window.removeEventListener(e, moved);
    };
  }, [reaim]);
  return useMemo(() => ({ reaim, go }), [reaim, go]);
}
