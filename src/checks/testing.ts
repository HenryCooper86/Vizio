// Test helper: a small builder over the design commands so each test reads as
// a wiring list. Used only by the checks tests.

import { addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";

export function builder() {
  let d: Design = newDesign();
  const at = { x: 0, y: 0 };
  return {
    add(
      type: string,
      settings: Record<string, boolean | number | string> = {},
    ) {
      const r = addPart(d, type, at);
      if (!r.partId) throw new Error(`part ${type} rejected`);
      const partId = r.partId;
      d = r.design;
      for (const [k, v] of Object.entries(settings)) {
        const next = setSetting(d, partId, k, v);
        if (
          next === d &&
          d.parts.find((p) => p.id === partId)!.settings[k] !== v
        ) {
          throw new Error(`setting ${k}=${String(v)} rejected`);
        }
        d = next;
      }
      return partId;
    },
    wire(a: [string, string], b: [string, string]) {
      const r = addWire(
        d,
        { part: a[0], pin: a[1] },
        { part: b[0], pin: b[1] },
      );
      if (!r.wireId)
        throw new Error(`wire ${a.join(":")} → ${b.join(":")} rejected`);
      d = r.design;
      return r.wireId;
    },
    rename(partId: string, name: string) {
      d = renamePart(d, partId, name);
    },
    get design() {
      return d;
    },
  };
}
