// Tutorials as data: the parts each one uses (by key and catalog type) and its
// ordered steps. The engine in steps.ts runs any definition against the design.

export type TutorialId =
  | "first-wiring"
  | "drive-motor"
  | "battery-board"
  | "servo"
  | "i2c-sensor";

/** Every tutorial id, in list order. */
export const TUTORIAL_IDS: TutorialId[] = ["first-wiring", "drive-motor", "battery-board", "servo", "i2c-sensor"];

/** One end of a pair: `key` is a key of the def's `parts`. */
export type PinEnd = { key: string; pin: string };
/**
 * A wire the step asks for. The `pin` end is strict: a wire from it anywhere
 * else is wrong. `to.pin` may be "ground": any ground pin of that part.
 */
export type Pair = { pin: PinEnd; to: { key: string; pin: string } };

export type StepDef =
  /** Met when a part of each key's type is placed. */
  | { id: string; kind: "add"; keys: string[] }
  /** `hold` keeps the step while any warning is left; `quote` names the warning it reads out. */
  | { id: string; kind: "wire"; pairs: Pair[]; hold?: boolean; quote?: { rule: string; key: string } }
  /** Met when the key's first part has the setting at `value` (its default when unset). */
  | { id: string; kind: "setting"; key: string; setting: string; value: boolean | string; hold?: boolean }
  /** Met only by Next. */
  | { id: string; kind: "panel"; panel: "pin-table" | "power" };

export type TutorialDef = {
  id: TutorialId;
  parts: Record<string, string>;
  steps: StepDef[];
};

/** Uno + HC-SR04: add parts, wire pins, read a warning, read the pin table. */
export const FIRST_WIRING: TutorialDef = {
  id: "first-wiring",
  parts: { board: "arduino-uno-r3", sensor: "hc-sr04" },
  steps: [
    { id: "board", kind: "add", keys: ["board"] },
    { id: "sensor", kind: "add", keys: ["sensor"] },
    {
      id: "power",
      kind: "wire",
      pairs: [{ pin: { key: "sensor", pin: "vcc" }, to: { key: "board", pin: "5v" } }],
    },
    {
      id: "signals",
      kind: "wire",
      pairs: [
        { pin: { key: "sensor", pin: "trig" }, to: { key: "board", pin: "d9" } },
        { pin: { key: "sensor", pin: "echo" }, to: { key: "board", pin: "d10" } },
      ],
    },
    {
      id: "ground",
      kind: "wire",
      pairs: [{ pin: { key: "sensor", pin: "gnd" }, to: { key: "board", pin: "ground" } }],
      hold: true,
      quote: { rule: "unfinished", key: "sensor" },
    },
    { id: "pins", kind: "panel", panel: "pin-table" },
  ],
};

/** Battery + driver + motor: power the driver, wire the motor, set the inputs, join the grounds. */
export const DRIVE_MOTOR: TutorialDef = {
  id: "drive-motor",
  parts: { board: "arduino-uno-r3", battery: "aa-pack-6", driver: "l298n", motor: "tt-gear-motor" },
  steps: [
    { id: "parts", kind: "add", keys: ["board", "battery"] },
    { id: "driver", kind: "add", keys: ["driver", "motor"] },
    {
      id: "power",
      kind: "wire",
      pairs: [
        { pin: { key: "battery", pin: "plus" }, to: { key: "driver", pin: "vs" } },
        { pin: { key: "battery", pin: "minus" }, to: { key: "driver", pin: "gnd" } },
      ],
    },
    {
      id: "motor",
      kind: "wire",
      pairs: [
        { pin: { key: "motor", pin: "m1" }, to: { key: "driver", pin: "out1" } },
        { pin: { key: "motor", pin: "m2" }, to: { key: "driver", pin: "out2" } },
      ],
    },
    {
      id: "inputs",
      kind: "wire",
      pairs: [
        { pin: { key: "driver", pin: "in1" }, to: { key: "board", pin: "d7" } },
        { pin: { key: "driver", pin: "in2" }, to: { key: "board", pin: "d8" } },
        { pin: { key: "driver", pin: "in3" }, to: { key: "board", pin: "d4" } },
        { pin: { key: "driver", pin: "in4" }, to: { key: "board", pin: "d5" } },
      ],
    },
    {
      id: "ground",
      kind: "wire",
      pairs: [{ pin: { key: "driver", pin: "gnd" }, to: { key: "board", pin: "ground" } }],
      hold: true,
      quote: { rule: "missing-ground", key: "driver" },
    },
    { id: "pins", kind: "panel", panel: "pin-table" },
  ],
};

/** Battery pack into VIN, USB power off, then read the power budget. */
export const BATTERY_BOARD: TutorialDef = {
  id: "battery-board",
  parts: { board: "arduino-uno-r3", battery: "aa-pack-6" },
  steps: [
    { id: "parts", kind: "add", keys: ["board", "battery"] },
    {
      id: "wires",
      kind: "wire",
      pairs: [
        { pin: { key: "battery", pin: "plus" }, to: { key: "board", pin: "vin" } },
        { pin: { key: "battery", pin: "minus" }, to: { key: "board", pin: "ground" } },
      ],
    },
    { id: "usb", kind: "setting", key: "board", setting: "usb", value: false, hold: true },
    { id: "power", kind: "panel", panel: "power" },
  ],
};

/** A servo on its own battery pack, signal on a PWM pin, grounds joined. */
export const SERVO: TutorialDef = {
  id: "servo",
  parts: { board: "arduino-uno-r3", servo: "sg90", battery: "aa-pack-4" },
  steps: [
    { id: "board", kind: "add", keys: ["board"] },
    { id: "parts", kind: "add", keys: ["servo", "battery"] },
    {
      id: "signal",
      kind: "wire",
      pairs: [{ pin: { key: "servo", pin: "signal" }, to: { key: "board", pin: "d9" } }],
    },
    {
      id: "power",
      kind: "wire",
      pairs: [
        { pin: { key: "servo", pin: "vplus" }, to: { key: "battery", pin: "plus" } },
        { pin: { key: "battery", pin: "minus" }, to: { key: "servo", pin: "gnd" } },
      ],
    },
    {
      id: "ground",
      kind: "wire",
      pairs: [{ pin: { key: "servo", pin: "gnd" }, to: { key: "board", pin: "ground" } }],
      hold: true,
      quote: { rule: "missing-ground", key: "servo" },
    },
    { id: "pins", kind: "panel", panel: "pin-table" },
  ],
};

/** An I²C sensor on the Uno's fixed SDA/SCL pins. */
export const I2C_SENSOR: TutorialDef = {
  id: "i2c-sensor",
  parts: { board: "arduino-uno-r3", sensor: "mpu6050-gy521" },
  steps: [
    { id: "board", kind: "add", keys: ["board"] },
    { id: "sensor", kind: "add", keys: ["sensor"] },
    {
      id: "power",
      kind: "wire",
      pairs: [{ pin: { key: "sensor", pin: "vcc" }, to: { key: "board", pin: "5v" } }],
    },
    {
      id: "bus",
      kind: "wire",
      pairs: [
        { pin: { key: "sensor", pin: "sda" }, to: { key: "board", pin: "a4" } },
        { pin: { key: "sensor", pin: "scl" }, to: { key: "board", pin: "a5" } },
      ],
    },
    {
      id: "ground",
      kind: "wire",
      pairs: [{ pin: { key: "sensor", pin: "gnd" }, to: { key: "board", pin: "ground" } }],
      hold: true,
      quote: { rule: "unfinished", key: "sensor" },
    },
    { id: "pins", kind: "panel", panel: "pin-table" },
  ],
};

/** Every tutorial, in the order the list shows them. */
export const TUTORIALS: TutorialDef[] = [FIRST_WIRING, DRIVE_MOTOR, BATTERY_BOARD, SERVO, I2C_SENSOR];
