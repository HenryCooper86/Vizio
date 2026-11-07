import { useEffect, useState } from "react";

export const NARROW = "(max-width: 759px)";
export const PHONE = "(max-width: 480px)";

function read(query: string): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(query).matches
    : false;
}

/** True while the media query matches; false where matchMedia is missing. */
export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => read(query));
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      setMatches(false);
      return;
    }
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    // A bare stub without events still gives its current answer.
    if (typeof mq.addEventListener !== "function") return;
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
