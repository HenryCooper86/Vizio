import { useSyncExternalStore } from "react";

export type PointerKind = "mouse" | "pen" | "touch";

// null until the first pointerdown; then the answer comes from the media query.
let recorded: PointerKind | null = null;
const listeners = new Set<() => void>();

function initial(): PointerKind {
  const coarse =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return coarse ? "touch" : "mouse";
}

/** The kind of pointer used last, or a guess from the device before any input. */
export function lastPointerType(): PointerKind {
  return recorded ?? initial();
}

/** Starts recording pointer types on the window. Returns a function that stops
 *  recording and forgets what was recorded. */
export function installPointerTracker(target: Window = window): () => void {
  const onDown = (e: Event) => {
    const t = (e as PointerEvent).pointerType;
    if (t !== "mouse" && t !== "pen" && t !== "touch") return;
    if (t === recorded) return;
    recorded = t;
    listeners.forEach((l) => l());
  };
  target.addEventListener("pointerdown", onDown, true);
  return () => {
    target.removeEventListener("pointerdown", onDown, true);
    recorded = null;
  };
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Re-renders when the last pointer type changes. */
export function useLastPointerType(): PointerKind {
  return useSyncExternalStore(subscribe, lastPointerType, () => "mouse");
}
