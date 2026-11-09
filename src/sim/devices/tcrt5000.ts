// TCRT5000 IR line sensor module (LM393 comparator). The part's description
// says nothing about which way DO goes. Its AO comment quotes the manual:
// "~0V (light surface) to ~VCC (dark surface)", and DO only "HIGH/LOW based
// on trim pot threshold". Our choice (a ruling): DO follows AO's sense, LOW
// over a reflective (light) surface and HIGH over a dark one, with the trimmer
// anywhere between the two.
//
// AO is kept simple: 0 V over light and the module's own VCC over dark, the
// two ends of the manual's range, so no voltage figure but the supply's
// catalog figure comes out of it.

import type { DeviceFactory, SceneKnob } from "../types";

export const tcrt5000: DeviceFactory = (ctx) => {
  let dark = false;
  return {
    type: "tcrt5000",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "dark", kind: "toggle", value: dark }];
    },
    setScene(id, value) {
      if (id === "dark" && typeof value === "boolean") dark = value;
    },
    write() {},
    read: (pin) => (pin === "do" || pin === "ao" ? (dark ? 1 : 0) : null),
    readAnalog(pin) {
      if (pin !== "ao") return null;
      if (!dark) return 0;
      return ctx.netVolts?.("vcc") ?? null;
    },
    tick() {},
    visual: () => ({ kind: "line", dark }),
  };
};
