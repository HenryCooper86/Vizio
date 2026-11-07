// Whether the diagram shows which way power and one-way signals run. Off by
// default and remembered per viewer. Storage can be unavailable, so it only
// ever helps.

import { useCallback, useState } from "react";

const KEY = "vizio-maker-v1:flow";

function initial(): boolean {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function useFlow(): [boolean, (on: boolean) => void] {
  const [flow, set] = useState<boolean>(initial);
  const setFlow = useCallback((on: boolean) => {
    set(on);
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      /* the choice still applies for this visit */
    }
  }, []);
  return [flow, setFlow];
}
