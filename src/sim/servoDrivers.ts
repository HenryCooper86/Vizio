// Seeing through a PWM driver. A servo whose Signal is on a PCA9685's PWM3
// shares no net with the board: the board talks to the chip over I²C and the
// chip makes the pulse. So a driver whose SDA and SCL both reach the board
// (directly, or through a ready level shifter) has the parts on its outputs'
// nets listed beside it, reached through the driver: the driver's device
// model pushes each output's drive to them, as a board pin does. A driver
// that isn't ready blocks its outputs, and the parts behind it say so; this
// is one hop, as the shifter's is (R118).

import type { Design } from "../design/types";
import { buildNets, pinKey } from "../checks/nets";
import { PCA9685_CHANNELS } from "./devices/pca9685";

/** Part types whose `pwm0`..`pwm15` outputs are driven over I²C. */
export const PWM_DRIVER_TYPES: readonly string[] = ["pca9685"];

/** A part's pin on a driver output's net: `output` is the driver's pin (`pwm3`), `channel` its number. */
export type DrivenPin = { part: string; pin: string; driver: string; output: string; channel: number };

/**
 * The drivers whose SDA and SCL both reach the board, given every
 * (part, pin) a board pin reaches (`withThroughPartners`), in design order.
 */
export function driversOnBus(design: Design, reached: { part: string; pin: string }[]): string[] {
  return design.parts
    .filter((p) => PWM_DRIVER_TYPES.includes(p.type))
    .map((p) => p.id)
    .filter((id) => ["sda", "scl"].every((pin) => reached.some((r) => r.part === id && r.pin === pin)));
}

/**
 * The pins on the outputs of `drivers` (every pin on an output's net that
 * isn't the driver's or the board's), split by whether the driver is ready:
 * `partners` behind a ready driver, `blocked` behind one that isn't. Wires
 * only: a cable carries no PWM output.
 */
export function behindDrivers(
  design: Design,
  drivers: string[],
  boardId: string,
  ready: ReadonlySet<string>,
): { partners: DrivenPin[]; blocked: DrivenPin[] } {
  const partners: DrivenPin[] = [];
  const blocked: DrivenPin[] = [];
  if (!drivers.length) return { partners, blocked };
  const nets = buildNets({ ...design, cables: [] });
  const netOf = new Map<string, (typeof nets)[number]>();
  for (const n of nets) for (const p of n.pins) netOf.set(pinKey(p.ref), n);
  for (const driver of drivers)
    for (let channel = 0; channel < PCA9685_CHANNELS; channel++) {
      const output = `pwm${channel}`;
      const into = ready.has(driver) ? partners : blocked;
      for (const np of netOf.get(pinKey({ part: driver, pin: output }))?.pins ?? []) {
        if (np.ref.part === driver || np.ref.part === boardId) continue;
        if (!into.some((x) => x.part === np.ref.part && x.pin === np.ref.pin)) into.push({ part: np.ref.part, pin: np.ref.pin, driver, output, channel });
      }
    }
  return { partners, blocked };
}
