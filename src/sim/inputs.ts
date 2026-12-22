// What the simulation is built from. A part moved, turned, noted, recoloured or
// priced is the same circuit, so it must not start the board over: the Picture
// view and the bench invite the maker to do all of that while it runs.

import { useRef } from "react";
import type { Warning } from "../checks";
import type { Design } from "../design/types";

/** Equal for two designs that simulate alike. A field not named here counts, so a new one restarts the board until someone decides otherwise. */
export function simulationKey(design: Design, warnings: readonly Warning[]): string {
  const { updatedAt: _u, prices: _p, pricesCny: _c, parts, wires, ...rest } = design;
  return JSON.stringify([
    rest,
    parts.map(({ x: _x, y: _y, note: _n, color: _col, picture: _pic, breadboard: _b, ...part }) => part),
    wires.map((w) => [w.id, w.a, w.b]),
    warnings,
  ]);
}

/** The design and warnings the running board was built from, replaced only when the circuit changes. */
export function useSimInputs(design: Design, warnings: Warning[], active: boolean): { design: Design; warnings: Warning[] } {
  const held = useRef<{ design: Design; warnings: Warning[]; key: string | null }>({ design, warnings, key: null });
  const h = held.current;
  // While nothing runs there is nothing to keep, and no key worth making on every frame of a drag.
  if (!active) held.current = { design, warnings, key: null };
  else if (h.key === null || h.design !== design || h.warnings !== warnings) {
    const key = simulationKey(design, warnings);
    if (key !== h.key) held.current = { design, warnings, key };
  }
  return held.current;
}
