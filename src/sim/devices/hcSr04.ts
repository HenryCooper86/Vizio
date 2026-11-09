// HC-SR04 ultrasonic sensor. Elecfreaks' datasheet (the part's source,
// https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf): "You only
// need to supply a short 10uS pulse to the trigger input to start the
// ranging", "Formula: uS / 58 = centimeters", "provides 2cm - 400cm
// non-contact measurement function, the ranging accuracy can reach to 3mm".
// The 10 µs minimum is not modelled: any high-to-low on Trig starts a ranging.

import type { DeviceFactory, Drive, Level, SceneKnob } from "../types";

/** "uS / 58 = centimeters" (datasheet). */
export const US_PER_CM = 58;
/** "2cm - 400cm" (datasheet): past 400 cm no echo comes back. */
export const MAX_CM = 400;
/** The knob reaches past the range, so "out of range" can be shown. */
const KNOB_MAX_CM = 450;
const MIN_CM = 2;
export const DEFAULT_CM = 42;
/** "the ranging accuracy can reach to 3mm" (datasheet): ±0.3 cm. */
const NOISE_CM = 0.3;
/** How long the diagram shows a ping after a trigger. A drawing figure only. */
const PING_MS = 60;

const levelOf = (d: Drive): Level | null =>
  d.kind === "level" ? d.level : d.kind === "float" ? 0 : null;

export const hcSr04: DeviceFactory = (ctx) => {
  let distance = DEFAULT_CM;
  let trig: Level = 0;
  let pending: number | null = null; // echo µs of the ranging not yet read
  let lastTrigger: number | null = null;
  let lastCm: number | null = null;

  const range = (t: number) => {
    lastTrigger = t;
    // One draw per ranging, in or out of range, so the noise sequence
    // doesn't depend on the scene.
    const noise = (ctx.random() * 2 - 1) * NOISE_CM;
    if (distance > MAX_CM) {
      pending = 0;
      lastCm = null;
      return;
    }
    // The echo is a whole number of centimetres × 58 µs: the ±0.3 cm noise
    // shows only where it crosses a rounding boundary, so a whole-centimetre
    // scene reads back exactly (42 cm is always 2436 µs).
    const cm = Math.max(0, Math.round(distance + noise));
    pending = cm * US_PER_CM;
    lastCm = cm;
  };

  return {
    type: "hc-sr04",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "distance", kind: "range", min: MIN_CM, max: KNOB_MAX_CM, step: 1, value: distance, unit: "cm" }];
    },
    setScene(id, value) {
      if (id === "distance" && typeof value === "number" && Number.isFinite(value)) distance = Math.max(0, value);
    },
    write(pin, drive, t) {
      if (pin !== "trig") return;
      const level = levelOf(drive);
      if (level === null) return;
      if (trig === 1 && level === 0) range(t);
      trig = level;
    },
    // Echo idles low between pulses; Trig is an input.
    read: (pin) => (pin === "echo" ? 0 : null),
    pulse(pin) {
      if (pin !== "echo" || pending === null) return 0;
      const us = pending;
      pending = null;
      return us;
    },
    tick() {},
    visual: (t) => ({
      kind: "sonar",
      pinging: lastTrigger !== null && t - lastTrigger < PING_MS,
      distanceCm: lastCm,
    }),
  };
};
