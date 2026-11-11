// KY-023 joystick. "Each axis produces an analog output whose value reflects
// stick position. … With the stick centred, the wiper sits at the midpoint"
// (the module's page): VRx and VRy are voltages between ground and the supply,
// half of it centred. Each axis knob runs -100..100 % of the stick's travel;
// -100 is ground and 100 the supply, whichever way a real module's wiring
// points its axes. "The push-button is a simple tactile switch wired between
// the SW pin and ground": pressed, SW is pulled to ground; released, it holds
// nothing and the board pin's pull decides. No noise: a reading is the knob's
// value.

import type { DeviceFactory, SceneKnob } from "../types";

const clamp = (v: number) => Math.min(100, Math.max(-100, v));

export const joystick: DeviceFactory = (ctx) => {
  let x = 0;
  let y = 0;
  let pressed = false;
  const axis = (v: number): number | null => {
    const supply = ctx.netVolts?.("vcc");
    return supply === null || supply === undefined ? null : (supply * (v + 100)) / 200;
  };
  return {
    type: "joystick-ky023",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [
        { id: "stickX", kind: "range", min: -100, max: 100, step: 1, value: x, unit: "%" },
        { id: "stickY", kind: "range", min: -100, max: 100, step: 1, value: y, unit: "%" },
        { id: "pressed", kind: "hold", value: pressed },
      ];
    },
    setScene(id, value) {
      if (id === "pressed" && typeof value === "boolean") pressed = value;
      else if (typeof value === "number" && Number.isFinite(value)) {
        if (id === "stickX") x = clamp(value);
        else if (id === "stickY") y = clamp(value);
      }
    },
    write() {},
    read: (pin) => (pin === "sw" && pressed ? 0 : null),
    readAnalog: (pin) => (pin === "vrx" ? axis(x) : pin === "vry" ? axis(y) : null),
    tick() {},
    visual: () => ({ kind: "stick", x, y, pressed }),
  };
};
