import { useEffect, useState } from "react";
import { COLLAPSED_PANEL_HEIGHT } from "./panelSnapping";
import {
  PANEL_IDS,
  clampPanelRect,
  defaultWorkspace,
  readWorkspace,
  saveWorkspace,
  type Bounds,
  type Chrome,
  type PanelId,
  type PanelRect,
} from "./panels";

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
export function useWorkspace(bounds: Bounds, compact: boolean) {
  const [prefs, setPrefs] = useState(() => readWorkspace(storage(), bounds));
  const [focus, setFocus] = useState(false);
  const [activeCompact, setActiveCompact] = useState<PanelId | null>(null);
  const [order, setOrder] = useState(
    () =>
      Object.fromEntries(PANEL_IDS.map((id, n) => [id, n + 1])) as Record<
        PanelId,
        number
      >,
  );
  useEffect(() => {
    saveWorkspace(storage(), prefs);
  }, [prefs]);
  const bringForward = (id: PanelId) =>
    setOrder((prev) => ({
      ...prev,
      [id]: Math.max(...Object.values(prev)) + 1,
    }));
  function show(id: PanelId) {
    setFocus(false);
    setActiveCompact(id);
    setPrefs((prev) => ({
      ...prev,
      panels: { ...prev.panels, [id]: { ...prev.panels[id], visible: true } },
    }));
    bringForward(id);
  }
  function hide(id: PanelId) {
    setActiveCompact((prev) => (prev === id ? null : prev));
    setPrefs((prev) => ({
      ...prev,
      panels: { ...prev.panels, [id]: { ...prev.panels[id], visible: false } },
    }));
  }
  const isVisible = (id: PanelId) =>
    !focus && prefs.panels[id].visible && (!compact || activeCompact === id);
  return {
    prefs,
    focus,
    compact,
    bounds,
    isVisible,
    show,
    hide,
    dismissCompact(id: PanelId) {
      if (compact) setActiveCompact((prev) => (prev === id ? null : prev));
    },
    bringForward,
    setFocus,
    toggle(id: PanelId) {
      isVisible(id) ? hide(id) : show(id);
    },
    rect(id: PanelId) {
      return clampPanelRect(prefs.panels[id].rect, bounds);
    },
    snapTargets(id: PanelId): PanelRect[] {
      if (compact) return [];
      return PANEL_IDS.filter((other) => other !== id && isVisible(other)).map(
        (other) => {
          const panel = prefs.panels[other];
          const rect = clampPanelRect(panel.rect, bounds);
          return panel.collapsed
            ? { ...rect, height: COLLAPSED_PANEL_HEIGHT }
            : rect;
        },
      );
    },
    zIndex(id: PanelId) {
      return order[id];
    },
    setRect(id: PanelId, rect: PanelRect) {
      const bounded = clampPanelRect(rect, bounds);
      setPrefs((prev) => ({
        ...prev,
        panels: { ...prev.panels, [id]: { ...prev.panels[id], rect: bounded } },
      }));
    },
    collapse(id: PanelId) {
      setPrefs((prev) => ({
        ...prev,
        panels: {
          ...prev.panels,
          [id]: { ...prev.panels[id], collapsed: !prev.panels[id].collapsed },
        },
      }));
    },
    reset() {
      setPrefs((prev) => {
        const next = defaultWorkspace(bounds);
        next.panels.assistant.visible = prev.panels.assistant.visible;
        return next;
      });
    },
    setChrome(key: keyof Chrome, visible: boolean) {
      setPrefs((prev) => ({
        ...prev,
        chrome: { ...prev.chrome, [key]: visible },
      }));
    },
  };
}
export type WorkspaceController = ReturnType<typeof useWorkspace>;
