// Hobby servos (SG90, MG996R): the width of each pulse on Signal sets the
// angle. A pwm drive's pulse width is duty / freqHz seconds; a plain level
// carries no pulses, so the servo holds where it is.
//
// SG90, Kjell's datasheet (https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf):
// "1 ms = 0° (minimum position)", "1,5 ms = 90° (center position)", "2 ms =
// 180° (maximum position)", "Linear response to PWM for easy ramping".
//
// MG996R, Tower Pro's datasheet (the Cornell copy, the part's source) gives
// only "20 ms (50 Hz) PWM Period" and "can rotate approximately 120 degrees
// (60 in each direction)", no pulse widths. It takes the SG90's 1000–2000 µs
// for 0–180° (ruling R106): the console sketch attaches every servo with
// those bounds and gpiozero's AngularServo defaults to 1–2 ms, so the model
// and the code that drives it agree. The 120° travel is not modelled.

import type { DeviceFactory, SceneKnob } from "../types";

/** Pulse widths in µs for 0° and 180°, by part type. */
export const SERVO_PULSE_US: Readonly<Record<string, { min: number; max: number }>> = {
  sg90: { min: 1000, max: 2000 },
  mg996r: { min: 1000, max: 2000 },
  // MG90S: its data sheet's "Position \"0\" (1.5 ms pulse) is middle, \"90\" (~2 ms pulse) is all the way to the
  // right, \"-90\" (~1 ms pulse) is all the way to the left", the same 1–2 ms over 180° as the SG90.
  mg90s: { min: 1000, max: 2000 },
};
const FALLBACK = { min: 500, max: 2400 };

export const servo: DeviceFactory = (ctx) => {
  const range = Object.hasOwn(SERVO_PULSE_US, ctx.part.type) ? SERVO_PULSE_US[ctx.part.type] : FALLBACK;
  let angle = 90;
  return {
    type: ctx.part.type,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      if (pin !== "signal" || drive.kind !== "pwm") return;
      if (!(drive.freqHz > 0) || !(drive.duty > 0)) return;
      const us = (drive.duty / drive.freqHz) * 1e6;
      const a = ((us - range.min) / (range.max - range.min)) * 180;
      angle = Math.min(180, Math.max(0, a));
    },
    read: () => null,
    tick() {},
    visual: () => ({ kind: "servo", angle }),
  };
};
