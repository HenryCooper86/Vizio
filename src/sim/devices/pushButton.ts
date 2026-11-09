// A 6x6 mm push button: "The two legs on each side (1 and 2, 3 and 4) are
// always joined inside; pressing joins the two sides" (the part's
// description). While held, a leg reads whatever fixed level the other side's
// net holds (GND reads 0, a supply 1); released, or with nothing fixed on the
// far side, the button holds nothing and the board pin's pull decides.

import { farContacts } from "../../checks/switches";
import type { DeviceFactory, Level, SceneKnob } from "../types";

export const pushButton: DeviceFactory = (ctx) => {
  let pressed = false;
  return {
    type: "push-button-6mm",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "pressed", kind: "hold", value: pressed }];
    },
    setScene(id, value) {
      if (id === "pressed" && typeof value === "boolean") pressed = value;
    },
    write() {},
    read(pin) {
      if (!pressed) return null;
      // farContacts reads the part's `switches` and ties: leg 1 reaches 3 and 4.
      for (const far of farContacts(ctx.def, pin)) {
        const level: Level | null = ctx.fixedLevel(far);
        if (level !== null) return level;
      }
      return null;
    },
    tick() {},
    visual: () => ({ kind: "button", pressed }),
  };
};
