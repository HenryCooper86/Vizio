// Seeing through a level shifter. A part whose signal pin reaches the board
// through a BSS138 channel (the HC-SR04's 5 V Echo on HV1, with LV1 on a Pico
// pin) shares no net with the board, so the net-based listing would miss it.
// A channel is level-transparent for the simulation: the far side's pins
// count as partners of the board pin, as long as the shifter is ready (both
// sides powered, nothing to fix). Rulings R117.

import type { Design, PinRef } from "../design/types";
import { buildNets, pinKey } from "../checks/nets";
import type { SetupModel, SetupPin } from "../export/pinSetupModel";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";

/** A shifter channel's other side: HV1 for LV1, LV1 for HV1. */
export const otherSide = (id: string): string | null => {
  const m = /^(lv|hv)(\d+)$/.exec(id);
  return m ? `${m[1] === "lv" ? "hv" : "lv"}${m[2]}` : null;
};

export type ThroughPartner = { part: string; pin: string; through: string };

/**
 * For each board pin (by the board's pin id), the parts its signal reaches
 * through a shifter channel: every pin on the far side's net that isn't the
 * shifter's, the board's, or another shifter channel. `ready` says which
 * shifters conduct; the others are listed in `blocked` with their id, so the
 * caller can say why the far part isn't simulated.
 */
export function throughShifters(
  design: Design,
  setup: SetupModel,
  boardId: string,
  ready: ReadonlySet<string>,
): { partners: Map<string, ThroughPartner[]>; blocked: Map<string, ThroughPartner[]> } {
  const partners = new Map<string, ThroughPartner[]>();
  const blocked = new Map<string, ThroughPartner[]>();
  const nets = buildNets({ ...design, cables: [] });
  const netOf = new Map<string, (typeof nets)[number]>();
  for (const n of nets) for (const p of n.pins) netOf.set(pinKey(p.ref), n);
  const isShifted = (ref: PinRef): boolean => {
    const placed = design.parts.find((p) => p.id === ref.part);
    const def = placed && getPart(placed.type);
    if (!placed || !def) return false;
    return resolvePins(def, { ...defaultSettings(def), ...placed.settings }).some((p) => p.id === ref.pin && p.kind === "shifted");
  };
  for (const sp of setup.pins) {
    for (const partner of sp.partners) {
      if (partner.part === boardId || !isShifted(partner)) continue;
      const far = otherSide(partner.pin);
      if (!far) continue;
      const farNet = netOf.get(pinKey({ part: partner.part, pin: far }));
      if (!farNet) continue;
      const into = ready.has(partner.part) ? partners : blocked;
      for (const np of farNet.pins) {
        if (np.ref.part === partner.part || np.ref.part === boardId || np.def.kind === "shifted") continue;
        const list = into.get(sp.boardPin) ?? [];
        if (!list.some((x) => x.part === np.ref.part && x.pin === np.ref.pin)) list.push({ part: np.ref.part, pin: np.ref.pin, through: partner.part });
        into.set(sp.boardPin, list);
      }
    }
  }
  return { partners, blocked };
}

/** The through-partners of every board pin, merged with its own: `(boardPin, partner)` pairs the sketch can name devices from. */
export function withThroughPartners(setup: SetupModel, through: Map<string, ThroughPartner[]>): { sp: SetupPin; part: string; pin: string }[] {
  const out: { sp: SetupPin; part: string; pin: string }[] = [];
  for (const sp of setup.pins) {
    for (const r of sp.partners) out.push({ sp, part: r.part, pin: r.pin });
    for (const r of through.get(sp.boardPin) ?? []) out.push({ sp, part: r.part, pin: r.pin });
  }
  return out;
}
