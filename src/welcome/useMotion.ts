// Whether the overview moves. It starts still where the visitor's system asks
// for less motion (and where a browser can't say), and one button on the page
// stops or starts all of it: the recordings, the car and the rows of parts.

import { useCallback, useState } from "react";

/** True where motion is welcome: the system was asked, and did not ask for less. */
export function motionWelcome(): boolean {
  return typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useMotion(): { moving: boolean; toggle(): void } {
  const [moving, setMoving] = useState(motionWelcome);
  return { moving, toggle: useCallback(() => setMoving((m) => !m), []) };
}
