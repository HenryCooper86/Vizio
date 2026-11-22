// An on/off choice remembered on this device under `vizio-maker-v1:<name>`.
// Storage can be unavailable, so it only ever helps: the choice still applies
// for this visit.

import { useCallback, useState } from "react";

const PREFIX = "vizio-maker-v1:";

function read(name: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(PREFIX + name);
    return v === "on" ? true : v === "off" ? false : fallback;
  } catch {
    return fallback;
  }
}

export function useStoredFlag(name: string, fallback = false): [boolean, (on: boolean) => void] {
  const [flag, set] = useState<boolean>(() => read(name, fallback));
  const setFlag = useCallback(
    (on: boolean) => {
      set(on);
      try {
        localStorage.setItem(PREFIX + name, on ? "on" : "off");
      } catch {
        /* the choice still applies for this visit */
      }
    },
    [name],
  );
  return [flag, setFlag];
}
