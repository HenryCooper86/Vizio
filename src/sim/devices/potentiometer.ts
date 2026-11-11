// A 10 kΩ potentiometer used as a voltage divider: "the output (Vout at the
// middle pin will mimic a voltage divider. Turn the pot all the way in one
// direction, and the voltage may be zero; turned to the other side the output
// voltage approaches the input" (SparkFun, the part's source). One knob, 0 to
// 100 % of the shaft's travel, gives the wiper 0 V up to the supply on pin 1
// (the supply's own figure; nothing else is claimed). No noise.

import type { DeviceFactory, SceneKnob } from "../types";

export const potentiometer: DeviceFactory = (ctx) => {
  let turn = 50;
  return {
    type: "potentiometer-10k",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "turn", kind: "range", min: 0, max: 100, step: 1, value: turn, unit: "%" }];
    },
    setScene(id, value) {
      if (id === "turn" && typeof value === "number" && Number.isFinite(value)) turn = Math.min(100, Math.max(0, value));
    },
    write() {},
    read: () => null,
    readAnalog(pin) {
      if (pin !== "wiper") return null;
      const supply = ctx.netVolts?.("vcc");
      return supply === null || supply === undefined ? null : (supply * turn) / 100;
    },
    tick() {},
    visual: () => ({ kind: "knob", turn }),
  };
};
