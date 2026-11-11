// The TT gear motor: its speed is the difference of what its driver puts on
// its two terminals, M+ (m1) less M− (m2), each 0..1 of the motor supply. A
// terminal with no simulated driver on its net counts as 0.

import type { DeviceContext, DeviceFactory, SceneKnob } from "../types";

/** A motor's signed speed, -1..1, from what its driver puts on its m1 and m2 (shared with the N20). */
export const motorSpeed = (ctx: DeviceContext) => {
  const terminal = (pin: string, t: number) => {
    const n = ctx.neighbour(pin, (d) => !!d.terminal);
    return n?.device.terminal?.(n.pin, t) ?? 0;
  };
  return (t: number) => Math.min(1, Math.max(-1, terminal("m1", t) - terminal("m2", t)));
};

export const ttMotor: DeviceFactory = (ctx) => {
  const speed = motorSpeed(ctx);
  return {
    type: "tt-gear-motor",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [];
    },
    setScene() {},
    write() {},
    read: () => null,
    tick() {},
    visual: (t) => ({ kind: "motor", speed: speed(t) }),
  };
};
