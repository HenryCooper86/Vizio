// Which section the reader is in, for the "On this page" list: the first
// section with any part in the top two fifths of the window, or the last one
// once the page is scrolled to its end. It only watches; it never scrolls.
// Used by both reference pages (PageShell).

import { useEffect, useMemo, useState } from "react";

export function useCurrentSection(sectionIds: readonly string[]): string {
  // The list may change (a search drops sections): follow its content, not the array.
  const key = sectionIds.join("\n");
  const ids = useMemo(() => (key ? key.split("\n") : []), [key]);
  const [current, setCurrent] = useState(ids[0]);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const atEnd = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const pick = () => {
      if (atEnd() && visible.size) return setCurrent(ids[ids.length - 1]);
      const first = ids.find((id) => visible.has(id));
      if (first) setCurrent(first);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        pick();
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    window.addEventListener("scroll", pick, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", pick);
    };
  }, [ids]);
  return ids.includes(current) ? current : (ids[0] ?? "");
}
