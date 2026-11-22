// The limit switch: "COM is joined to NC while the lever is free and to NO
// while it is pressed" (the part's description, from Omron's SPDT contact
// form). A terminal reads whatever fixed level the terminal it is joined to
// now holds; the open one holds nothing, so the board pin's pull decides.

import type { DeviceFactory, Level, SceneKnob } from "../types";

export const limitSwitch: DeviceFactory = (ctx) => {
  let pressed = false;
  return {
    type: "limit-switch",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "pressed", kind: "hold", value: pressed }];
    },
    setScene(id, value) {
      if (id === "pressed" && typeof value === "boolean") pressed = value;
    },
    write() {},
    read(pin) {
      const when = pressed ? "pressed" : "released";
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
    visual: () => ({ kind: "button", pressed }),
  };
};
