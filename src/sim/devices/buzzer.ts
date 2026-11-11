// The KY-006 passive buzzer module. It has no oscillator ("A passive piezo
// buzzer has no built-in oscillator. To produce sound, you supply an external
// square wave", the part's source): a steady level is silent, and it sounds
// at the frequency of the square wave the board sends on S. A PWM drive is
// that wave when its duty is strictly between 0 and 1 (a duty of 0 or 1 is a
// steady level again). Arduino's tone(pin, hz) is a 50 % square wave at hz;
// analogWrite() and PWM(...) in Python are waves at their own frequency, and
// the buzzer sounds at that. No audio is ever played: the badge shows it.

import type { DeviceFactory, SceneKnob } from "../types";

export const buzzer: DeviceFactory = (ctx) => {
  let hz: number | null = null;
  return {
    type: "buzzer-ky006",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      if (pin !== "s") return;
      hz = drive.kind === "pwm" && drive.freqHz > 0 && Number.isFinite(drive.freqHz) && drive.duty > 0 && drive.duty < 1 ? drive.freqHz : null;
    },
    read: () => null,
    tick() {},
    visual: () => ({ kind: "buzzer", hz }),
  };
};
