// HC-SR501 PIR motion sensor. "When the sensor detects movement, this pin goes
// HIGH (3.3 volts). When there's no movement detected, the pin stays LOW (0
// volts)." (Last Minute Engineers, the part's source). One toggle says whether
// it sees motion. The hold time (a trimmer, 1 s to 3 min), the sensitivity
// trimmer and the 30 to 60 s settling after power-on are not modelled: OUT
// follows the toggle at once.

import type { DeviceFactory, SceneKnob } from "../types";

export const pirHcSr501: DeviceFactory = (ctx) => {
  let motion = false;
  return {
    type: "pir-hc-sr501",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "motion", kind: "toggle", value: motion }];
    },
    setScene(id, value) {
      if (id === "motion" && typeof value === "boolean") motion = value;
    },
    write() {},
    read: (pin) => (pin === "out" ? (motion ? 1 : 0) : null),
    tick() {},
    visual: () => ({ kind: "motion", detected: motion }),
  };
};
