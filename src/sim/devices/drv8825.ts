// DRV8825 stepper driver: the A4988's STEP/DIR model with this board's own
// pins. Pololu's carrier page (https://www.pololu.com/product/2133, the part's
// source):
// - "Each pulse to the STEP input corresponds to one microstep of the stepper
//   motor in the direction selected by the DIR pin. These inputs are both
//   pulled low by default through internal 100kΩ pull-down resistors."
// - The step table, MODE0 MODE1 MODE2: Low Low Low "Full step", High Low Low
//   "Half step", Low High Low "1/4 step", High High Low "1/8 step", Low Low
//   High "1/16 step", and the three others with MODE2 high "1/32 step". "M0,
//   M1, and M2 … internal 100kΩ pull-down resistors", so unwired is full step.
// - "The default state of the ENBL pin is to enable the driver", and it is
//   active low. "The driver pulls the SLEEP pin low through an internal 1MΩ
//   pull-down resistor, and the carrier board pulls the RESET pin low" too:
//   "both of these pins must be high to enable the driver". So unlike the
//   A4988, RST or SLP with nothing holding it high counts as low, and the
//   rotor stays still.
// Which way DIR turns the motor depends on how the coils are wired; here DIR
// high counts up, as on the A4988 (a ruling).

import type { DeviceFactory } from "../types";
import { stepDirDriver } from "./a4988";

const DEFAULTS: Record<string, number> = { en: 0, m0: 0, m1: 0, m2: 0, rst: 0, slp: 0, step: 0, dir: 0 };

/** Microsteps per full step from M0–M2 (Pololu's table). */
export function drv8825Microsteps(m0: boolean, m1: boolean, m2: boolean): number {
  if (m2) return !m0 && !m1 ? 16 : 32;
  return !m0 && !m1 ? 1 : m0 && !m1 ? 2 : !m0 && m1 ? 4 : 8;
}

export const drv8825: DeviceFactory = stepDirDriver("drv8825", DEFAULTS, (high) => drv8825Microsteps(high("m0"), high("m1"), high("m2")));
