// KY-032 IR obstacle sensor. arduinomodules.info (the part's source): "the S
// pin goes LOW when an obstacle is within range and HIGH when the path is
// clear", and "EN Enable input — HIGH enables detection, LOW disables it. By
// default a jumper bridges the EN pin so the module is always enabled". One
// toggle says whether something is in range. The range trimmer (2 to 40 cm) and the 38 kHz trimmer are not
// modelled.
//
// EN: a board pin wired to it stands for the jumper taken off, so its level
// switches the detector; with nothing driving it the jumper is taken as
// fitted. Switched off, S rests high (no obstacle seen).

import type { DeviceFactory, SceneKnob } from "../types";
import { valueOf } from "./drive";

export const irObstacle: DeviceFactory = (ctx) => {
  let obstacle = false;
  let en: number | null = null;
  const on = () => (en ?? ctx.fixedLevel("en") ?? 1) >= 0.5;
  const seen = () => obstacle && on();
  return {
    type: "ir-obstacle-ky032",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "obstacle", kind: "toggle", value: obstacle }];
    },
    setScene(id, value) {
      if (id === "obstacle" && typeof value === "boolean") obstacle = value;
    },
    write(pin, drive) {
      if (pin === "en") en = valueOf(drive);
    },
    read: (pin) => (pin === "s" ? (seen() ? 0 : 1) : null),
    tick() {},
    visual: () => ({ kind: "obstacle", seen: seen() }),
  };
};
