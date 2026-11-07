// The example a new maker sees first: a two-motor car that stops for obstacles.

import { addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Lang } from "../i18n/lang";
import { CAR_DESIGN_NAME, CAR_MOTOR_NAMES } from "../i18n/names";
import type { Design } from "../design/types";

export function obstacleCar(lang: Lang = "en"): Design {
  let d = newDesign(CAR_DESIGN_NAME[lang]);
  const add = (type: string, x: number, y: number): string => {
    const r = addPart(d, type, { x, y });
    d = r.design;
    return r.partId!; // a handful of parts, well under the cap
  };
  const wire = (a: [string, string], b: [string, string]) => {
    d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design;
  };

  // Left to right: battery, Uno, L298N, motors. The sensor sits above the Uno.
  const pack = add("aa-pack-6", 0, 300);
  const uno = add("arduino-uno-r3", 240, 240);
  const sensor = add("hc-sr04", 240, 0);
  const driver = add("l298n", 620, 240);
  const left = add("tt-gear-motor", 880, 40);
  const right = add("tt-gear-motor", 880, 300);

  d = setSetting(d, uno, "usb", false);
  d = renamePart(d, left, CAR_MOTOR_NAMES[lang].left);
  d = renamePart(d, right, CAR_MOTOR_NAMES[lang].right);

  // Power: the pack feeds the motor driver and the Uno's VIN pin.
  wire([pack, "plus"], [driver, "vs"]);
  wire([pack, "plus"], [uno, "vin"]);
  wire([pack, "minus"], [driver, "gnd"]);
  // The Uno's GND pins are tied on the board, so any of them works; the pack
  // and the sensor each get their own GND pin, one wire per pin.
  wire([pack, "minus"], [uno, "gnd1"]);

  // Motor control. The L298N's ENA/ENB jumpers stay fitted (its default), so
  // both motors run at full speed: IN1–IN4 set direction only, with no PWM
  // speed control.
  wire([uno, "d4"], [driver, "in1"]);
  wire([uno, "d5"], [driver, "in2"]);
  wire([uno, "d6"], [driver, "in3"]);
  wire([uno, "d7"], [driver, "in4"]);
  wire([driver, "out1"], [left, "m1"]);
  wire([driver, "out2"], [left, "m2"]);
  wire([driver, "out3"], [right, "m1"]);
  wire([driver, "out4"], [right, "m2"]);

  // Distance sensor.
  wire([sensor, "vcc"], [uno, "5v"]);
  wire([sensor, "gnd"], [uno, "gnd2"]);
  wire([sensor, "trig"], [uno, "d11"]);
  wire([sensor, "echo"], [uno, "d12"]);

  return d;
}
