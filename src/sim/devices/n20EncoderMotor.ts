// The N20 gear motor with encoder. The motor leads behave as the TT motor's do
// (motorSpeed: M+ less M−, what the driver puts on them). The encoder is the
// part's "two hall effect sensors", A and B, "14 counts for each turn of the
// motor shaft" (the catalog's description, from Adafruit's product page): they
// are a quarter turn out of step, and the order says the direction.
//
// While the motor turns, A and B step through the same quadrature cycle as the
// KY-040 (quadratureMath.ts: forward is the order that device calls clockwise,
// A leading), at a rate proportional to the signed speed. One count here is one
// full cycle of the two signals (four steps), so the count is what the
// sketch-side decoder in arduinoSketch.ts gives and what gpiozero's
// RotaryEncoder `steps` reports.
//
// COUNTS_PER_SECOND is made up, as every simulated reading is: the catalog
// gives counts per turn but no speed, so the simulation turns the shaft at
// FULL_SHAFT_TURNS_PER_S at full speed. It is a drawing figure, never printed
// as a fact about the part. The speed in force when the device's clock next
// advances (a tick or a read) is applied to the whole interval since the last
// advance, so a change shows from the time of the last tick.
//
// The outputs are live only when ENC VCC carries a supply (`netVolts`; a
// context that cannot tell counts as powered). Unpowered, the pins read as
// undriven (null) and no counts accumulate.

import type { DeviceFactory, Level, SceneKnob } from "../types";
import { QUADRATURE_REST, QUADRATURE_STEPS } from "./quadratureMath";
import { motorSpeed } from "./ttMotor";

/** Made-up: motor-shaft turns per second at full speed in the simulation. */
export const FULL_SHAFT_TURNS_PER_S = 5;
/** From the catalog description: "14 counts for each turn of the motor shaft". */
export const COUNTS_PER_SHAFT_TURN = 14;
export const COUNTS_PER_SECOND = FULL_SHAFT_TURNS_PER_S * COUNTS_PER_SHAFT_TURN;

/** The four states of a cycle in forward order: rest, then the first three steps (a fourth returns to rest). */
const PHASES = [QUADRATURE_REST, ...QUADRATURE_STEPS[1].slice(0, 3)];

export const n20EncoderMotor: DeviceFactory = (ctx) => {
  const speed = motorSpeed(ctx);
  const powered = () => (ctx.netVolts ? (ctx.netVolts("enc_vcc") ?? 0) > 0 : true);
  /** Position in counts (a count is a full cycle), fractional. */
  let pos = 0;
  let clock = 0;

  const advance = (t: number) => {
    if (t <= clock) return;
    if (powered()) pos += (speed(t) * COUNTS_PER_SECOND * (t - clock)) / 1000;
    clock = t;
  };

  const phase = () => {
    const q = Math.floor(pos * 4);
    return PHASES[((q % 4) + 4) % 4];
  };

  return {
    type: "n20-encoder-motor",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read(pin, t) {
      if (pin !== "enc_a" && pin !== "enc_b") return null;
      advance(t);
      if (!powered()) return null;
      const q = phase();
      return (pin === "enc_a" ? q.clk : q.dt) as Level;
    },
    encoderCount: () => Math.trunc(pos),
    tick(_dtMs, t) {
      advance(t);
    },
    visual: (t) => ({ kind: "motor", speed: speed(t) }),
  };
};
