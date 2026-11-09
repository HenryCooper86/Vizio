// The words for a pin's pull-up or pull-down, per language, shared by rule
// 12 (switch-short) and rule 8 (pin-capability). The board's facts arrive as
// a PullAdvice (built by src/checks/pullPhrase.ts): Arduino code sets
// INPUT_PULLUP, MicroPython Pin.PULL_UP, gpiozero's Button turns the pull-up
// on by default, and a board with no documented internal pull (the RDK
// boards) gets a resistor to the pin's own level rail instead (rulings R94).

import type { Lang } from "../lang";
import { cn, volts } from "./shared";

export type PullAdvice = {
  /**
   * How the board's code turns on a pin's internal pull-up: the mode it
   * names (INPUT_PULLUP, Pin.PULL_UP), gpiozero's Button, or null when no
   * internal pull-up is to be named (a resistor instead).
   */
  up: "INPUT_PULLUP" | "Pin.PULL_UP" | "gpiozero" | null;
  /** The same for a pull-down, on a board pin that has one; null: never offered. */
  down: "INPUT_PULLDOWN" | "gpiozero" | null;
  /**
   * The rail a pull-up resistor goes to: a board rail at the pin's own logic
   * level (its label as the language shows it), "1.8 V" when no rail is at
   * that level, or null when the level is unknown.
   */
  rail: string | null;
  /** The largest pull-down resistor, in kΩ, that holds the pin low, where a source limits it (RP2350 erratum E9: 8.2); null: the usual 10 kΩ. */
  downMax: number | null;
};

export interface PullMessages {
  /**
   * Turn on `pin`'s pull-up: "set D2 to INPUT_PULLUP", gpiozero's Button, or,
   * with no internal pull-up to name, a 10 kΩ pull-up resistor to the rail.
   */
  setUp(pin: string, a: PullAdvice): string;
  /** On a pin that has a pull-up: "use INPUT_PULLUP". */
  useUp(up: NonNullable<PullAdvice["up"]>): string;
  /** On a pin that has a pull-down: "use INPUT_PULLDOWN". */
  useDown(down: NonNullable<PullAdvice["down"]>): string;
  /** "add a 10 kΩ resistor from D2 to GND", or a resistor of `max` kΩ or less. */
  downResistor(pin: string, max: number | null): string;
  /** The rail's name, or words for the pin's own level when it is unknown. */
  rail(rail: string | null): string;
}

const en: PullMessages = {
  setUp: (pin, a) =>
    a.up === "gpiozero"
      ? `read ${pin} with gpiozero's Button, which turns on its pull-up by default`
      : a.up
        ? `set ${pin} to ${a.up}`
        : `add a 10 kΩ pull-up resistor from ${pin} to ${en.rail(a.rail)}`,
  useUp: (up) => (up === "gpiozero" ? "use gpiozero's Button" : `use ${up}`),
  useDown: (down) =>
    down === "gpiozero" ? "use gpiozero's Button with pull_up=False" : `use ${down}`,
  downResistor: (pin, max) =>
    max === null
      ? `add a 10 kΩ resistor from ${pin} to GND`
      : `add a resistor of ${volts(max)} kΩ or less from ${pin} to GND`,
  rail: (rail) => rail ?? "the supply at its logic level",
};

const zh: PullMessages = {
  setUp: (pin, a) =>
    a.up === "gpiozero"
      ? cn`用 gpiozero 的 Button 读取${pin}，它默认会打开上拉`
      : a.up
        ? cn`在代码里把${pin}设为${a.up}`
        : cn`在${pin}和${zh.rail(a.rail)}之间加一个 10 kΩ 上拉电阻`,
  useUp: (up) => (up === "gpiozero" ? "使用 gpiozero 的 Button" : cn`使用${up}`),
  useDown: (down) =>
    down === "gpiozero" ? "使用 gpiozero 的 Button 并设 pull_up=False" : cn`使用${down}`,
  downResistor: (pin, max) =>
    max === null
      ? cn`在${pin}和 GND 之间加一个 10 kΩ 电阻`
      : cn`在${pin}和 GND 之间加一个不大于 ${volts(max)} kΩ 的电阻`,
  rail: (rail) => rail ?? "与它逻辑电平相同的电源",
};

export const pullMessages: Record<Lang, PullMessages> = { en, zh };
