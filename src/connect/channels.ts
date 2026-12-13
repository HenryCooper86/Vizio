// Which of a motor driver's outputs make one channel, and which of a motor's
// terminals make one winding (R180). "Connect it for me" wires a winding to a
// channel and nothing else: two outputs of different channels on one winding
// is a mistake no check would name, so a driver or motor that is not listed
// here is left to the maker.
//
// Every pair below is already in the repository with its document:
// - L298N, TB6612FNG, DRV8833: the simulator's H-bridge table
//   (src/sim/devices/hBridge.ts, from ST's, Toshiba's and TI's datasheets).
// - A4988: "1A/1B as one coil and 2A/2B as the other" (src/parts/defs/a4988.ts,
//   from Pololu's schematic).
// - DRV8825: "A1/A2 is one coil and B1/B2 the other" (src/parts/defs/drv8825.ts).
// - NEMA 17: "A+ and A− are one coil and B+ and B− the other" (the def's
//   description, src/parts/defs/nema17-stepper.ts).
// plan.test.ts holds every id here to the catalog.

export type DriverChannels = {
  /** What the driver turns: a brushed motor per channel, or one stepper on both. */
  drives: "dc" | "stepper";
  /** Each channel's two output pin ids. */
  channels: readonly (readonly [string, string])[];
};

export const DRIVER_CHANNELS: Readonly<Record<string, DriverChannels>> = {
  l298n: { drives: "dc", channels: [["out1", "out2"], ["out3", "out4"]] },
  tb6612fng: { drives: "dc", channels: [["ao1", "ao2"], ["bo1", "bo2"]] },
  drv8833: { drives: "dc", channels: [["aout1", "aout2"], ["bout1", "bout2"]] },
  a4988: { drives: "stepper", channels: [["out1a", "out1b"], ["out2a", "out2b"]] },
  drv8825: { drives: "stepper", channels: [["outa1", "outa2"], ["outb1", "outb2"]] },
};

export type MotorWindings = {
  kind: "dc" | "stepper";
  /** Each winding's two terminal pin ids. */
  windings: readonly (readonly [string, string])[];
};

export const MOTOR_WINDINGS: Readonly<Record<string, MotorWindings>> = {
  "tt-gear-motor": { kind: "dc", windings: [["m1", "m2"]] },
  "n20-encoder-motor": { kind: "dc", windings: [["m1", "m2"]] },
  "nema17-stepper": { kind: "stepper", windings: [["a1", "a2"], ["b1", "b2"]] },
};
