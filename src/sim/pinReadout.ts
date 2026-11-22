// The console's live pin readout (R165): one row per board pin the design
// wires or the code drove, in the board's own pin order, worded from the
// board's `board` visual. Pure: the panel renders the rows.

import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import type { BoardPinState, SimVisual } from "./types";

export type PinRow = { pin: string; label: string; state: string; kind: BoardPinState["kind"]; on: boolean };

/** Pins the code can drive that have no header pin: the on-board LEDs (the Pico 2's GP25, and the Pico W's, which is on its wireless chip). */
export const UNLISTED_PIN_LABEL: Record<string, string> = { gp25: "GP25 (LED)", "wl-gpio0": "LED (WL_GPIO0)" };

const fixed = (n: number, digits: number) => n.toFixed(digits);

export function pinRows(design: Design, boardId: string, visuals: ReadonlyMap<string, SimVisual> | null, lang: Lang): PinRow[] {
  const v = visuals?.get(boardId);
  const board = design.parts.find((p) => p.id === boardId);
  const def = board && getPart(board.type);
  if (!v || v.kind !== "board" || !board || !def) return [];
  const m = CONSOLE[lang].pins;
  const pins = resolvePins(def, board.settings);
  const order = new Map(pins.map((p, i) => [p.id, i]));
  const label = new Map(pins.map((p) => [p.id, p.label]));
  const ids = Object.keys(v.pins).sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6) || a.localeCompare(b));
  return ids.map((id) => {
    const s = v.pins[id];
    const state =
      s.kind === "out"
        ? s.level
          ? m.high
          : m.low
        : s.kind === "pwm"
          ? m.pwm(fixed(s.duty * 100, 0), fixed(s.hz, 0))
          : s.kind === "in"
            ? m.input(s.level === null ? null : s.level ? "high" : "low")
            : s.kind === "analog"
              ? m.analog(fixed(s.volts, 2))
              : m.bus[s.bus];
    const on = (s.kind === "out" && s.level === 1) || (s.kind === "pwm" && s.duty > 0) || (s.kind === "in" && s.level === 1);
    return { pin: id, label: label.get(id) ?? UNLISTED_PIN_LABEL[id] ?? id.toUpperCase(), state, kind: s.kind, on };
  });
}
