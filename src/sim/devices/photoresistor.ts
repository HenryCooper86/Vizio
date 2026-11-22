// KY-018 photoresistor module: a light-dependent resistor and a fixed 10 kΩ
// resistor as a voltage divider. Joy-IT's page (the part's source): "you get
// an analog reading that rises with brightness". One knob, the light on the
// sensor from 0 to 100 %, puts S between 0 V in the dark and the module's own
// supply in full light: the two ends of a divider, so no voltage figure but
// the supply's catalog figure comes out of it. The cell's real curve (its
// resistance against lux) is in no document of the module's and is not
// modelled: S is simply in proportion to the knob.

import type { DeviceFactory, SceneKnob } from "../types";

export const photoresistor: DeviceFactory = (ctx) => {
  let light = 50;
  return {
    type: "photoresistor-ky018",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "light", kind: "range", min: 0, max: 100, step: 1, value: light, unit: "%" }];
    },
    setScene(id, value) {
      if (id === "light" && typeof value === "number" && Number.isFinite(value)) light = Math.min(100, Math.max(0, value));
    },
    write() {},
    read: () => null,
    readAnalog(pin) {
      if (pin !== "s") return null;
      const supply = ctx.netVolts?.("vcc");
      return supply === null || supply === undefined ? null : (supply * light) / 100;
    },
    tick() {},
    visual: () => ({ kind: "gauge", what: "light", percent: light }),
  };
};
