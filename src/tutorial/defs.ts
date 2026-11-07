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

/** Every tutorial, in the order the list shows them. */
export const TUTORIALS: TutorialDef[] = [FIRST_WIRING];
