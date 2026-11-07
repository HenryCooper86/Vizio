import { newDesign } from "../design/schema";
import type { ErrorCode } from "../design/errors";
import type { Design } from "../design/types";
import type { Store } from "../storage/store";
import type { LoadResult } from "./useDesign";

export type NewDesignResult =
  | { ok: true; design: Design }
  | { ok: false; reason: "unsaved" | "conflict"; design: Design }
  | { ok: false; reason: "store"; message: string; code?: ErrorCode };

/**
 * Make a new saved design and open it. It is saved first, so what opens is
 * what is stored; a failed save opens nothing. A refused open removes the
 * design again and hands it back so the caller can offer "Open anyway".
 */
export function openNewDesign(
  store: Pick<Store, "saveDesign" | "deleteDesign">,
  name: string | undefined,
  open: (d: Design) => LoadResult,
): NewDesignResult {
  const design = newDesign(name);
  const saved = store.saveDesign(design);
  if (!saved.ok) return { ok: false, reason: "store", message: saved.message, code: saved.code };
  const r = open(design);
  if (!r.ok) {
    store.deleteDesign(design.id);
    return { ok: false, reason: r.reason, design };
  }
  return { ok: true, design };
}
