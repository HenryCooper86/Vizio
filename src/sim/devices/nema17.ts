// The NEMA 17 stepper shows the rotor angle its driver has stepped it to.
// Pololu's page for the motor (https://www.pololu.com/product/2267, the
// part's source): "This NEMA 17-size hybrid bipolar stepping motor has a 1.8°
// step angle (200 steps/revolution)".

import type { DeviceFactory, SceneKnob } from "../types";

/** "a 1.8° step angle (200 steps/revolution)" (Pololu 2267). */
export const NEMA17_STEP_DEG = 1.8;

const TERMINALS = ["a1", "a2", "b1", "b2"];

export const nema17: DeviceFactory = (ctx) => {
  const angle = (t: number) => {
    for (const pin of TERMINALS) {
      const n = ctx.neighbour(pin, (d) => !!d.rotor);
      if (n?.device.rotor) return n.device.rotor(t);
    }
    return 0;
  };
  return {
    type: "nema17-stepper",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    tick() {},
    visual: (t) => ({ kind: "stepper", angle: angle(t) }),
  };
};
