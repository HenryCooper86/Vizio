// KY-040 rotary encoder module. "CLK pin provides one of the two quadrature
// output signals used to detect rotation. … DT pin provides the second
// quadrature output signal. This signal is similar to CLK, but it's 90 degrees
// out of phase with it." and "When you press the button, the SW pin is pulled
// down to LOW" (Last Minute Engineers, the part's source). The module pulls
// CLK and DT up, so at rest both read high.
//
// The scene: a position knob in detents (an integer the maker steps up and
// down) and a press toggle. Each change of the position moves CLK and DT
// through one full quadrature cycle in the order for the direction
// (quadratureMath.ts: clockwise, CLK leads), one step every PHASE_MS of the
// device's clock, then both rest high again. A jump of several detents is one
// cycle in the direction of the jump: a scripted shell cannot watch it edge by
// edge, so `encoderCount()` gives the detents turned so far, while CLK and DT
// follow only the last detent's transition (a level read is truthful, and a
// polling decoder that is fast enough sees that last detent).
//
// PHASE_MS is a drawing figure for how fast the simulated knob turns, not a
// property of the part. The device learns the time from the board's ticks and
// reads (setScene carries no time), so a change shows from the time of the
// last tick.

import type { DeviceFactory, Level, SceneKnob } from "../types";
import { QUADRATURE_REST, QUADRATURE_STEPS } from "./quadratureMath";

/** How long each of a detent's four quadrature states lasts, in ms of the device's clock. */
export const ENCODER_PHASE_MS = 2;
export const ENCODER_RANGE = { min: -100, max: 100 } as const;
/** The most detents the device accepts (the knob in the strip is narrower). */
const LIMIT = 1000;

export const rotaryEncoder: DeviceFactory = (ctx) => {
  let position = 0;
  let pressed = false;
  let move: { dir: 1 | -1; at: number } | null = null;
  let clock = 0;

  const levels = (t: number): { clk: Level; dt: Level } => {
    clock = Math.max(clock, t);
    if (!move) return QUADRATURE_REST;
    const i = Math.floor((t - move.at) / ENCODER_PHASE_MS);
    if (i < 0 || i >= QUADRATURE_STEPS[move.dir].length) return QUADRATURE_REST;
    return QUADRATURE_STEPS[move.dir][i];
  };

  return {
    type: "rotary-encoder-ky040",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [
        { id: "position", kind: "range", min: ENCODER_RANGE.min, max: ENCODER_RANGE.max, step: 1, value: position, unit: "detents" },
        { id: "pressed", kind: "hold", value: pressed },
      ];
    },
    setScene(id, value) {
      if (id === "pressed" && typeof value === "boolean") pressed = value;
      else if (id === "position" && typeof value === "number" && Number.isFinite(value)) {
        const target = Math.min(LIMIT, Math.max(-LIMIT, Math.round(value)));
        if (target === position) return;
        move = { dir: target > position ? 1 : -1, at: clock };
        position = target;
      }
    },
    write() {},
    read(pin, t) {
      if (pin === "sw") return pressed ? 0 : null;
      if (pin === "clk") return levels(t).clk;
      if (pin === "dt") return levels(t).dt;
      return null;
    },
    encoderCount: () => position,
    tick(_dtMs, t) {
      clock = Math.max(clock, t);
    },
    visual: () => ({ kind: "encoder", position, pressed }),
  };
};
