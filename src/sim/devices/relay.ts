// The 1-channel 5 V relay module. "Most are active LOW (IN to GND turns the
// relay on)" (the part's description; "The relay is triggered when the input
// goes below about 2 V", Random Nerd Tutorials, the def's source), so the
// coil is on while IN is low. IN with no board pin driving it and nothing
// fixed on its net leaves the coil off (a ruling: the optocoupler's LED gets
// no current). The contacts join per the part's `switches`: "COM joins NO
// while the coil is on and NC while it is off" (the def); a contact reads the
// fixed level held on the net it is joined to.

import type { DeviceFactory, Drive, Level, SceneKnob } from "../types";

const valueOf = (d: Drive): number | null =>
  d.kind === "level" ? d.level : d.kind === "pwm" ? Math.min(1, Math.max(0, d.duty)) : null;

export const relay: DeviceFactory = (ctx) => {
  let input: number | null = null;
  const on = () => (input ?? ctx.fixedLevel("in") ?? 1) < 0.5;
  return {
    type: "relay-module-5v-1ch",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write(pin, drive) {
      if (pin === "in") input = valueOf(drive);
    },
    read(pin) {
      const when = on() ? "on" : "off";
      for (const s of ctx.def.switches ?? []) {
        if (s.when !== when) continue;
        const other = s.a === pin ? s.b : s.b === pin ? s.a : null;
        if (other === null) continue;
        const level: Level | null = ctx.fixedLevel(other);
        if (level !== null) return level;
      }
      return null;
    },
    tick() {},
    visual: () => ({ kind: "relay", on: on() }),
  };
};
