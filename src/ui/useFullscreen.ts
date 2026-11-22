// The browser's full screen, for the whole page (so dialogs and menus still
// show). `supported` is false where the page may not ask for it (an iPhone, a
// frame without permission); the buttons are left out there.

import { useCallback, useEffect, useMemo, useState } from "react";

export type Fullscreen = {
  supported: boolean;
  active: boolean;
  enter(): Promise<boolean>;
  exit(): Promise<void>;
  toggle(): void;
};

const supported = (): boolean =>
  typeof document !== "undefined" && !!document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === "function";

export function useFullscreen(): Fullscreen {
  const [active, setActive] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const onChange = () => setActive(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const enter = useCallback(async () => {
    if (!supported()) return false;
    if (document.fullscreenElement) return true;
    try {
      await document.documentElement.requestFullscreen();
      return true;
    } catch {
      return false; // refused (no user gesture, a browser setting): the page stays as it is
    }
  }, []);
  const exit = useCallback(async () => {
    if (!document.fullscreenElement) return;
    try {
      await document.exitFullscreen();
    } catch {
      /* already left */
    }
  }, []);
  const toggle = useCallback(() => {
    void (document.fullscreenElement ? exit() : enter());
  }, [enter, exit]);
  const can = supported();
  return useMemo(() => ({ supported: can, active, enter, exit, toggle }), [can, active, enter, exit, toggle]);
}
