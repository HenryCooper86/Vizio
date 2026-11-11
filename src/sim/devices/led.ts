// The indicator LED with its series resistor (the "LED with resistor" part):
// the anode takes a board pin, the cathode goes to ground. It is on while the
// pin is high, off while it is low or released, and dimmed by a PWM drive in
// proportion to the duty (a PWM's average current follows its duty, and the
// eye follows the average). The brightness shown is the duty the code set,
// clamped to 0..1; no figure about the LED itself is claimed.

import type { DeviceFactory, SceneKnob } from "../types";
import { valueOf } from "./drive";

export const led: DeviceFactory = (ctx) => {
  let brightness = 0;
  return {
    type: "led-5mm",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      if (pin !== "anode") return;
      const v = valueOf(drive);
      // A released pin (float) or a pulse train gives the LED no current.
      brightness = v !== null && Number.isFinite(v) ? v : 0;
    },
    read: () => null,
    tick() {},
    visual: () => ({ kind: "led", brightness }),
  };
};
