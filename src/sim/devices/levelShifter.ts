// The BSS138 level shifter: for the simulation a channel passes a level
// straight through (the model routes board pins to the far side's devices
// itself, see ../shifters.ts), so the part has nothing to read or show. It
// exists so a ready shifter says "Simulated" rather than "no model".

import type { DeviceFactory, SceneKnob } from "../types";

export const levelShifter: DeviceFactory = (ctx) => ({
  type: ctx.part.type,
  partId: ctx.partId,
  get scene(): SceneKnob[] {
    return [];
  },
  setScene() {},
  write() {},
  read: () => null,
  tick() {},
  visual: () => ({ kind: "none" }),
});
