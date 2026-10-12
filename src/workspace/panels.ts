import { z } from "zod";

export const PANEL_IDS = [
  "library",
  "properties",
  "checks",
  "items",
  "assistant",
] as const;
export type PanelId = (typeof PANEL_IDS)[number];
export type PanelRect = { x: number; y: number; width: number; height: number };
export type Bounds = { width: number; height: number };
export type Chrome = { tools: boolean; views: boolean; statusBar: boolean };
export type PanelPrefs = {
  visible: boolean;
  collapsed: boolean;
  rect: PanelRect;
};
export type WorkspacePrefs = {
  version: 1;
  panels: Record<PanelId, PanelPrefs>;
  chrome: Chrome;
};
export const WORKSPACE_KEY = "vizio.workspace.panels.v1";

const coordinate = z.number().finite().min(-1_000_000).max(1_000_000);
const panelSchema = z.object({
  visible: z.boolean(),
  collapsed: z.boolean(),
  rect: z.object({
    x: coordinate,
    y: coordinate,
    width: z.number().finite().min(1).max(1_000_000),
    height: z.number().finite().min(1).max(1_000_000),
  }),
});
const workspaceSchema = z.object({
  version: z.literal(1),
  panels: z.object({
    library: panelSchema,
    properties: panelSchema,
    checks: panelSchema,
    items: panelSchema,
    assistant: panelSchema,
  }),
  chrome: z.object({
    tools: z.boolean(),
    views: z.boolean(),
    statusBar: z.boolean(),
  }),
});

const finite = (value: number, fallback: number) =>
  Number.isFinite(value) ? value : fallback;
const limit = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
function usableBounds(bounds: Bounds): Bounds {
  return {
    width:
      bounds.width > 0 && Number.isFinite(bounds.width) ? bounds.width : 1200,
    height:
      bounds.height > 0 && Number.isFinite(bounds.height) ? bounds.height : 800,
  };
}

export function clampPanelRect(rect: PanelRect, bounds: Bounds): PanelRect {
  const b = usableBounds(bounds);
  const inset = Math.min(12, b.width / 4, b.height / 4);
  const maxWidth = b.width - inset * 2,
    maxHeight = b.height - inset * 2;
  const width = limit(
    finite(rect.width, 280),
    Math.min(240, maxWidth),
    maxWidth,
  );
  const height = limit(
    finite(rect.height, 240),
    Math.min(160, maxHeight),
    maxHeight,
  );
  return {
    x: limit(finite(rect.x, inset), inset, b.width - inset - width),
    y: limit(finite(rect.y, inset), inset, b.height - inset - height),
    width,
    height,
  };
}

export function defaultWorkspace(bounds: Bounds): WorkspacePrefs {
  const b = usableBounds(bounds);
  const rightHeight = Math.min(280, Math.max(160, (b.height - 44) / 3));
  const panel = (rect: PanelRect, visible = true): PanelPrefs => ({
    visible,
    collapsed: false,
    rect: clampPanelRect(rect, b),
  });
  const right = (index: number) =>
    panel({
      x: b.width - 292,
      y: 12 + index * (rightHeight + 10),
      width: 280,
      height: rightHeight,
    });
  return {
    version: 1,
    panels: {
      library: panel({ x: 12, y: 12, width: 254, height: b.height - 24 }),
      properties: right(0),
      checks: right(1),
      items: right(2),
      assistant: panel(
        {
          x: b.width - 444,
          y: 24,
          width: 420,
          height: Math.min(640, b.height - 48),
        },
        false,
      ),
    },
    chrome: { tools: true, views: true, statusBar: true },
  };
}

export function readWorkspace(
  storage: Storage | null,
  bounds: Bounds,
): WorkspacePrefs {
  try {
    const raw = storage?.getItem(WORKSPACE_KEY);
    if (raw && raw.length <= 32_000) {
      const result = workspaceSchema.safeParse(JSON.parse(raw));
      if (result.success) return result.data;
    }
  } catch {
    /* Preferences must not prevent opening a concept. */
  }
  return defaultWorkspace(bounds);
}

export function saveWorkspace(
  storage: Storage | null,
  prefs: WorkspacePrefs,
): boolean {
  try {
    const safe = workspaceSchema.parse(prefs);
    if (!storage) return false;
    storage.setItem(WORKSPACE_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}
